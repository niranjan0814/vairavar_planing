<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Mail\WelcomeTemporaryPasswordMail;
use App\Models\AuditLog;
use App\Models\Role;
use App\Models\User;
use App\Services\DeletionGuardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();

        $query = User::query()->with(['role.permissions', 'shop']);

        if ($actor->isSuperAdmin()) {
            if ($request->filled('shop_id')) {
                $query->where('shop_id', $request->integer('shop_id'));
            }
            if ($request->filled('role_id')) {
                $query->where('role_id', $request->integer('role_id'));
            }
        } else {
            // Managers are strictly scoped to their own shop
            $query->where('shop_id', $actor->shop_id);
        }

        $users = $query->orderBy('name')->get();

        return response()->json([
            'data' => UserResource::collection($users),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        $request->merge([
            'email' => is_string($request->input('email'))
                ? mb_strtolower(trim($request->input('email')))
                : $request->input('email'),
        ]);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            'phone' => ['nullable', 'string', 'max:50'],
            'role_id' => ['required', 'integer', 'exists:roles,id'],
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'contract_hours' => ['nullable', 'numeric', 'min:0', 'max:168'],
            'hourly_rate' => ['nullable', 'numeric', 'min:0', 'max:500'],
            'is_active' => ['sometimes', 'boolean'],
            'kiosk_pin' => ['nullable', 'digits:4'],
        ]);

        $targetRole = Role::findOrFail($validated['role_id']);

        // Enforce single Super Admin rule
        if ($targetRole->name === 'super_admin' && User::whereHas('role', fn ($q) => $q->where('name', 'super_admin'))->exists()) {
            return response()->json([
                'message' => 'Only one Super Admin account is allowed.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($actor->isSuperAdmin()) {
            $shopId = $targetRole->name === 'super_admin'
                ? null
                : ($validated['shop_id'] ?? null);

            if ($targetRole->name !== 'super_admin' && ! $shopId) {
                return response()->json([
                    'message' => 'A shop_id is required when creating a non-super_admin user.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        } else {
            // Only super_admin can create managers or super_admins
            if ($targetRole->name !== 'staff') {
                return response()->json([
                    'message' => 'Forbidden. Managers can only create staff accounts.',
                ], Response::HTTP_FORBIDDEN);
            }

            if (isset($validated['shop_id']) && (int) $validated['shop_id'] !== (int) $actor->shop_id) {
                return response()->json([
                    'message' => 'Forbidden. Managers can only create staff in their own shop.',
                ], Response::HTTP_FORBIDDEN);
            }

            $shopId = $actor->shop_id;
        }

        $temporaryPassword = Str::password(12);

        $user = User::create([
            'shop_id' => $shopId,
            'role_id' => $targetRole->id,
            'name' => $validated['name'],
            'email' => $validated['email'],
            'phone' => $validated['phone'] ?? null,
            'password' => $temporaryPassword,
            'kiosk_pin_hash' => ! empty($validated['kiosk_pin']) ? Hash::make($validated['kiosk_pin']) : null,
            'must_change_password' => true,
            'contract_hours' => $validated['contract_hours'] ?? null,
            'hourly_rate' => $validated['hourly_rate'] ?? null,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        Mail::to($user->email)->send(
            new WelcomeTemporaryPasswordMail($user, $temporaryPassword, $targetRole->label)
        );

        AuditLog::create([
            'shop_id' => $user->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'user',
            'entity_id' => $user->id,
            'action' => 'created',
            'new_values' => [
                'name' => $user->name,
                'email' => $user->email,
                'role' => $targetRole->name,
                'shop_id' => $user->shop_id,
            ],
            'ip_address' => $request->ip(),
        ]);

        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'data' => new UserResource($user),
            'message' => 'User created and temporary password sent via email.',
        ], Response::HTTP_CREATED);
    }

    public function show(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $user->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot view users from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'data' => new UserResource($user),
        ]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $user->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot update users from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        if ($request->has('email') && is_string($request->input('email'))) {
            $request->merge([
                'email' => mb_strtolower(trim($request->input('email'))),
            ]);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'phone' => ['nullable', 'string', 'max:50'],
            'role_id' => ['sometimes', 'integer', 'exists:roles,id'],
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'contract_hours' => ['nullable', 'numeric', 'min:0', 'max:168'],
            'hourly_rate' => ['nullable', 'numeric', 'min:0', 'max:500'],
            'is_active' => ['sometimes', 'boolean'],
            'kiosk_pin' => ['nullable', 'digits:4'],
        ]);

        if ($actor->isSuperAdmin() && array_key_exists('role_id', $validated)) {
            $targetRole = Role::findOrFail($validated['role_id']);
            if ($targetRole->name === 'super_admin' && ! $user->isSuperAdmin()) {
                return response()->json([
                    'message' => 'Only one Super Admin account is allowed.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        if (! $actor->isSuperAdmin()) {
            if ($actor->id === $user->id) {
                return response()->json([
                    'message' => 'Please use your profile page to update your own account.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            if ($user->role?->name !== 'staff') {
                return response()->json([
                    'message' => 'Forbidden. Managers can only edit staff accounts.',
                ], Response::HTTP_FORBIDDEN);
            }

            if (array_key_exists('role_id', $validated)) {
                $targetRole = Role::findOrFail($validated['role_id']);

        // Enforce single Super Admin rule
        if ($targetRole->name === 'super_admin' && User::whereHas('role', fn ($q) => $q->where('name', 'super_admin'))->exists()) {
            return response()->json([
                'message' => 'Only one Super Admin account is allowed.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
                if ($targetRole->name !== 'staff') {
                    return response()->json([
                        'message' => 'Forbidden. Managers cannot assign non-staff roles.',
                    ], Response::HTTP_FORBIDDEN);
                }
            }

            if (array_key_exists('shop_id', $validated) && (int) $validated['shop_id'] !== (int) $actor->shop_id) {
                return response()->json([
                    'message' => 'Forbidden. Managers cannot move users to another shop.',
                ], Response::HTTP_FORBIDDEN);
            }
        }

        $oldValues = $user->only(['name', 'email', 'phone', 'role_id', 'shop_id', 'contract_hours', 'hourly_rate', 'is_active']);

        $pinInput = $validated['kiosk_pin'] ?? null;
        unset($validated['kiosk_pin']);

        $user->fill($validated);
        if (! empty($pinInput)) {
            $user->kiosk_pin_hash = Hash::make($pinInput);
        }
        $user->save();

        AuditLog::create([
            'shop_id' => $user->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'user',
            'entity_id' => $user->id,
            'action' => 'updated',
            'old_values' => $oldValues,
            'new_values' => $user->only(['name', 'email', 'phone', 'role_id', 'shop_id', 'contract_hours', 'hourly_rate', 'is_active']),
            'ip_address' => $request->ip(),
        ]);

        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'data' => new UserResource($user),
        ]);
    }

    public function updateStatus(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'is_active' => ['required', 'boolean'],
        ]);

        if ($actor->id === $user->id) {
            return response()->json([
                'message' => 'You cannot deactivate your own account.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($user->isSuperAdmin()) {
            return response()->json([
                'message' => 'The Super Admin account cannot be deactivated.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $actor->isSuperAdmin() && (int) $user->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot change status of users from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        if (! $actor->isSuperAdmin() && $user->role?->name !== 'staff') {
            return response()->json([
                'message' => 'Forbidden. Managers can only manage staff status.',
            ], Response::HTTP_FORBIDDEN);
        }

        $oldStatus = $user->is_active;
        $user->forceFill(['is_active' => $validated['is_active']])->save();

        // Immediately terminate active sessions & tokens when disabled
        if (! $user->is_active) {
            if (Schema::hasTable('sessions')) {
                DB::table('sessions')->where('user_id', $user->id)->delete();
            }
            $user->tokens()->delete();
        }

        AuditLog::create([
            'shop_id' => $user->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'user',
            'entity_id' => $user->id,
            'action' => 'status_changed',
            'old_values' => ['is_active' => $oldStatus],
            'new_values' => ['is_active' => $user->is_active],
            'ip_address' => $request->ip(),
        ]);

        $user->load(['role.permissions', 'shop']);

        return response()->json([
            'data' => new UserResource($user),
            'message' => $user->is_active ? 'User enabled successfully.' : 'User disabled successfully.',
        ]);
    }

    public function destroy(Request $request, User $user, DeletionGuardService $guard): JsonResponse
    {
        $actor = $request->user();

        if ($actor->id === $user->id) {
            return response()->json([
                'message' => 'You cannot delete your own account.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $actor->isSuperAdmin() && (int) $user->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot delete users from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $blocked = $guard->check('this user', [
            'shift(s)' => $user->shifts()->count(),
            'time entry(ies)' => $user->timeEntries()->count(),
        ]);

        if ($blocked) {
            return $blocked;
        }

        $oldValues = $user->only(['name', 'email', 'role_id', 'shop_id']);
        $user->delete();

        if (Schema::hasTable('sessions')) {
            DB::table('sessions')->where('user_id', $user->id)->delete();
        }
        $user->tokens()->delete();

        AuditLog::create([
            'shop_id' => $user->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'user',
            'entity_id' => $user->id,
            'action' => 'deleted',
            'old_values' => $oldValues,
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'message' => 'User deleted successfully.',
        ]);
    }
}
