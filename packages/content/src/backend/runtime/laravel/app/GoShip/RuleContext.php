<?php

namespace App\GoShip;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * What a business rule sees. It runs inside the operation's transaction, before the write: it may
 * read the database, change `values` (e.g. a total from database prices) or throw an HttpError.
 * On a list it runs before the query: add conditions to `query` (`->where('starts_at', '<=', now())`);
 * `input` is then the query string.
 */
final class RuleContext
{
    /**
     * @param  array<string, mixed>  $input  The validated request body (lists: the query string).
     * @param  array<string, mixed>  $values  Column values about to be written (inputs, owner, snapshots).
     * @param  array<string, mixed>  $operation
     * @param  array<string, list<array<string, mixed>>>  $nested  Rows written with it, by request
     *                                                             key (an order's `items`); set columns here too.
     * @param  Builder<Model>|null  $query  Lists only: every returned row must meet its conditions.
     */
    public function __construct(
        public readonly Viewer $viewer,
        public readonly array $input,
        public array $values,
        public readonly ?string $id,
        public readonly array $operation,
        public array $nested = [],
        public readonly ?Builder $query = null,
    ) {}
}
