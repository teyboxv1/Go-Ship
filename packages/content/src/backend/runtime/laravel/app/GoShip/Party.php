<?php

namespace App\GoShip;

use Illuminate\Support\Facades\DB;

/**
 * V1: rows with two people on them (a booking: the tool's owner and its borrower). When every rule
 * that lets the viewer add the row names another person than the owner (`party`), the viewer is
 * that person, and the owner is copied from the linked row Go Ship named (`ownerFrom`), read under
 * the viewer's own read rules. Otherwise the viewer is the owner, as before.
 */
final class Party
{
    /** The column the viewer fills as the row's second person, or null when they add it as owner. */
    public static function of(string $entity, Viewer $viewer): ?string
    {
        $party = null;
        $count = 0;
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] !== $entity || $p['action'] !== 'create' || ! Access::applies($p, $viewer)) {
                continue;
            }
            $count++;
            if (empty($p['party']) || ($party !== null && $party !== $p['party'])) {
                return null;
            }
            $party = $p['party'];
        }

        return $count > 0 ? $party : null;
    }

    /**
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    public static function fill(string $entity, Viewer $viewer, string $party, array $values): array
    {
        $e = Contract::entity($entity);
        $values[$party] = $viewer->id;
        $from = $e['ownerFrom'] ?? null;
        if ($from === null || ! $e['ownerColumn']) {
            throw new HttpError(403, 'not_allowed', 'Go Ship cannot tell who owns this new row.');
        }
        $target = Contract::get()['entities'][$from['entity']] ?? null;
        $readable = Access::scope($from['entity'], 'read', $viewer);
        $link = $values[$from['column']] ?? null;
        $row = $target === null || $readable === null || $link === null ? null : DB::table($target['table'])
            ->where('id', $link)
            ->whereRaw('('.$readable[0].')', $readable[1])
            ->first([$from['ownerColumn']]);
        if ($row === null) {
            throw new HttpError(404, 'not_found', 'No '.$from['entity'].' you may see.');
        }
        $values[$e['ownerColumn']] = $row->{$from['ownerColumn']};

        return $values;
    }
}
