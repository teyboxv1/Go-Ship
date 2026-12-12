<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

/**
 * C3-C1: two real connections racing for the last unit of a capacity counter (generated tests).
 * The feature tests run inside one rolled-back transaction, which another connection cannot see,
 * so the race commits its own rows on a second Laravel connection. Connection A takes the last
 * unit and holds its lock; connection B (pg_send_query, so it can wait) asks for one more; A
 * commits; B must be refused by the trigger. The test database is reset per suite run.
 */
final class Race
{
    /**
     * @param  array<string, mixed>  $r  a remaining capacity rule of the contract
     * @return array{0: string, 1: string} the outcome of A and B ('ok' or the SQLSTATE)
     */
    public static function lastUnit(array $r): array
    {
        $cfg = config('database.connections.pgsql');
        config(['database.connections.goship_race' => $cfg]);
        $previous = DB::getDefaultConnection();
        DB::setDefaultConnection('goship_race');
        try {
            $owner = GoShip::user('race-'.bin2hex(random_bytes(4)).'@example.test');
            $parent = GoShip::seed($r['parent'], $owner->id, [...(GoShip::readSlice($r['parent']) ?? []), $r['counter'] => 1000]);
            $template = GoShip::seed($r['entity'], $owner->id, [$r['link'] => $parent['id']]);
            $quantity = $r['quantity'] !== null ? (int) $template[$r['quantity']] : 1;
            DB::table($r['parentTable'])->where('id', $parent['id'])->update([$r['counter'] => $quantity]);
            $copy = sprintf(
                'insert into "%1$s" select (jsonb_populate_record(null::"%1$s", to_jsonb(t) || jsonb_build_object(\'id\', gen_random_uuid()))).* from "%1$s" t where t.id = \'%2$s\'',
                $r['table'],
                $template['id'],
            );

            $a = DB::connection('goship_race');
            $a->beginTransaction();
            $first = self::outcome(fn () => $a->statement($copy));
            $b = pg_connect(sprintf(
                "host=%s port=%s dbname=%s user=%s password=%s",
                $cfg['host'], $cfg['port'], $cfg['database'], $cfg['username'], $cfg['password'],
            ), PGSQL_CONNECT_FORCE_NEW);
            pg_send_query($b, "begin; $copy; commit;");
            usleep(300_000); // B reaches A's lock and waits
            if ($first === 'ok') {
                $a->commit();
            } else {
                $a->rollBack();
            }
            $second = 'ok';
            while (($res = pg_get_result($b)) !== false) {
                $state = pg_result_error_field($res, PGSQL_DIAG_SQLSTATE);
                if ($state) {
                    $second = $state;
                }
            }
            pg_close($b);
            $left = (int) DB::table($r['parentTable'])->where('id', $parent['id'])->value($r['counter']);
            if ($left !== 0) {
                return [$first, "counter left at $left"];
            }

            return [$first, $second];
        } finally {
            DB::setDefaultConnection($previous);
            DB::purge('goship_race');
        }
    }

    private static function outcome(callable $write): string
    {
        try {
            $write();

            return 'ok';
        } catch (\Illuminate\Database\QueryException $e) {
            return (string) ($e->errorInfo[0] ?? 'error');
        }
    }
}
