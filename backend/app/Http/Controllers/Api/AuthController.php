<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Symfony\Component\HttpFoundation\Response;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
        ]);

        $email = mb_strtolower(trim($validated['email']));
        $user = User::where('email', $email)->first();

        if (! $user || ! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => __('messages.auth.invalid_credentials'),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $user->is_active) {
            return response()->json([
                'message' => __('messages.auth.account_deactivated'),
            ], Response::HTTP_FORBIDDEN);
        }

        Auth::guard('web')->login($user);

        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        $user->forceFill(['last_login_at' => now()])->save();
        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'user' => new UserResource($user),
            'must_change_password' => $user->must_change_password,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json([
            'message' => __('messages.auth.logged_out'),
        ]);
    }

    public function updateAvatar(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'avatar_url' => ['nullable', 'string', 'max:524288'],
        ]);

        $avatarUrl = $validated['avatar_url'] ?? null;

        if ($avatarUrl !== null && ! preg_match('/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+\/=]+$/', $avatarUrl)) {
            return response()->json([
                'message' => app()->getLocale() === 'fr'
                    ? 'Format d’image invalide (JPEG, PNG ou WebP requis).'
                    : 'Invalid image format (JPEG, PNG, or WebP required).',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = $request->user();
        $user->forceFill(['avatar_url' => $avatarUrl])->save();
        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'user' => new UserResource($user),
            'message' => app()->getLocale() === 'fr'
                ? ($avatarUrl ? 'Photo de profil mise à jour.' : 'Photo de profil supprimée.')
                : ($avatarUrl ? 'Profile photo updated.' : 'Profile photo removed.'),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load(['role.permissions', 'shop']);

        return response()->json([
            'user' => new UserResource($user),
            'must_change_password' => $user->must_change_password,
        ]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => [
                'required',
                'string',
                'confirmed',
                Password::min(8)->mixedCase()->numbers()->symbols(),
            ],
        ]);

        $user = $request->user();

        if (! Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Current password is incorrect.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user->forceFill([
            'password' => $validated['password'],
            'must_change_password' => false,
            'password_changed_at' => now(),
        ])->save();

        AuditLog::create([
            'shop_id' => $user->shop_id,
            'user_id' => $user->id,
            'entity_type' => 'user',
            'entity_id' => $user->id,
            'action' => 'password_changed',
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'message' => 'Password changed successfully.',
            'must_change_password' => false,
        ]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'locale' => ['required', 'string', Rule::in(['fr', 'en'])],
        ]);

        $user = $request->user();
        $user->forceFill(['locale' => $validated['locale']])->save();
        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'user' => new UserResource($user),
            'message' => 'Preferences updated successfully.',
        ]);
    }
}
