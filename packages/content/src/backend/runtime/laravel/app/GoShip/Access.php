<?php

namespace App\GoShip;

use Illuminate\Database\Eloquent\Builder;

/**
 * Who may touch which rows, from the contract policies (deny by default). Owner and tenant
 * conditions are contract SQL with `{{user}}` bound as a parameter, never user text.
 */
final class Access
{
    /** The signed-out caller of public lists (Go Ship's `anon` policies). */
    public const ANON = 'anon';

    /**
     * Guests get only the `anon` policies; a signed-in viewer gets the policies whose role is not
     * checked plus those of the roles an admin granted them. The check is decided per policy by
     * Go Ship (`checked`), never by a role's name or one switch per role.
     *
     * @param  array<string, mixed>  $p
     */
    public static function applies(array $p, Viewer $viewer): bool
    {
        $role = $p['role'];
        if ($viewer->id === null) {
            return $role === self::ANON;
        }
        if ($role === self::ANON || Contract::role($role) === null) {
            return false;
        }

        return ($p['checked'] ?? true) !== true || $viewer->has($role);
    }

    /**
     * Does a read rule serve this operation? A rule made for some operations (`operations`: a
     * calendar's dates) serves only those, never another list of the same table. A list that
     * checks its roles reads under those roles' rules only.
     *
     * @param  array<string, mixed>  $p
     * @param  array<string, mixed>|null  $op
     */
    public static function serves(array $p, ?array $op): bool
    {
        if (isset($p['operations']) && ! ($op !== null && in_array($op['id'], $p['operations'], true))) {
            return false;
        }
        if ($op === null || $op['kind'] !== 'list' || ($op['checkRoles'] ?? true) !== true || $p['entity'] !== $op['entity']) {
            return true;
        }

        return in_array($p['role'], $op['roles'], true) || ($p['checked'] ?? true) !== true;
    }

    /**
     * The rows the viewer may touch for an action, as SQL + bindings: `true` for everyone's rows,
     * the owner or tenant condition, or null when nothing is allowed.
     *
     * `$only` limits it to some roles' policies (the roles allowed to make a status move).
     * `$op` is the list being served: only the read rules that serve it count.
     *
     * @param  list<string>|null  $only
     * @param  array<string, mixed>|null  $op
     * @return array{0: string, 1: list<mixed>}|null
     */
    public static function scope(string $entity, string $action, Viewer $viewer, ?array $only = null, ?array $op = null): ?array
    {
        $e = Contract::get()['entities'][$entity] ?? null;
        if ($e === null) {
            return null;
        }
        $parts = [];
        $bindings = [];
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] !== $entity || $p['action'] !== $action || ! self::applies($p, $viewer)) {
                continue;
            }
            if ($only !== null && ! in_array($p['role'], $only, true)) {
                continue;
            }
            if ($action === 'read' && ! self::serves($p, $op)) {
                continue;
            }
            if ($p['condition'] === 'all' && empty($p['where'])) {
                return ['true', []];
            }
            if ($p['condition'] === 'all') {
                [$text, $values] = self::slice($e, $p['where']);
                $parts[] = '('.$text.')';
                array_push($bindings, ...$values);

                continue;
            }
            if ($p['condition'] === 'own' && ! empty($p['party'])) {
                // V1: another person on the row than its owner (a booking's borrower).
                $parts[] = '("'.$e['table'].'"."'.$p['party'].'" = ?::uuid)';
                $bindings[] = $viewer->id;

                continue;
            }
            $sql = match ($p['condition']) {
                'own' => $e['ownSql'],
                'tenant' => $e['tenantSql'],
                default => null,
            };
            if ($sql !== null) {
                [$text, $values] = self::withUser($sql, $viewer->id);
                $parts[] = '('.$text.')';
                array_push($bindings, ...$values);
            }
        }

        return $parts ? [implode(' or ', $parts), $bindings] : null;
    }

    private const CASTS = [
        'bool' => 'boolean', 'int' => 'bigint', 'money' => 'bigint', 'numeric' => 'numeric',
        'uuid' => 'uuid', 'ref' => 'uuid', 'date' => 'date', 'timestamptz' => 'timestamptz',
    ];

    /**
     * `column = value` cast to the column's type, as SQL + bindings (`"is_published" = ?::boolean`).
     *
     * @param  array<string, mixed>  $e
     * @return array{0: string, 1: list<mixed>}
     */
    public static function equals(array $e, string $column, mixed $value): array
    {
        $type = 'text';
        foreach ($e['columns'] as $c) {
            if ($c['column'] === $column) {
                $type = $c['type'];
            }
        }
        $cast = self::CASTS[$type] ?? null;
        $col = '"'.str_replace('"', '""', $column).'"';

        return [$cast !== null ? $col.' = ?::'.$cast : $col.' = ?', [$value]];
    }

    /**
     * A policy's fixed slice (`is_published = true`): every `column = value` together.
     *
     * @param  array<string, mixed>  $e
     * @param  list<array{column: string, value: string}>  $where
     * @return array{0: string, 1: list<mixed>}
     */
    public static function slice(array $e, array $where): array
    {
        $parts = [];
        $bindings = [];
        foreach ($where as $w) {
            [$text, $values] = self::equals($e, $w['column'], $w['value']);
            $parts[] = $text;
            array_push($bindings, ...$values);
        }

        return [implode(' and ', $parts), $bindings];
    }

    /**
     * Limits an Eloquent query to the rows the viewer may touch (no rows when nothing is allowed).
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    public static function apply(Builder $query, string $entity, string $action, Viewer $viewer): Builder
    {
        $scope = self::scope($entity, $action, $viewer);

        return $scope === null ? $query->whereRaw('false') : $query->whereRaw('('.$scope[0].')', $scope[1]);
    }

    /**
     * Contract SQL with `{{user}}` placeholders → SQL with `?::uuid` and the viewer id bound.
     *
     * @return array{0: string, 1: list<mixed>}
     */
    public static function withUser(string $sql, ?string $userId): array
    {
        $parts = explode('{{user}}', $sql);

        return [implode('?::uuid', $parts), array_fill(0, count($parts) - 1, $userId)];
    }

    /**
     * An operation Go Ship marks as role-checked (`checkRoles`) needs one of its roles.
     *
     * @param  array<string, mixed>  $op
     */
    public static function hasOperationRole(array $op, Viewer $viewer): bool
    {
        if (($op['checkRoles'] ?? true) !== true) {
            return true;
        }
        foreach ($op['roles'] as $r) {
            if ($viewer->has($r)) {
                return true;
            }
        }

        return false;
    }
}
