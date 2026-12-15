<?php

namespace App\GoShip;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;

/**
 * The operations of the Backend Contract: list, create, status move and update. Every write runs
 * in a transaction with the contested rows locked (`lockForUpdate`), the business rule, the owner
 * and tenant scope from the contract, and safe retries for idempotent operations.
 */
final class Engine
{
    public function __construct(private readonly Viewer $viewer) {}

    /**
     * A list the viewer may see, a page at a time (at most 100 rows): the access scope, the
     * list's fixed slice and the caller's filters, then the business rule's own conditions.
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $query
     * @return array{items: list<array<string, mixed>>, nextCursor: string|null}
     */
    public function list(array $op, array $query): array
    {
        $scope = Access::scope($op['entity'], 'read', $this->viewer, null, $op);
        if ($scope === null) {
            return ['items' => [], 'nextCursor' => null];
        }
        $limit = min(max((int) ($query['limit'] ?? 20) ?: 20, 1), 100);
        $offset = max((int) ($query['cursor'] ?? 0), 0);
        $e = Contract::entity($op['entity']);
        $q = $this->model($op)::query()->whereRaw('('.$scope[0].')', $scope[1]);
        if (! empty($op['query']['mine'])) {
            // The list is about the signed-in person ("my tools"), whatever else they may read.
            [$text, $values] = Access::withUser($op['query']['mine'], $this->viewer->id);
            $q->whereRaw('('.$text.')', $values);
        }
        ListQuery::apply($q, $op, $e, $query);
        // The list's business rule may add its own conditions (`$ctx->query->where(...)`).
        RuleRunner::run($op['id'], new RuleContext($this->viewer, $query, [], null, $op, [], $q));
        if (! empty($op['query']['aggregate'])) {
            return ['items' => ListQuery::totals($q, $op['query']['aggregate']), 'nextCursor' => null];
        }
        $sort = ListQuery::sort($op, $query);
        if ($sort !== null) {
            $q->orderBy($sort[0], $sort[1]);
        } elseif ($e['audit']) {
            $q->orderByDesc('created_at');
        }
        $items = $q->orderBy('id')->limit($limit)->offset($offset)->get()
            ->map(fn (Model $m): array => $m->toArray())->values()->all();

        return ['items' => $items, 'nextCursor' => count($items) === $limit ? (string) ($offset + $limit) : null];
    }

    /**
     * Create a row: validated inputs, then in one transaction under row locks: the rows it points
     * at (a delivery address), the business rule, the row itself and its lines (an order's items).
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function create(array $op, array $input, ?string $key): array
    {
        $this->assertMayCreate($op, $op['entity']);
        foreach ($op['nested'] as $n) {
            $this->assertMayCreate($op, $n['entity']);
        }

        return DB::transaction(function () use ($op, $input, $key): array {
            $again = Idempotency::replay($op, $this->viewer, $key);
            if ($again !== null) {
                return $again;
            }
            $raw = self::valuesOf($op['inputs'], $input);
            $rawNested = [];
            $groups = [[$op['entity'], $raw]];
            foreach ($op['nested'] as $n) {
                $sent = $input[$n['key']] ?? [];
                $items = $n['link'] === 'child' ? $sent : [$sent];
                $rawNested[$n['key']] = [];
                foreach ($items as $item) {
                    $v = self::valuesOf($n['inputs'], $item);
                    $rawNested[$n['key']][] = $v;
                    $groups[] = [$n['entity'], $v];
                }
            }
            $this->lockSorted($op, $groups);
            $values = $this->prepare($op, $op['entity'], $raw);
            $nested = [];
            foreach ($op['nested'] as $n) {
                $nested[$n['key']] = [];
                foreach ($rawNested[$n['key']] as $v) {
                    $nested[$n['key']][] = $this->prepare($op, $n['entity'], $v);
                }
            }
            // C3-C2: preconditions, on stored rows only, before the rule and the write.
            Preconditions::check($op, $this->viewer, null, $values);
            $ctx = new RuleContext($this->viewer, $input, $values, null, $op, $nested);
            RuleRunner::run($op['id'], $ctx);

            foreach ($op['nested'] as $n) {
                if ($n['link'] === 'parent') {
                    foreach ($ctx->nested[$n['key']] as $v) {
                        $ctx->values[$n['column']] = $this->insertRow($n['entity'], $v)['id'];
                    }
                }
            }
            $row = $this->insertRow($op['entity'], $ctx->values);
            foreach ($op['nested'] as $n) {
                if ($n['link'] === 'child') {
                    $row[$n['key']] = [];
                    foreach ($ctx->nested[$n['key']] as $v) {
                        $row[$n['key']][] = $this->insertRow($n['entity'], [...$v, $n['column'] => $row['id']]);
                    }
                }
            }
            Idempotency::remember($op, $this->viewer, $key, $row);

            return $row;
        });
    }

    /** @param array<string, mixed> $op */
    private function assertMayCreate(array $op, string $entity): void
    {
        $guest = $op['exposure'] === 'public' && Contract::get()['guestAllowed'];
        if (Gate::forUser($this->viewer->user)->denies('create', Contract::model($entity)) && ! $guest) {
            throw new HttpError(403, 'not_allowed', 'You cannot create this.');
        }
    }

