<?php

namespace App\GoShip;

use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;

/** Postgres error codes → status + code the frontend understands (never raw database text). */
final class Errors
{
    private const PG = [
        '23505' => [409, 'already_exists', 'This already exists.'],
        '23P01' => [409, 'overlaps', 'This time is already taken.'],
        '23514' => [422, 'rule_broken', 'A value is outside what is allowed.'],
        '23503' => [422, 'missing_link', 'Something this refers to does not exist.'],
        '23502' => [422, 'missing_value', 'A required value is missing.'],
        '22P02' => [422, 'invalid_value', 'A value has the wrong format.'],
    ];

    public static function fromQuery(QueryException $e): JsonResponse
    {
        $state = (string) ($e->errorInfo[0] ?? $e->getCode());
        if (! isset(self::PG[$state])) {
            report($e);

            return response()->json(['code' => 'internal', 'message' => 'Something went wrong. Please try again.'], 500);
        }
        [$status, $code, $message] = self::PG[$state];

        return response()->json(['code' => $code, 'message' => $message], $status);
    }
}
