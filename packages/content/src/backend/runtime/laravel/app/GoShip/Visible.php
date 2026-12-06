<?php

namespace App\GoShip;

/**
 * What a response may show: staff-only columns (cost price, margin, internal notes) never leave
 * the server through an app operation — list items, a written row and its lines. A role's name
 * never reveals them; field grants (Go Ship C2) will.
 */
final class Visible
{
    /**
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    public static function strip(array $op, Viewer $viewer, array $body): array
    {
        if (array_key_exists('items', $body) && is_array($body['items'])) {
            $body['items'] = array_map(fn (array $r): array => self::one($op, $r), $body['items']);

            return $body;
        }

        return self::one($op, $body);
    }

    /**
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private static function one(array $op, array $row): array
    {
        $row = self::hide($op['entity'], $row);
        foreach ($op['nested'] ?? [] as $n) {
            if (isset($row[$n['key']]) && is_array($row[$n['key']])) {
                $row[$n['key']] = array_map(fn (array $r): array => self::hide($n['entity'], $r), $row[$n['key']]);
            }
        }

        return $row;
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private static function hide(string $entity, array $row): array
    {
        foreach (Contract::entity($entity)['columns'] as $col) {
            if (! empty($col['staffOnly'])) {
                unset($row[$col['column']]);
            }
        }

        return $row;
    }
}