    /**
     * What the server fills before the rule runs: locks, owner, tenant membership, snapshots.
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function prepare(array $op, string $entity, array $values): array
    {
        $e = Contract::entity($entity);
        $this->lockParents($op, $e, $values);
        $party = Party::of($entity, $this->viewer);
        if ($party !== null) {
            $values = Party::fill($entity, $this->viewer, $party, $values);
        } elseif ($e['owner'] === 'self' && $e['ownerColumn']) {
            $values[$e['ownerColumn']] = $this->viewer->id;
        }
        if ($e['owner'] === 'tenant' && $e['tenantSql'] && ! $this->createsForAll($entity)) {
            $this->assertMember($e, $values);
        }
        $values = $this->snapshots($e, $values);
        $this->assertLinksVisible($op, $entity, $values);

        return $values;
    }

    /**
     * C2-D: every reference the operation sets that its write policies do not check names a row
     * the caller may read (never another shop's equipment or a listing they cannot see).
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $values
     */
    private function assertLinksVisible(array $op, string $entity, array $values): void
    {
        foreach ($op['links'] ?? [] as $l) {
            if ($l['entity'] !== $entity || ($values[$l['column']] ?? null) === null) {
                continue;
            }
            $target = Contract::get()['entities'][$l['target']] ?? null;
            $readable = Access::scope($l['target'], 'read', $this->viewer);
            $found = $target !== null && $readable !== null && DB::table($target['table'])
                ->where('id', $values[$l['column']])
                ->whereRaw('('.$readable[0].')', $readable[1])
                ->exists();
            if (! $found) {
                throw new HttpError(404, 'not_found', 'No '.$l['target'].' you may see.');
            }
        }
    }

