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
     * Operations whose rule file is still a TODO (its DONE flag is false).
     *
     * @return list<string>
     */
    public static function pending(): array
    {
        return array_keys(array_filter(Registry::RULES, fn (string $c): bool => ! constant($c.'::DONE')));
    }
}
