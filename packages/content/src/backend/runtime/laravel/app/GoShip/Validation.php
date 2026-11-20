<?php

namespace App\GoShip;

use Illuminate\Validation\Rule;

/** Laravel validation rules for an operation's inputs: types and limits from the contract. */
final class Validation
{
    /**
     * @param  array<string, mixed>  $e
     * @param  array<string, mixed>  $op
     * @return array<string, list<mixed>>
     */
    public static function rules(array $e, array $op): array
    {
        $rules = [];
        foreach ($op['inputs'] as $input) {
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
            $rules[$input['key']] = [...$presence, ...self::base($col), ...self::checks($col, $e)];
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
