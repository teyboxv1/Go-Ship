<?php

namespace App\GoShip;

use Illuminate\Support\Facades\DB;

/** Safe retries: a repeated request with the same Idempotency-Key gets the first answer back. */
final class Idempotency
{
    /**
     * @param  array<string, mixed>  $op
     * @return array<string, mixed>|null
     */
    public static function replay(array $op, Viewer $viewer, ?string $key): ?array
    {
        if (! $op['idempotent'] || ! $key) {
            return null;
        }
        $hit = DB::table('idempotency_keys')
            ->where('key', $key)
            ->where('operation', $op['id'])
            ->whereRaw('user_id is not distinct from ?::uuid', [$viewer->id])
            ->value('response');

        return $hit === null ? null : json_decode((string) $hit, true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $row
     */
    public static function remember(array $op, Viewer $viewer, ?string $key, array $row): void
    {
        if ($op['idempotent'] && $key) {
            DB::table('idempotency_keys')->insert([
                'key' => $key,
                'operation' => $op['id'],
                'user_id' => $viewer->id,
                'response' => json_encode($row, JSON_THROW_ON_ERROR),
            ]);
        }
    }
}
