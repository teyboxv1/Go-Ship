<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

/** Rate limits per kind of operation (routes use `throttle:goship-<class>`), per user or visitor. */
final class GoShipServiceProvider extends ServiceProvider
{
    private const PER_MINUTE = ['auth' => 10, 'write' => 30, 'search' => 60, 'default' => 120];

    public function boot(): void
    {
        foreach (self::PER_MINUTE as $class => $perMinute) {
            RateLimiter::for('goship-'.$class, fn (Request $request) => Limit::perMinute($perMinute)
                ->by($class.':'.($request->user('sanctum')?->getAuthIdentifier() ?? $request->ip()))
                ->response(fn (Request $request, array $headers) => response()->json(
                    ['code' => 'too_many_requests', 'message' => 'Too many requests. Try again soon.'],
                    429,
                    $headers,
                )));
        }
    }
}
