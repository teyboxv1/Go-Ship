<?php

namespace App\GoShip;

use Illuminate\Support\Facades\DB;

/**
 * The names a list shows for the rows it points at (a tool's owner). Runs after the list's own
 * rows are stripped to what the viewer may see, so a link the viewer may not see gives no name.
 * The linked table's own read rules decide each name: its rows and its fields. Without permission
 * the name is left out, and nothing else of the linked row ever leaves the server. One query per
 * linked table, however many rows.
 */
final class Related
{
    /**
     * @param  array<string, mixed>  $op
     * @param  list<array<string, mixed>>  $items
     * @return list<array<string, mixed>>
     */
    public static function add(array $op, Viewer $viewer, array $items): array
    {
        $related = $op['related'] ?? [];
        foreach (array_unique(array_column($related, 'entity')) as $entity) {
            $links = array_filter($related, fn (array $r): bool => $r['entity'] === $entity);
            $ids = [];
            foreach ($items as $item) {
                foreach ($links as $r) {
                    $ids[] = $item[$r['column']] ?? null;
                }
            }
            $ids = array_values(array_unique(array_filter($ids)));
            $scope = Access::scope($entity, 'read', $viewer, null, $op);
            if (! $ids || $scope === null) {
                continue;
            }
            $found = DB::table(Contract::entity($entity)['table'])->whereIn('id', $ids)
                ->whereRaw('('.$scope[0].')', $scope[1])->get()
                ->map(fn (object $row): array => (array) $row)->values()->all();
            $rule = Visible::fieldRule($op, $entity, $viewer, $found);
            $byId = array_column($found, null, 'id');
            foreach ($items as $i => $item) {
                foreach ($links as $r) {
                    $row = $byId[$item[$r['column']] ?? ''] ?? null;
                    if ($row !== null && ($rule === null || in_array($r['field'], $rule($row), true))) {
                        $items[$i][$r['key']] = $row[$r['field']];
                    }
                }
            }
        }

        return $items;
    }
}
