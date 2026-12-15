<?php

namespace App\GoShip;

use Illuminate\Support\Facades\DB;

/**
 * What a response may show. Staff-only columns (cost price, margin, internal notes) never leave
 * the server through an app operation — list items, a written row and its lines. V1: when a
 * table's read rules list fields, each row shows only the fields of the rules the viewer reads it
 * under (your own member row: your email; another member's row: the name only). A row the viewer
 * reads under no rule shows its id only (never more than allowed). A rule made for one list (a
 * calendar's dates) counts for that list only.
 */
final class Visible
{
    /** When a row was made or changed is a detail too: shown only with every field of the row. */
    private const AUDIT = ['created_at', 'updated_at'];

    /**
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    public static function strip(array $op, Viewer $viewer, array $body): array
    {
        $list = array_key_exists('items', $body) && is_array($body['items']);
        $rows = $list ? $body['items'] : [$body];
        $rules = [$op['entity'] => self::fieldRule($op, $op['entity'], $viewer, $rows)];
        foreach ($op['nested'] ?? [] as $n) {
            $lines = [];
            foreach ($rows as $r) {
                foreach (is_array($r[$n['key']] ?? null) ? $r[$n['key']] : [] as $line) {
                    $lines[] = $line;
                }
            }
            $rules[$n['entity']] = self::fieldRule($op, $n['entity'], $viewer, $lines);
        }
        $one = function (array $row) use ($op, $rules): array {
            $out = self::hide($op['entity'], $row, $rules[$op['entity']]);
            foreach ($op['nested'] ?? [] as $n) {
                if (isset($row[$n['key']]) && is_array($row[$n['key']])) {
                    $out[$n['key']] = array_map(fn (array $r): array => self::hide($n['entity'], $r, $rules[$n['entity']]), $row[$n['key']]);
                }
            }

            return $out;
        };
        if ($list) {
            $body['items'] = Related::add($op, $viewer, array_map($one, $body['items']));

            return $body;
        }

        return $one($body);
    }

    /**
     * Per row, the columns the viewer's read rules allow; null when no rule lists fields.
     *
     * @param  array<string, mixed>  $op
     * @param  list<array<string, mixed>>  $rows
     */
    public static function fieldRule(array $op, string $entity, Viewer $viewer, array $rows): ?\Closure
    {
        $e = Contract::entity($entity);
        $listed = false;
        $reads = [];
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] === $entity && $p['action'] === 'read') {
                $listed = $listed || isset($p['fields']);
                if (Access::applies($p, $viewer) && Access::serves($p, $op)) {
                    $reads[] = $p;
                }
            }
        }
        if (! $listed) {
            return null;
        }
        $ids = array_values(array_filter(array_map(fn (array $r) => $r['id'] ?? null, $rows)));
        $own = $e['ownSql'] ? self::holding($e['table'], $ids, $e['ownSql'], $viewer) : [];
        $shop = $e['tenantSql'] ? self::holding($e['table'], $ids, $e['tenantSql'], $viewer) : [];
        $every = [...array_map(fn (array $c): string => $c['column'], $e['columns']), ...self::AUDIT];
        $matches = function (array $p, array $row) use ($viewer, $own, $shop): bool {
            $id = (string) ($row['id'] ?? '');
            if ($p['condition'] === 'all') {
                foreach ($p['where'] ?? [] as $w) {
                    if (self::text($row[$w['column']] ?? null) !== $w['value']) {
                        return false;
                    }
                }

                return true;
            }
            if ($p['condition'] === 'own' && ! empty($p['party'])) {
                return ($row[$p['party']] ?? null) === $viewer->id;
            }

            return ($p['condition'] === 'own' && in_array($id, $own, true))
                || ($p['condition'] === 'tenant' && in_array($id, $shop, true));
        };

        return function (array $row) use ($reads, $matches, $every): array {
            $allowed = ['id'];
            foreach ($reads as $p) {
                if ($matches($p, $row)) {
                    array_push($allowed, ...($p['fields'] ?? $every));
                }
            }

            return $allowed;
        };
    }

    /**
     * @param  list<mixed>  $ids
     * @return list<string>
     */
    private static function holding(string $table, array $ids, string $cond, Viewer $viewer): array
    {
        if (! $ids) {
            return [];
        }
        [$text, $values] = Access::withUser($cond, $viewer->id);
        $marks = implode(', ', array_fill(0, count($ids), '?::uuid'));

        return array_map(
            fn (object $r): string => (string) $r->id,
            DB::select('select id from "'.$table.'" where id in ('.$marks.') and ('.$text.')', [...$ids, ...$values]),
        );
    }

    private static function text(mixed $v): string
    {
        return is_bool($v) ? ($v ? 'true' : 'false') : (string) $v;
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private static function hide(string $entity, array $row, ?\Closure $rule): array
    {
        $allowed = $rule ? $rule($row) : null;
        foreach (Contract::entity($entity)['columns'] as $col) {
            $gone = ! empty($col['staffOnly']) || ($allowed !== null && ! in_array($col['column'], $allowed, true));
            if ($gone) {
                unset($row[$col['column']]);
            }
        }
        foreach (self::AUDIT as $column) {
            if ($allowed !== null && ! in_array($column, $allowed, true)) {
                unset($row[$column]);
            }
        }

        return $row;
    }
}
