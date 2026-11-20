<?php

namespace App\Http\Controllers\GoShip;

use App\GoShip\HttpError;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/**
 * Sanctum SPA sign-in: the frontend first calls GET /sanctum/csrf-cookie, then these routes with
 * cookies and the X-XSRF-TOKEN header. Sessions live in an http-only cookie, never in JavaScript.
 */
final class AuthController
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:200'],
            'email' => ['required', 'email', 'max:320', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'max:200'],
        ]);
        $user = User::create($data);
        Auth::guard('web')->login($user);
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        return response()->json(['id' => $user->id, 'name' => $user->name, 'email' => $user->email], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);
        if (! Auth::guard('web')->attempt($credentials)) {
            throw new HttpError(401, 'sign_in_failed', 'The email or password is wrong.');
        }
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }
        $user = Auth::guard('web')->user();

        return response()->json(['id' => $user?->getAuthIdentifier()]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['ok' => true]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');
        if ($user === null) {
            throw new HttpError(401, 'sign_in', 'Sign in first.');
        }

        return response()->json(['id' => $user->getAuthIdentifier(), 'name' => $user->name, 'email' => $user->email]);
    }
}
