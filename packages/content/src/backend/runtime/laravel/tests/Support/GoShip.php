<?php

namespace Tests\Support;

use App\GoShip\Contract;
use App\GoShip\Moves;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Helpers for the generated Backend Contract tests: users, valid values, seeded rows, calls. */
final class GoShip
{
    private static int $counter = 0;

    /** A user with no role (sign-up may give some, RegistrationTest checks that): each test gives its own. */
    public static function user(string $email): User
    {
        $user = User::create(['name' => 'Test user', 'email' => $email, 'password' => 'password-123']);
        DB::table('user_roles')->where('user_id', $user->id)->delete();

        return $user;
    }

    /** @return list<string> */
    public static function staffRoles(): array
    {
        $out = [];
        foreach (Contract::get()['roles'] as $name => $kind) {
            if ($kind === 'granted') {
                $out[] = (string) $name;
            }
        }

        return $out;
    }

    public static function grantRole(string $userId, string $role): void
    {
        DB::table('user_roles')->insertOrIgnore(['user_id' => $userId, 'role' => $role]);
    }

    /**
     * V1: refused (501) until app/GoShip/Rules/<Operation>Rule.php is DONE (critical rules only the
     * app's own code enforces). Its other cases run once it is.
     *
     * @param  array<string, mixed>  $op
     */
    public static function stubbed(array $op): bool
    {
        return ($op['requires'] ?? []) !== [] && in_array($op['id'], \App\GoShip\RuleRunner::pending(), true);
    }

    /** @param array<string, mixed> $op */
    public static function isStaffOnly(array $op): bool
    {
        if (! $op['roles']) {
            return false;
        }

        return ! array_diff($op['roles'], self::staffRoles());
    }

    /**
     * Tenant rows whose shop is a column of their own table (the membership is one row).
     *
     * @param  array<string, mixed>  $e
     */
    public static function directTenant(array $e): bool
    {
        return ! empty($e['tenantColumn']) && is_string($e['tenantSql'] ?? null)
            && str_starts_with($e['tenantSql'], '"'.$e['table'].'"."'.$e['tenantColumn'].'" in (select tenant_id');
    }

    public static function join(string $userId, mixed $tenantId): void
    {
        DB::table('tenant_members')->insertOrIgnore(['tenant_id' => (string) $tenantId, 'user_id' => $userId]);
    }

    /**
     * C2-D: makes the user a member of the shops of the rows the body links to (so it may see them).
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $body
     */
    public static function joinLinked(array $op, array $body, string $userId): void
    {
        $e = Contract::entity($op['entity']);
        foreach ($op['inputs'] as $i) {
            $col = self::column($e, $i['column']);
            $pe = $col['ref'] ? Contract::entity($col['ref']) : null;
            if ($pe === null || ! self::directTenant($pe) || empty($body[$i['key']])) {
                continue;
            }
            $t = DB::table($pe['table'])->where('id', $body[$i['key']])->value($pe['tenantColumn']);
            if ($t !== null) {
                self::join($userId, $t);
            }
        }
    }

    /**
     * A fresh user with every role the operation names (each shop test has its own two users).
     *
     * @param  array<string, mixed>  $op
     */
    public static function shopUser(array $op, string $tag): User
    {
        $user = self::user($tag.'-'.strtolower($op['id']).'@example.test');
        foreach (array_intersect($op['roles'], self::staffRoles()) as $role) {
            self::grantRole($user->id, $role);
        }

        return $user;
    }

    /** @param array<string, mixed> $op */
    public static function path(array $op, string $id = ''): string
    {
        return str_replace(':id', $id, $op['path']);
    }

    /**
     * The rules that show this list everyone's rows (a directory of names, a public catalog). A
     * rule made for another list (a calendar's dates) is not one: this list must still refuse them.
     * Worked out here from the contract, never with the server's own code: a mistake there must fail.
     *
     * @param  array<string, mixed>  $op
     * @return list<array<string, mixed>>
     */
    public static function everyRowRead(array $op): array
    {
        return array_values(array_filter(
            Contract::get()['policies'],
            fn (array $p): bool => $p['entity'] === $op['entity'] && $p['action'] === 'read'
                && $p['condition'] === 'all' && (! isset($p['operations']) || in_array($op['id'], $p['operations'], true)),
        ));
    }

