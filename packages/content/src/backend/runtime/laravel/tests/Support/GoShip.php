<?php

namespace Tests\Support;

use App\GoShip\Contract;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Helpers for the generated Backend Contract tests: users, valid values, seeded rows, calls. */
final class GoShip
{
    private static int $counter = 0;

    public static function user(string $email): User
    {
        return User::create(['name' => 'Test user', 'email' => $email, 'password' => 'password-123']);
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

    public static function ownRead(string $entity): bool
    {
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] === $entity && $p['action'] === 'read' && $p['condition'] === 'own') {
                return true;
            }
        }

        return false;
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

        return $method === 'GET' ? $test->getJson($path, $headers) : $test->postJson($path, $body, $headers);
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
                $parent = self::seed($col['ref'], $userId);
                if ($col['column'] === $e['tenantColumn']) {
                    DB::table('tenant_members')->insertOrIgnore(['tenant_id' => $parent['id'], 'user_id' => $userId]);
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
            'date' => $end ? '2031-06-'.$day : '2031-05-'.$day,
            'timestamptz' => $end ? '2031-05-'.$day.'T11:00:00Z' : '2031-05-'.$day.'T10:00:00Z',
            'enum' => $col['enumValues'][0] ?? null,
            'jsonb' => [],
            default => str_contains($col['column'], 'email')
                ? 'u'.$n.'@example.test'
                : substr($col['field'].' '.$n, 0, 30),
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
