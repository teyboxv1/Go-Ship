<?php

namespace App\GoShip;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** An error with the HTTP status and a short code the screens can show a message for. */
final class HttpError extends RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
    ) {
        parent::__construct($message);
    }

    /** Laravel calls this to turn the error into a response (never raw database text). */
    public function render(): JsonResponse
    {
        return response()->json(['code' => $this->errorCode, 'message' => $this->getMessage()], $this->status);
    }
}
