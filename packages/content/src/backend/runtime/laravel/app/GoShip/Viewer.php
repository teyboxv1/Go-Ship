<?php

namespace App\GoShip;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Support\Facades\DB;

/** The signed-in user (or a guest): id and the roles an admin granted in `user_roles`. */
final class Viewer
{
    /** @param  list<string>  $roles */
    public function __construct(
        public readonly ?string $id,
        public readonly array $roles,
        public readonly ?Authenticatable $user = null,
    ) {}

    public static function from(?Authenticatable $user): self
    {
        if ($user === null) {
            return new self(null, []);
        }
        $id = (string) $user->getAuthIdentifier();

        return new self($id, DB::table('user_roles')->where('user_id', $id)->pluck('role')->all(), $user);
    }

    public function has(string $role): bool
    {
        return in_array($role, $this->roles, true);
    }
}