    /**
     * Writes the row, then checks it is one the caller may create (a review on THEIR visit, a
     * line on THEIR order): inside the transaction, so a refused row is rolled back.
     *
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function insertRow(string $entity, array $values): array
    {
        $class = Contract::model($entity);
        $model = new $class;
        self::write($model, $values);
        $id = $model->getKey();
        if (Access::scope($entity, 'create', $this->viewer) !== null
            && ! $class::query()->whereKey($id)->visibleTo($this->viewer, 'create')->exists()) {
            throw new HttpError(403, 'not_allowed', 'You cannot add this to a record that is not yours.');
        }

        return $class::query()->findOrFail($id)->toArray();
    }

    /**
     * Move a status, only along the allowed moves and only by the roles (or owners) allowed.
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function transition(array $op, string $id, array $input): array
    {
        // Any role that may make one of the moves (as before), then (C3-D1) the target the request
        // names when there are several, then the roles allowed to make that one move.
        $any = array_values(array_unique(array_column($op['transitions'], 'by')));
        if (Access::scope($op['entity'], 'update', $this->viewer, $any) === null) {
            throw new HttpError(403, 'not_allowed', 'Not allowed.');
        }
        ['to' => $to, 'field' => $field, 'froms' => $froms, 'by' => $by] = Moves::chosen($op, $input);
        // The roles allowed to make this move, each within its own update scope (never a whole table).
        $allowed = Access::scope($op['entity'], 'update', $this->viewer, $by);
        if ($allowed === null) {
            throw new HttpError(403, 'not_allowed', 'Not allowed.');
        }
        $guards = [$allowed[0]];
        $bindings = $allowed[1];
        $class = $this->model($op);

        $refused = fn (): HttpError => new HttpError(409, 'not_allowed_now', 'This cannot change to '.$to.' now, or not by you.');
        // V1 (C5): the move writes its own inputs too (a condition note), never another column.
        if (Validator::make($input, Validation::moveRules(Contract::entity($op['entity']), $op))->fails()) {
            throw new HttpError(422, 'invalid_input', 'Some fields are missing or not allowed.');
        }
        $values = [...self::inputValues($op, $input), $field => $to];

        return DB::transaction(function () use ($op, $id, $input, $field, $to, $froms, $guards, $bindings, $class, $refused, $values): array {
            // C3-C2: the caller's scope first, then the preconditions of this move, before the write.
            Preconditions::check($op, $this->viewer, $id, [], ['('.implode(' or ', $guards).')', $bindings], $refused, $to);
            $ctx = new RuleContext($this->viewer, $input, $values, $id, $op);
            RuleRunner::run($op['id'], $ctx);
            $model = $class::query()->whereKey($id)->whereIn($field, $froms)
                ->whereRaw('('.implode(' or ', $guards).')', $bindings)
                ->lockForUpdate()->first();
            if ($model === null) {
                throw $refused();
            }
            // The rule may add server-set values (a decision time); the move itself is always `to`.
            $model->forceFill([...$ctx->values, $field => $to])->save();

            return $class::query()->findOrFail($id)->toArray();
        });
    }

    /**
     * Update the allowed fields of a row the viewer may change.
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function update(array $op, string $id, array $input): array
    {
        if (Access::scope($op['entity'], 'update', $this->viewer) === null) {
            throw new HttpError(403, 'not_allowed', 'You cannot change this.');
        }
        $class = $this->model($op);

        return DB::transaction(function () use ($op, $id, $input, $class): array {
            $values = self::inputValues($op, $input);
            $this->assertLinksVisible($op, $op['entity'], $values);
            $ctx = new RuleContext($this->viewer, $input, $values, $id, $op);
            RuleRunner::run($op['id'], $ctx);
            if (! $ctx->values) {
                throw new HttpError(422, 'invalid_input', 'Nothing to change.');
            }
            $model = $class::query()->whereKey($id)->visibleTo($this->viewer, 'update')->lockForUpdate()->first();
            if ($model === null) {
                throw new HttpError(404, 'not_found', 'Not found, or not yours.');
            }
            self::write($model, $ctx->values);

            return $class::query()->findOrFail($id)->toArray();
        });
    }

    /**
     * Delete a row the viewer may delete (C1: only for an operation whose declared effect is delete).
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function delete(array $op, string $id, array $input): array
    {
        if (Access::scope($op['entity'], 'delete', $this->viewer) === null) {
            throw new HttpError(403, 'not_allowed', 'You cannot delete this.');
        }
        $class = $this->model($op);

        return DB::transaction(function () use ($op, $id, $input, $class): array {
            RuleRunner::run($op['id'], new RuleContext($this->viewer, $input, [], $id, $op));
            $model = $class::query()->whereKey($id)->visibleTo($this->viewer, 'delete')->lockForUpdate()->first();
            if ($model === null) {
                throw new HttpError(404, 'not_found', 'Not found, or not yours.');
            }
            $row = $model->toArray();
            $model->delete();

            return $row;
        });
    }

    /**
     * Inputs go through `fill()` (only the model's $fillable columns); values the server set
     * (owner, snapshots, rule results) go through `forceFill()`.
     *
     * @param  array<string, mixed>  $values
     */
    private static function write(Model $model, array $values): void
    {
        $fillable = array_flip($model->getFillable());
        $model->fill(array_intersect_key($values, $fillable));
        $model->forceFill(array_diff_key($values, $fillable));
        $model->save();
    }

    /** @param array<string, mixed> $op @return class-string<Model> */
    private function model(array $op): string
    {
        return Contract::model($op['entity']);
    }

