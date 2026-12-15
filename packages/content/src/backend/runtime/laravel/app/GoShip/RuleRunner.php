<?php

namespace App\GoShip;

use App\GoShip\Rules\Registry;

/** Runs the business rule of an operation (app/GoShip/Rules/<Operation>Rule.php), if it has one. */
final class RuleRunner
{
    public static function run(string $operation, RuleContext $ctx): void
    {
        $class = Registry::RULES[$operation] ?? null;
        if ($class !== null) {
            (new $class)($ctx);
        }
    }

    /**
     * Operations whose rule file is still a TODO (its DONE flag is false), or whose COVERS misses
     * a required rule the contract states now (V1 C5: a new or changed rule is built again).
     *
     * @return list<string>
     */
    public static function pending(): array
    {
        $required = [];
        foreach (Contract::get()['operations'] as $op) {
            $required[$op['id']] = array_values(array_filter(
                $op['rules'] ?? [],
                fn (string $r): bool => array_filter($op['requires'] ?? [], fn (string $id): bool => str_starts_with($r, $id.' (')) !== [],
            ));
        }

        return array_keys(array_filter(Registry::RULES, function (string $c, string $op) use ($required): bool {
            $covers = defined($c.'::COVERS') ? constant($c.'::COVERS') : [];

            return ! constant($c.'::DONE') || array_diff($required[$op] ?? [], $covers) !== [];
        }, ARRAY_FILTER_USE_BOTH));
    }
}
