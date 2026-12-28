<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Permission;
use App\Models\Role;
use App\Services\DeletionGuardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

class RoleController extends Controller
{
    public function permissions(): JsonResponse
    {
        $permissions = Permission::orderBy('group')->orderBy('name')->get();

        return response()->json([
            'data' => $permissions->groupBy('group'),
        ]);
    }

    public function index(): JsonResponse
    {
        $roles = Role::with('permissions:id,name,group,label')
            ->withCount('users')
            ->orderBy('id')
            ->get();

        return response()->json([
            'data' => $roles,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100', 'alpha_dash', Rule::unique('roles', 'name')],
            'label' => ['required', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:255'],
            'permission_ids' => ['sometimes', 'array'],
            'permission_ids.*' => ['integer', 'exists:permissions,id'],
        ]);

        $role = Role::create([
            'name' => mb_strtolower($validated['name']),
            'label' => $validated['label'],
            'description' => $validated['description'] ?? null,
            'is_system' => false,
        ]);

        if (! empty($validated['permission_ids'])) {
            $role->permissions()->sync($validated['permission_ids']);
        }

        AuditLog::create([
            'shop_id' => null,
            'user_id' => $request->user()->id,
            'entity_type' => 'role',
            'entity_id' => $role->id,
            'action' => 'created',
            'new_values' => [
                'name' => $role->name,
                'label' => $role->label,
                'permission_ids' => $validated['permission_ids'] ?? [],
            ],
            'ip_address' => $request->ip(),
        ]);

        $role->load('permissions:id,name,group,label');

        return response()->json([
            'data' => $role,
        ], Response::HTTP_CREATED);
    }

    public function update(Request $request, Role $role): JsonResponse
    {
        $rules = [
            'label' => ['sometimes', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:255'],
        ];

        if (! $role->is_system) {
            $rules['name'] = ['sometimes', 'string', 'max:100', 'alpha_dash', Rule::unique('roles', 'name')->ignore($role->id)];
        }

        $validated = $request->validate($rules);

        if (isset($validated['name'])) {
            $validated['name'] = mb_strtolower($validated['name']);
        }

        $oldValues = $role->only(['name', 'label', 'description']);
        $role->fill($validated)->save();

        AuditLog::create([
            'shop_id' => null,
            'user_id' => $request->user()->id,
            'entity_type' => 'role',
            'entity_id' => $role->id,
            'action' => 'updated',
            'old_values' => $oldValues,
            'new_values' => $role->only(['name', 'label', 'description']),
            'ip_address' => $request->ip(),
        ]);

        $role->load('permissions:id,name,group,label');

        return response()->json([
            'data' => $role,
        ]);
    }

    public function destroy(Request $request, Role $role, DeletionGuardService $guard): JsonResponse
    {
        if ($role->is_system) {
            return response()->json([
                'message' => 'System roles cannot be deleted.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $blocked = $guard->check('this role', [
            'user(s)' => $role->users()->count(),
        ]);

        if ($blocked) {
            return $blocked;
        }

        $oldValues = $role->only(['name', 'label']);
        $role->delete();

        AuditLog::create([
            'shop_id' => null,
            'user_id' => $request->user()->id,
            'entity_type' => 'role',
            'entity_id' => $role->id,
            'action' => 'deleted',
            'old_values' => $oldValues,
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'message' => 'Role deleted successfully.',
        ]);
    }

    public function syncPermissions(Request $request, Role $role): JsonResponse
    {
        $validated = $request->validate([
            'permission_ids' => ['required', 'array'],
            'permission_ids.*' => ['integer', 'exists:permissions,id'],
        ]);

        // Prevent Super Admin from locking themselves out of Role & Permission management
        if ($role->name === 'super_admin') {
            $requiredIds = Permission::whereIn('name', ['roles.view', 'roles.edit'])->pluck('id')->all();
            foreach ($requiredIds as $reqId) {
                if (! in_array($reqId, $validated['permission_ids'], true)) {
                    return response()->json([
                        'message' => 'Cannot remove roles.view or roles.edit from super_admin.',
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }
            }
        }

        $oldPermissions = $role->permissions()->pluck('permissions.name')->values()->all();
        $role->permissions()->sync($validated['permission_ids']);
        $newPermissions = $role->permissions()->pluck('permissions.name')->values()->all();

        AuditLog::create([
            'shop_id' => null,
            'user_id' => $request->user()->id,
            'entity_type' => 'role',
            'entity_id' => $role->id,
            'action' => 'permissions_synced',
            'old_values' => ['permissions' => $oldPermissions],
            'new_values' => ['permissions' => $newPermissions],
            'ip_address' => $request->ip(),
        ]);

        $role->load('permissions:id,name,group,label');

        return response()->json([
            'data' => $role,
        ]);
    }
}
