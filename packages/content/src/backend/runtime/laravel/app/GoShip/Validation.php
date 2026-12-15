<?php

namespace App\GoShip;

use Illuminate\Validation\Rule;

/** Laravel validation rules for an operation's inputs: types and limits from the contract. */
final class Validation
{
    /**
     * Rules for the main row's inputs, plus each nested group: lines (an order's `items`) as a
     * list of 1–100 objects, a linked row (a delivery `address`) as one object.
     *
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $op
     * @return array<string, list<mixed>>
     */
    public static function rules(array $e, array $op): array
    {
        $rules = self::columns($e, $op['inputs'], '');
        foreach ($op['nested'] ?? [] as $n) {
            $child = $n['link'] === 'child';
            $rules[$n['key']] = $child ? ['required', 'array', 'min:1', 'max:100'] : ['required', 'array'];
            $prefix = $child ? $n['key'].'.*.' : $n['key'].'.';
            if ($child) {
                $rules[$n['key'].'.*'] = ['array'];
            }
            $rules = [...$rules, ...self::columns(Contract::entity($n['entity']), $n['inputs'], $prefix)];
        }

        return $rules;
    }

    /**
     * V1 (C5): what a status move takes besides the move (a condition note): its own inputs,
     * each optional, with types and limits from the contract.
     *
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $op
     * @return array<string, list<mixed>>
     */
    public static function moveRules(array $e, array $op): array
    {
        return array_map(
            fn (array $r): array => ['sometimes', ...array_values(array_diff($r, ['required', 'present', 'sometimes']))],
            self::columns($e, $op['inputs'], ''),
        );
    }

    /**
     * @param  array<string, mixed>  $e
     * @param  list<array{key: string, column: string}>  $inputs
     * @return array<string, list<mixed>>
     */
    private static function columns(array $e, array $inputs, string $prefix): array
    {
        $rules = [];
        foreach ($inputs as $input) {
            $col = null;
            foreach ($e['columns'] as $c) {
                if ($c['column'] === $input['column']) {
                    $col = $c;
                }
            }
            if ($col === null) {
                continue;
            }
            $presence = $col['nullable'] ? ['sometimes', 'nullable'] : [$col['type'] === 'jsonb' ? 'present' : 'required'];
            $rules[$prefix.$input['key']] = [...$presence, ...self::base($col), ...self::checks($col, $e)];
        }

        return $rules;
    }

    /**
     * @param  array<string, mixed>  $col
     * @return list<mixed>
     */
    private static function base(array $col): array
    {
        return match ($col['type']) {
            'uuid', 'ref' => ['uuid'],
            'int', 'money' => ['integer'],
            'numeric' => ['numeric'],
            'bool' => ['boolean'],
            'date' => ['date_format:Y-m-d'],
            'timestamptz' => ['date'],
            'jsonb' => [],
            'enum' => $col['enumValues'] ? [Rule::in($col['enumValues'])] : ['string'],
            default => ['string'],
        };
    }

    /**
     * The column's checks from the contract, applied before the database sees the value.
     *
     * @param  array<string, mixed>  $col
     * @param  array<string, mixed>  $e
     * @return list<mixed>
     */
    private static function checks(array $col, array $e): array
    {
        $numeric = in_array($col['type'], ['int', 'money', 'numeric'], true);
        $text = ! $numeric && ! in_array($col['type'], ['uuid', 'ref', 'bool', 'date', 'timestamptz', 'jsonb'], true);
        $out = [];
        foreach ($e['checks'] as $chk) {
            if ($chk['column'] !== $col['column']) {
                continue;
            }
            if ($chk['kind'] === 'range' && $numeric) {
                if (isset($chk['min'])) {
                    $out[] = 'min:'.$chk['min'];
                }
                if (isset($chk['max'])) {
                    $out[] = 'max:'.$chk['max'];
                }
            }
            if ($chk['kind'] === 'length' && $text && isset($chk['max'])) {
                $out[] = 'max:'.$chk['max'];
            }
            if ($chk['kind'] === 'in' && ! empty($chk['values'])) {
                $out[] = Rule::in($chk['values']);
            }
        }

        return $out;
    }
}
