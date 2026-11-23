<?php

namespace App\GoShip;

/**
 * The per-app Backend Contract the runtime reads (app/GoShip/contract.json, written by Go Ship):
 * tables with typed columns and rules, who owns each row (as SQL), policies per role, operations
 * with their inputs and safety settings, and status flows.
 */
final class Contract
{
    /** @var array<string, mixed>|null */
    private static ?array $data = null;

    /** @return array<string, mixed> */
    public static function get(): array
    {
        return self::$data ??= json_decode(
            (string) file_get_contents(__DIR__.'/contract.json'),
            true,
            512,
            JSON_THROW_ON_ERROR,
        );
    }

    /** @return array<string, mixed> */
    public static function entity(string $name): array
    {
        return self::get()['entities'][$name] ?? throw new HttpError(404, 'not_found', 'Unknown record type.');
    }

    /** @return array<string, mixed> */
    public static function operation(string $id): array
    {
        foreach (self::get()['operations'] as $op) {
            if ($op['id'] === $id) {
                return $op;
            }
        }
        throw new HttpError(404, 'not_found', 'Unknown operation.');
    }

    /** @return class-string<\Illuminate\Database\Eloquent\Model> */
    public static function model(string $entity): string
    {
        return self::entity($entity)['model'];
    }

    public static function role(string $role): ?string
    {
        return self::get()['roles'][$role] ?? null;
    }
}
