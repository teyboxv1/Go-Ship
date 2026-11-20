<?php

namespace App\Http\Controllers\GoShip;

use App\GoShip\Engine;
use App\GoShip\Errors;
use App\GoShip\OperationRequest;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;

/** Every operation of the Backend Contract (routes/api.php names which one via `operation`). */
final class OperationController
{
    public function __invoke(OperationRequest $request): JsonResponse
    {
        $op = $request->operation();
        $engine = new Engine($request->viewer());
        $id = (string) $request->route('id');
        try {
            return match ($op['kind']) {
                'list' => response()->json($engine->list($op, $request->query())),
                'create' => response()->json(
                    $engine->create($op, $request->validated(), $request->header('Idempotency-Key')),
                    201,
                ),
                'transition' => response()->json($engine->transition($op, $id, $request->json()->all())),
                default => response()->json($engine->update($op, $id, $request->validated())),
            };
        } catch (QueryException $e) {
            return Errors::fromQuery($e);
        }
    }
}
