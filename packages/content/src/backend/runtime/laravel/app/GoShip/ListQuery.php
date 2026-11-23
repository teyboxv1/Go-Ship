<?php

namespace App\GoShip;

use Illuminate\Database\Eloquent\Builder;

/**
 * A list's filters from the contract: its fixed slice (`is_published = true`, always), the
 * filters a caller may send (`?brand=`, `?priceMin=` / `?priceMax=`, `?slug=`, `?q=` search)
 * and the columns it may sort by (`?sort=price`, `?sort=-price`). Values are bound, never SQL.
 */
final class ListQuery
{
    /**
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $q
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $query
     */
    public static function apply(Builder $q, array $op, array $e, array $query): void
    {
        $spec = $op['query'] ?? ['where' => [], 'filters' => [], 'search' => [], 'sort' => []];
        foreach ($spec['where'] as $w) {
            [$text, $values] = Access::equals($e, $w['column'], $w['value']);
            $q->whereRaw($text, $values);
        }
        foreach ($spec['filters'] as $f) {
            $v = $query[$f['key']] ?? null;
            if ($f['match'] === 'range') {
                $min = $query[$f['key'].'Min'] ?? null;
                $max = $query[$f['key'].'Max'] ?? null;
                if ($min !== null) {
                    $q->where($f['column'], '>=', self::checked($f, (string) $min));
                }
                if ($max !== null) {
                    $q->where($f['column'], '<=', self::checked($f, (string) $max));
                }
            }
            if ($v === null) {
                continue;
            }
            if ($f['match'] === 'contains') {
                $q->where($f['column'], 'ilike', self::like((string) $v));
            } else {
                [$text, $values] = Access::equals($e, $f['column'], self::checked($f, (string) $v));
                $q->whereRaw($text, $values);
            }
        }
        $search = $query['q'] ?? null;
        if ($search !== null && $spec['search']) {
            $q->where(function (Builder $w) use ($spec, $search): void {
                foreach ($spec['search'] as $col) {
                    $w->orWhere($col, 'ilike', self::like((string) $search));
                }
            });
        }
    }

    /**
     * The sort the caller asked for, if the list allows it: [column, direction] or null.
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $query
     * @return array{0: string, 1: string}|null
     */
    public static function sort(array $op, array $query): ?array
    {
        $want = (string) ($query['sort'] ?? '');
        foreach ($op['query']['sort'] ?? [] as $s) {
            if ($s['key'] === ltrim($want, '-')) {
                return [$s['column'], str_starts_with($want, '-') ? 'desc' : 'asc'];
            }
        }

        return null;
    }

    /**
     * Totals of the rows the viewer may see (a dashboard): one row per group with `count` and
     * `<column>_sum` per summed column. Column names come from the contract, never the request.
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $q
     * @param  array{sum: list<string>, count: bool, group: list<string>}  $a
     * @return list<array<string, mixed>>
     */
    public static function totals(Builder $q, array $a): array
    {
        $quote = fn (string $c): string => '"'.str_replace('"', '""', $c).'"';
        $picks = array_map($quote, $a['group']);
        if ($a['count']) {
            $picks[] = 'count(*)::int as count';
        }
        foreach ($a['sum'] as $col) {
            $picks[] = 'coalesce(sum('.$quote($col).'), 0) as '.$quote($col.'_sum');
        }
        $base = $q->toBase();
        $base->columns = null;
        $base->selectRaw(implode(', ', $picks));
        foreach ($a['group'] as $col) {
            $base->groupBy($col)->orderBy($col);
        }

        return array_map(fn ($r): array => (array) $r, $base->get()->all());
    }

    /** @param array<string, mixed> $f */
    private static function checked(array $f, string $v): string
    {
        $bad = (in_array($f['type'], ['int', 'money', 'numeric'], true) && ! is_numeric($v))
            || (in_array($f['type'], ['date', 'timestamptz'], true) && strtotime($v) === false)
            || (in_array($f['type'], ['uuid', 'ref'], true) && ! preg_match('/^[0-9a-f-]{36}$/i', $v))
            || ($f['type'] === 'bool' && ! in_array($v, ['true', 'false'], true));
        if ($bad) {
            throw new HttpError(400, 'invalid_filter', $f['key'].' is not a valid value.');
        }

        return $v;
    }

    private static function like(string $v): string
    {
        return '%'.addcslashes($v, '\\%_').'%';
    }
}
