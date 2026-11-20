<?php

namespace App\GoShip;

use Illuminate\Database\Eloquent\Builder;

/**
 * Who may touch which rows, from the contract policies (deny by default). Owner and tenant
 * conditions are contract SQL with `{{user}}` bound as a parameter, never user text.
 */
final class Access
{
    public static function isStaff(string $role): bool
    {
        return in_array(Contract::role($role), ['staff', 'admin'], true);
    }

    /** Guests get guest roles; users get user roles plus the staff roles an admin granted. */
    public static function applies(string $role, Viewer $viewer): bool
    {
        $auth = Contract::role($role);
        if ($viewer->id === null) {
            return $auth === 'anonymous';
        }

        return $auth === 'user' || (self::isStaff($role) && $viewer->has($role));
    }

    /**
     * The rows the viewer may touch for an action, as SQL + bindings: `true` for everyone's rows,
     * the owner or tenant condition, or null when nothing is allowed.
     *
     * @return array{0: string, 1: list<mixed>}|null
     */
    public static function scope(string $entity, string $action, Viewer $viewer): ?array
    {
        $e = Contract::get()['entities'][$entity] ?? null;
        if ($e === null) {
            return null;
        }
        $parts = [];
        $bindings = [];
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] !== $entity || $p['action'] !== $action || ! self::applies($p['role'], $viewer)) {
                continue;
            }
            if ($p['condition'] === 'all') {
                return ['true', []];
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
     * A staff-only operation needs one of its roles.
     *
     * @param  list<string>  $roles
     */
    public static function hasOperationRole(array $roles, Viewer $viewer): bool
    {
        foreach ($roles as $r) {
            if (! self::isStaff($r)) {
                return true;
            }
        }
        foreach ($roles as $r) {
            if ($viewer->has($r)) {
                return true;
            }
        }

        return $roles === [];
    }
}