    /**
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private static function inputValues(array $op, array $input): array
    {
        return self::valuesOf($op['inputs'], $input);
    }

    /**
     * @param  list<array{key: string, column: string}>  $inputs
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private static function valuesOf(array $inputs, array $input): array
    {
        $values = [];
        foreach ($inputs as $i) {
            if (array_key_exists($i['key'], $input)) {
                $values[$i['column']] = $input[$i['key']];
            }
        }

        return $values;
    }

    /**
     * C3-C1: locks every contested parent of the whole write (an order's products) in one sorted
     * order before anything is written, so two writes over the same rows never deadlock. The
     * capacity trigger stays correct without it.
     *
     * @param  array<string, mixed>  $op
     * @param  list<array{0: string, 1: array<string, mixed>}>  $groups
     */
    private function lockSorted(array $op, array $groups): void
    {
        $wanted = [];
        foreach ($groups as [$entity, $values]) {
            $e = Contract::get()['entities'][$entity] ?? null;
            foreach ($op['locks'] as $lock) {
                $target = Contract::get()['entities'][$lock] ?? null;
                foreach ($e['columns'] ?? [] as $col) {
                    if ($target && $col['ref'] === $lock && ($values[$col['column']] ?? null) !== null) {
                        $wanted[$target['table']][(string) $values[$col['column']]] = true;
                        break;
                    }
                }
            }
        }
        ksort($wanted);
        foreach ($wanted as $table => $ids) {
            $list = array_keys($ids);
            sort($list);
            foreach ($list as $id) {
                DB::table($table)->where('id', $id)->lockForUpdate()->first();
            }
        }
    }

    /**
     * Locks the rows two people could take at once (a slot, a product's stock) until commit.
     *
     * @param  array<string, mixed>  $op
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $values
     */
    private function lockParents(array $op, array $e, array $values): void
    {
        foreach ($op['locks'] as $lock) {
            $target = Contract::get()['entities'][$lock] ?? null;
            foreach ($e['columns'] as $col) {
                if ($target && $col['ref'] === $lock && array_key_exists($col['column'], $values)) {
                    DB::table($target['table'])->where('id', $values[$col['column']])->lockForUpdate()->first();
                    break;
                }
            }
        }
    }

    /**
     * Copies parent values the row keeps at the time of the write (e.g. the price of a line).
     *
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function snapshots(array $e, array $values): array
    {
        foreach ($e['columns'] as $col) {
            if (! $col['snapshotOf'] || array_key_exists($col['column'], $values)) {
                continue;
            }
            [$source, $field] = explode('.', $col['snapshotOf']);
            $parent = Contract::get()['entities'][$source] ?? null;
            $from = null;
            foreach ($parent['columns'] ?? [] as $p) {
                if ($p['field'] === $field) {
                    $from = $p;
                }
            }
            foreach ($e['columns'] as $link) {
                if ($parent && $from && $link['ref'] === $source && ($values[$link['column']] ?? null) !== null) {
                    // Copied only from a row the caller may read (never an unpublished product's price).
                    $readable = Access::scope($source, 'read', $this->viewer);
                    $row = $readable === null ? null : DB::table($parent['table'])
                        ->where('id', $values[$link['column']])
                        ->whereRaw('('.$readable[0].')', $readable[1])
                        ->first([$from['column']]);
                    if ($row === null) {
                        throw new HttpError(404, 'not_found', 'No '.$source.' you may see.');
                    }
                    $values[$col['column']] = $row->{$from['column']};
                    break;
                }
            }
        }

        return $values;
    }

    private function createsForAll(string $entity): bool
    {
        foreach (Contract::get()['policies'] as $p) {
            if ($p['entity'] === $entity && $p['action'] === 'create' && $p['condition'] === 'all'
                && $this->viewer->has($p['role'])) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $values
     */
    private function assertMember(array $e, array $values): void
    {
        $tenant = $e['tenantColumn'] ? ($values[$e['tenantColumn']] ?? null) : null;
        $member = $tenant !== null && DB::table('tenant_members')
            ->where('tenant_id', $tenant)->where('user_id', $this->viewer->id)->exists();
        if (! $member) {
            throw new HttpError(403, 'not_allowed', 'You do not belong to this shop.');
        }
    }
}