    /**
     * A list of the person's own rows: the contract says so (`ownRows`, read here apart from the
     * SQL the server filters with), or no rule shows it anyone else's.
     *
     * @param  array<string, mixed>  $op
     */
    public static function ownList(array $op): bool
    {
        return isset($op['ownRows']) || (self::ownRead($op['entity']) && self::everyRowRead($op) === []);
    }

    /**
     * A peer's rows any broad read of the table could show: an ordinary row and each fixed slice.
     *
     * @return list<array<string, mixed>>
     */
    public static function broadSlices(string $entity): array
    {
        $slices = [[]];
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] === $entity && $p['action'] === 'read' && $p['condition'] === 'all' && ! empty($p['where'])) {
                $slices[] = array_column($p['where'], 'value', 'column');
            }
        }

        return $slices;
    }

    /**
     * V1 (C5): every role of a move changes only rows that are its own (or where it is the named
     * party). A role granted from the database is then not staff for this move.
     *
     * @param  array<string, mixed>  $op
     */
    public static function ownMove(array $op): bool
    {
        if (! $op['roles']) {
            return false;
        }
        foreach ($op['roles'] as $r) {
            $found = false;
            foreach (Contract::get()['policies'] as $p) {
                if ($p['entity'] === $op['entity'] && $p['action'] === 'update' && $p['role'] === $r && $p['condition'] === 'own') {
                    $found = true;
                }
            }
            if (! $found) {
                return false;
            }
        }

        return true;
    }

    public static function ownRead(string $entity): bool
    {
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] === $entity && $p['action'] === 'read' && $p['condition'] === 'own') {
                return true;
            }
        }

        return false;
    }

    /** C2 P2: a policy of the entity that admits every user of the row's shop for the action. */
    public static function shopWide(string $entity, string $action): bool
    {
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] === $entity && $p['action'] === $action && $p['condition'] === 'tenant') {
                return true;
            }
        }

        return false;
    }

    /**
     * C2 P2: the columns a move leaves alone (every caller-written column but its own field).
     *
     * @param  array<string, mixed>  $op
     * @return list<array<string, mixed>>
     */
    public static function frozenColumns(array $op): array
    {
        $field = $op['transitions'][0]['field'] ?? null;
        $inputs = array_column($op['inputs'], 'column');
        $out = [];
        foreach (Contract::entity($op['entity'])['columns'] as $c) {
            if ($c['column'] !== 'id' && $c['column'] !== $field && ! $c['serverOnly'] && ! $c['derived']
                && ! $c['snapshotOf'] && ! in_array($c['column'], $inputs, true)) {
                $out[] = $c;
            }
        }

        return $out;
    }

    /**
     * A request as `$as` (or a guest).
     *
     * @param  array<string, mixed>  $body
     * @param  array<string, string>  $headers
     */
    public static function call(TestCase $test, string $method, string $path, ?User $as = null, array $body = [], array $headers = []): TestResponse
    {
        if ($as !== null) {
            $test->actingAs($as, 'sanctum');
        }

        return $method === 'GET' ? $test->getJson($path, $headers) : $test->postJson($path, self::withTarget($path, $body), $headers);
    }

    /**
     * C3-D1: a move with several targets needs the request to name one. The generic cases do not
     * know about targets, so they get the first declared one, explicitly; a case that sets `to`
     * itself (even to null, to leave it out) is sent as it is.
     *
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    private static function withTarget(string $path, array $body): array
    {
        if (array_key_exists('to', $body)) {
            return $body;
        }
        foreach (Contract::get()['operations'] as $op) {
            $targets = $op['kind'] === 'transition' ? Moves::targets($op) : [];
            $pattern = '#^'.str_replace(preg_quote(':id', '#'), '[^/?]+', preg_quote($op['path'], '#')).'([?]|$)#';
            if (count($targets) > 1 && preg_match($pattern, $path) === 1) {
                return [...$body, 'to' => $targets[0]];
            }
        }

        return $body;
    }

    /**
     * Required columns the create operation (or its lines) does not fill: a rule must set them.
     *
     * @param  array<string, mixed>  $op
     * @return list<array<string, mixed>>
     */
    public static function unfilled(array $op): array
    {
        $parents = [];
        foreach ($op['nested'] as $n) {
            if ($n['link'] === 'parent') {
                $parents[] = $n['column'];
            }
        }
        $out = self::unfilledIn($op['entity'], [...array_column($op['inputs'], 'column'), ...$parents]);
        foreach ($op['nested'] as $n) {
            $filled = array_column($n['inputs'], 'column');
            if ($n['link'] === 'child') {
                $filled[] = $n['column'];
            }
            $out = [...$out, ...self::unfilledIn($n['entity'], $filled)];
        }

        return $out;
    }

    /**
     * @param  list<string>  $filled
     * @return list<array<string, mixed>>
     */
    private static function unfilledIn(string $entity, array $filled): array
    {
        $e = Contract::entity($entity);
        $out = [];
        foreach ($e['columns'] as $c) {
            if (! $c['nullable'] && ! $c['derived'] && ! $c['snapshotOf'] && $c['column'] !== 'id'
                && $c['column'] !== $e['ownerColumn'] && ! in_array($c['column'], $filled, true)
                && $c['type'] !== 'bool' && ! ($c['type'] === 'enum' && $c['enumValues'])) {
                $out[] = $c;
            }
        }

        return $out;
    }

    /**
     * A valid request body for a create operation, with its lines and linked rows.
     *
     * @param  array<string, mixed>  $op
     * @return array<string, mixed>
     */
    public static function payload(array $op, string $userId): array
    {
        $body = self::values($op['entity'], $op['inputs'], $userId);
        foreach ($op['nested'] as $n) {
            $item = self::values($n['entity'], $n['inputs'], $userId);
            $body[$n['key']] = $n['link'] === 'child' ? [$item] : $item;
        }

        return $body;
    }

    /**
     * Valid values for some inputs of a table (links point at rows the caller may use).
     *
     * @param  list<array{key: string, column: string}>  $inputs
     * @return array<string, mixed>
     */
    private static function values(string $entity, array $inputs, string $userId): array
    {
        $e = Contract::entity($entity);
        $body = [];
        foreach ($inputs as $input) {
            $col = self::column($e, $input['column']);
            if ($col['type'] === 'ref' && $col['ref']) {
                $parent = self::seed($col['ref'], $userId, self::readSlice($col['ref']) ?? []);
                $pe = Contract::entity($col['ref']);
                if ($col['column'] === $e['tenantColumn']) {
                    DB::table('tenant_members')->insertOrIgnore(['tenant_id' => $parent['id'], 'user_id' => $userId]);
                } elseif (self::directTenant($pe)) {
                    // C2-D: a linked row of a shop is one the caller may see (a member of its shop).
                    self::join($userId, $parent[$pe['tenantColumn']]);
                }
                $body[$input['key']] = $parent['id'];
            } else {
                $body[$input['key']] = self::validValue($e, $col, 7);
            }
        }

        return $body;
    }

    /**
     * @param  array<string, mixed>  $e
     * @return array<string, mixed>
     */
    public static function column(array $e, string $column): array
    {
        foreach ($e['columns'] as $c) {
            if ($c['column'] === $column) {
                return $c;
            }
        }
        throw new \RuntimeException('Unknown column '.$column);
    }

    /**
     * A value that passes the column's type and checks (dates of a range end later than starts).
     *
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $col
     */
    public static function validValue(array $e, array $col, int $n = 0): mixed
    {
        $range = null;
        foreach ($e['checks'] as $k) {
            if ($k['column'] !== $col['column']) {
                continue;
            }
            if ($k['kind'] === 'in' && ! empty($k['values'])) {
                return $k['values'][0];
            }
            if ($k['kind'] === 'range') {
                $range = $k;
            }
        }
        $num = fn (int $base): int|float => max(min($base, $range['max'] ?? $base), $range['min'] ?? $base);
        $day = str_pad((string) (10 + ($n % 18)), 2, '0', STR_PAD_LEFT);
        $end = self::isEnd($e, $col);

        return match ($col['type']) {
            'int', 'numeric' => $num(1),
            'money' => $num(1000),
            'bool' => false,
            // A one-day range, as Go Ship's own fixtures: copies a few days later never overlap.
            'date' => '2031-05-'.($end ? str_pad((string) (11 + ($n % 18)), 2, '0', STR_PAD_LEFT) : $day),
            'timestamptz' => $end ? '2031-05-'.$day.'T11:00:00Z' : '2031-05-'.$day.'T10:00:00Z',
            'enum' => $col['enumValues'][0] ?? null,
            'jsonb' => [],
            default => str_contains($col['column'], 'email')
                ? 'u'.$n.'@example.test'
                : substr($col['field'].' '.$n, 0, 30),
        };
    }

    /**
     * Column values that put a new row in the slice signed-in users read (`published = true`), so
     * a create may copy from it; [] when they read whole rows or their own. `$hidden` gives a row
     * outside that slice instead (only for a slice of one yes/no column), or null.
     *
     * @return array<string, mixed>|null
     */
    public static function readSlice(string $entity, bool $hidden = false): ?array
    {
        $e = Contract::entity($entity);
        $reads = array_values(array_filter(
            Contract::get()['policies'],
            fn (array $p): bool => $p['entity'] === $entity && $p['action'] === 'read' && $p['role'] !== 'anon',
        ));
        $sliced = $reads !== [];
        foreach ($reads as $p) {
            $sliced = $sliced && $p['condition'] === 'all' && ! empty($p['where']);
        }
        if (! $sliced) {
            return $hidden ? null : [];
        }
        $where = $reads[0]['where'];
        if (! $hidden) {
            $out = [];
            foreach ($where as $w) {
                $out[$w['column']] = self::typed($e, $w['column'], $w['value']);
            }

            return $out;
        }
        if (count($where) !== 1 || self::column($e, $where[0]['column'])['type'] !== 'bool') {
            return null;
        }

        return [$where[0]['column'] => ! self::typed($e, $where[0]['column'], $where[0]['value'])];
    }

    /**
     * A link whose row the create copies values from (a line's price), when the caller reads only
     * a slice of that table (published products): the key, its line list if any, a row outside it.
     *
     * @param  array<string, mixed>  $op
     * @return array{key: string, list: string|null, source: string, outside: array<string, mixed>}|null
     */
    public static function hiddenSnapshot(array $op): ?array
    {
        $parts = [['entity' => $op['entity'], 'inputs' => $op['inputs'], 'list' => null]];
        foreach ($op['nested'] as $n) {
            $parts[] = ['entity' => $n['entity'], 'inputs' => $n['inputs'], 'list' => $n['key']];
        }
        foreach ($parts as $part) {
            $e = Contract::entity($part['entity']);
            foreach ($e['columns'] as $col) {
                if (! $col['snapshotOf']) {
                    continue;
                }
                $source = explode('.', $col['snapshotOf'])[0];
                foreach ($part['inputs'] as $i) {
                    if (self::column($e, $i['column'])['ref'] !== $source) {
                        continue;
                    }
                    $outside = self::readSlice($source, true);
                    if ($outside !== null) {
                        return ['key' => $i['key'], 'list' => $part['list'], 'source' => $source, 'outside' => $outside];
                    }
                }
            }
        }

        return null;
    }

    /**
     * C2-D: references an operation sets that its write policies do not check, each with a row the
     * caller may not read (outside a published slice, or another user's or shop's row: `other`).
     *
     * @param  array<string, mixed>  $op
     * @return list<array{key: string, list: string|null, target: string, outside: array<string, mixed>, other: bool}>
     */
    public static function hiddenLinks(array $op): array
    {
        $out = [];
        foreach ($op['links'] ?? [] as $l) {
            $slice = self::readSlice($l['target'], true);
            $reads = array_filter(
                Contract::get()['policies'],
                fn (array $p): bool => $p['entity'] === $l['target'] && $p['action'] === 'read' && $p['role'] !== 'anon',
            );
            $scoped = $reads !== [];
            foreach ($reads as $p) {
                $scoped = $scoped && in_array($p['condition'], ['own', 'tenant'], true);
            }
            $part = $l['entity'] === $op['entity'] ? ['inputs' => $op['inputs'], 'list' => null] : null;
            foreach ($op['nested'] as $n) {
                if ($part === null && $n['entity'] === $l['entity']) {
                    $part = ['inputs' => $n['inputs'], 'list' => $n['key']];
                }
            }
            $key = null;
            foreach ($part['inputs'] ?? [] as $i) {
                if ($i['column'] === $l['column']) {
                    $key = $i['key'];
                }
            }
            if (($slice === null && ! $scoped) || $part === null || $key === null) {
                continue;
            }
            $out[] = ['key' => $key, 'list' => $part['list'], 'target' => $l['target'], 'outside' => $slice ?? [], 'other' => $slice === null];
        }

        return $out;
    }

    /**
     * C2 remediation: the values that put a row in what guests read (and what the list shows);
     * null when guests read nothing of the table.
     *
     * @param  array<string, mixed>  $op
     * @return array<string, mixed>|null
     */
    public static function guestSlice(array $op): ?array
    {
        return self::openSlice($op, true);
    }

    /**
     * C2 remediation: the values that put a row in what every signed-in user reads, role or not
     * (a policy Go Ship does not role-check); null when there is none.
     *
     * @param  array<string, mixed>  $op
     * @return array<string, mixed>|null
     */
    public static function signedInSlice(array $op): ?array
    {
        return self::openSlice($op, false);
    }

    /**
     * @param  array<string, mixed>  $op
     * @return array<string, mixed>|null
     */
    private static function openSlice(array $op, bool $guest): ?array
    {
        $e = Contract::entity($op['entity']);
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] !== $op['entity'] || $p['action'] !== 'read' || $p['condition'] !== 'all') {
                continue;
            }
            $open = $guest ? $p['role'] === 'anon' : ($p['role'] !== 'anon' && empty($p['checked']));
            if (! $open) {
                continue;
            }
            $out = [];
            foreach ([...($p['where'] ?? []), ...($op['query']['where'] ?? [])] as $w) {
                $out[$w['column']] = self::typed($e, $w['column'], $w['value']);
            }

            return $out;
        }

        return null;
    }

    /**
     * C2 remediation: the column naming a row's shop: its tenant column, or its own id when the
     * row is the shop itself (a store). Null for rows whose shop is reached through a link.
     *
     * @param  array<string, mixed>  $e
     */
    public static function tenantKey(array $e): ?string
    {
        $sql = is_string($e['tenantSql'] ?? null) ? $e['tenantSql'] : '';
        if (! empty($e['tenantColumn']) && str_starts_with($sql, '"'.$e['table'].'"."'.$e['tenantColumn'].'" in (select tenant_id')) {
            return $e['tenantColumn'];
        }

        return str_starts_with($sql, '"'.$e['table'].'".id in (select tenant_id')
            || str_starts_with($sql, '"'.$e['table'].'"."id" in (select tenant_id') ? 'id' : null;
    }

    /**
     * C2 remediation: the shops a row belongs to, through its links (an offer's listing's store).
     *
     * @param  array<string, mixed>  $row
     * @return list<mixed>
     */
    public static function shopsOf(string $entity, array $row, int $depth = 0): array
    {
        $e = Contract::entity($entity);
        $key = self::tenantKey($e);
        if ($key !== null) {
            return [$row[$key]];
        }
        if (empty($e['tenantSql']) || $depth > 3) {
            return [];
        }
        $out = [];
        foreach ($e['columns'] as $col) {
            if (! $col['ref'] || empty($row[$col['column']])) {
                continue;
            }
            $pe = Contract::entity($col['ref']);
            if (empty($pe['tenantSql'])) {
                continue;
            }
            $parent = DB::table($pe['table'])->where('id', $row[$col['column']])->first();
            if ($parent !== null) {
                array_push($out, ...self::shopsOf($col['ref'], (array) $parent, $depth + 1));
            }
        }

        return $out;
    }

    /** @param array<string, mixed> $row */
    public static function joinShops(string $userId, string $entity, array $row): void
    {
        foreach (self::shopsOf($entity, $row) as $t) {
            self::join($userId, $t);
        }
    }

    /**
     * C2 remediation: the input of a create naming the row whose shop the new row goes in.
     *
     * @param  array<string, mixed>  $op
     * @return array{key: string, column: string}|null
     */
    public static function shopLink(array $op): ?array
    {
        $e = Contract::entity($op['entity']);
        if (empty($e['tenantSql'])) {
            return null;
        }
        foreach ($op['inputs'] as $i) {
            $col = self::column($e, $i['column']);
            if ($col['ref'] && ! empty(Contract::entity($col['ref'])['tenantSql'])) {
                return $i;
            }
        }

        return null;
    }

    public const FORGED_UUID = '00000000-0000-0000-0000-0000000000f0';

    /**
     * C2 remediation: a server-only column a change (update or status move) must never take from
     * the request, with a forged value (never the seeded row's value, nor the move's target).
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $start
     * @return array{col: array<string, mixed>, value: mixed}|null
     */
    public static function forgedField(array $op, array $start): ?array
    {
        $e = Contract::entity($op['entity']);
        $col = null;
        foreach ($e['columns'] as $c) {
            if ($col === null && $c['serverOnly'] && $c['column'] !== 'id'
                && ! in_array($c['column'], array_column($op['inputs'], 'column'), true)) {
                $col = $c;
            }
        }
        if ($col === null || ! in_array($col['type'], ['enum', 'uuid', 'text'], true)) {
            return null;
        }
        $current = $start[$col['column']] ?? ($col['nullable'] ? null : self::validValue($e, $col));
        $to = $op['transitions'][0]['to'] ?? null;
        $value = null;
        if ($col['type'] === 'enum') {
            foreach ($col['enumValues'] ?? [] as $v) {
                if ($value === null && $v !== $current && $v !== $to) {
                    $value = $v;
                }
            }
        } else {
            $value = $col['type'] === 'uuid' ? self::FORGED_UUID : 'forged value';
        }

        return $value === null ? null : ['col' => $col, 'value' => $value];
    }

    /** @param array<string, mixed> $e */
    private static function typed(array $e, string $column, mixed $v): mixed
    {
        return match (self::column($e, $column)['type']) {
            'bool' => $v === true || $v === 'true',
            'int', 'money', 'numeric' => $v + 0,
            default => $v,
        };
    }

    /**
     * Inserts a valid row (parents first), owned by `$owner` when the table has owners.
     *
     * @param  array<string, mixed>  $over
     * @return array<string, mixed>
     */
    public static function seed(string $entity, ?string $owner, array $over = []): array
    {
        $e = Contract::entity($entity);
        // A profile row's id is the user's id: one per user.
        if ($e['ownerColumn'] === 'id' && $owner !== null) {
            $existing = DB::table($e['table'])->where('id', $owner)->first();
            if ($existing !== null) {
                return (array) $existing;
            }
        }
        $n = ++self::$counter;
        $values = [];
        foreach ($e['columns'] as $col) {
            if ($col['column'] === 'id' || $col['derived'] || array_key_exists($col['column'], $over)) {
                continue;
            }
            if ($col['column'] === $e['ownerColumn']) {
                $values[$col['column']] = $owner;
            } elseif ($col['type'] === 'ref' && $col['ref']) {
                $values[$col['column']] = self::seed($col['ref'], $owner)['id'];
            } elseif ($col['type'] === 'uuid') {
                $values[$col['column']] = $owner;
            } elseif (! $col['nullable']) {
                $values[$col['column']] = self::validValue($e, $col, $n);
            }
        }
        $values = array_merge($values, $over);
        if ($e['owner'] === 'self' && $e['ownerColumn'] === 'id') {
            $values['id'] = $owner;
        }
        foreach ($values as $k => $v) {
            if (is_array($v)) {
                $values[$k] = json_encode($v, JSON_THROW_ON_ERROR);
            }
        }
        $id = DB::table($e['table'])->insertGetId($values);

        return (array) DB::table($e['table'])->where('id', $id)->first();
    }

    /**
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $col
     */
    private static function isEnd(array $e, array $col): bool
    {
        if (preg_match('/(^|_)(end|ends|until|finish|to|checkout|return)(_|$)/', $col['column'])) {
            return true;
        }
        foreach ($e['checks'] as $k) {
            if ($k['kind'] === 'compare' && ($k['other'] ?? null) === $col['column']) {
                return true;
            }
        }

        return false;
    }
}
