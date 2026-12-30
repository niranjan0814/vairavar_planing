<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ShopResource;
use App\Mail\WelcomeTemporaryPasswordMail;
use App\Models\AuditLog;
use App\Models\Role;
use App\Models\Shop;
use App\Models\User;
use App\Services\DeletionGuardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

class ShopController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $allShops = Shop::query()->with(['users.role:id,name,label'])->orderBy('name')->get();

        $stats = [
            'total' => $allShops->count(),
            'active' => $allShops->where('is_active', true)->count(),
            'suspended' => $allShops->where('is_active', false)->count(),
        ];

        $filtered = $allShops;

        $status = $request->query('status');
        if ($status === 'active') {
            $filtered = $filtered->where('is_active', true);
        } elseif ($status === 'suspended') {
            $filtered = $filtered->where('is_active', false);
        }

        $search = trim((string) $request->query('search', ''));
        if ($search !== '') {
            $needle = mb_strtolower($search);
            $filtered = $filtered->filter(function (Shop $shop) use ($needle) {
                if (str_contains(mb_strtolower($shop->name), $needle)) {
                    return true;
                }
                if ($shop->address && str_contains(mb_strtolower($shop->address), $needle)) {
                    return true;
                }
                return $shop->users->contains(function ($u) use ($needle) {
                    return $u->role?->name === 'manager' && (
                        str_contains(mb_strtolower($u->name), $needle) ||
                        str_contains(mb_strtolower($u->email), $needle)
                    );
                });
            });
        }

        return response()->json([
            'stats' => $stats,
            'data' => ShopResource::collection($filtered->values()),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        if (is_string($request->input('manager_email'))) {
            $request->merge([
                'manager_email' => mb_strtolower(trim($request->input('manager_email'))),
            ]);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:500'],
            'timezone' => ['sometimes', 'timezone'],
            'max_weekly_hours' => ['sometimes', 'integer', 'min:1', 'max:168'],
            'max_weekly_days' => ['sometimes', 'integer', 'min:1', 'max:7'],
            'qr_rotation_seconds' => ['sometimes', 'integer', 'min:15', 'max:300'],
            'manager_name' => ['nullable', 'required_with:manager_email', 'string', 'max:255'],
            'manager_email' => ['nullable', 'required_with:manager_name', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            'manager_phone' => ['nullable', 'string', 'max:50', 'regex:/^[0-9+\-\s()]{6,20}$/'],
        ]);

        $hasManager = ! empty($validated['manager_name']) && ! empty($validated['manager_email']);
        $managerRole = $hasManager ? Role::where('name', 'manager')->firstOrFail() : null;
        $temporaryPassword = $hasManager ? Str::password(12) : null;

        $baseSlug = Str::slug($validated['name']) ?: 'shop';
        $slug = $baseSlug;
        $counter = 2;
        while (Shop::withTrashed()->where('slug', $slug)->exists()) {
            $slug = "{$baseSlug}-{$counter}";
            $counter++;
        }

        [$shop, $manager] = DB::transaction(function () use ($validated, $slug, $hasManager, $managerRole, $temporaryPassword, $request): array {
            $shop = Shop::create([
                'name' => $validated['name'],
                'slug' => $slug,
                'address' => $validated['address'] ?? null,
                'timezone' => $validated['timezone'] ?? 'Europe/Paris',
                'max_weekly_hours' => $validated['max_weekly_hours'] ?? 48,
                'max_weekly_days' => $validated['max_weekly_days'] ?? 6,
                'qr_rotation_seconds' => $validated['qr_rotation_seconds'] ?? 30,
                'is_active' => true,
            ]);

            $manager = null;
            if ($hasManager && $managerRole && $temporaryPassword) {
                $manager = User::create([
                    'shop_id' => $shop->id,
                    'role_id' => $managerRole->id,
                    'name' => $validated['manager_name'],
                    'email' => $validated['manager_email'],
                    'phone' => $validated['manager_phone'] ?? null,
                    'password' => $temporaryPassword,
                    'must_change_password' => true,
                    'is_active' => true,
                    'locale' => 'fr',
                ]);
            }

            AuditLog::create([
                'shop_id' => $shop->id,
                'user_id' => $request->user()->id,
                'entity_type' => 'shop',
                'entity_id' => $shop->id,
                'action' => 'created',
                'new_values' => [
                    'name' => $shop->name,
                    'slug' => $shop->slug,
                    'manager_email' => $manager?->email,
                ],
                'ip_address' => $request->ip(),
            ]);

            return [$shop, $manager];
        });

        if ($manager && $managerRole && $temporaryPassword) {
            Mail::to($manager->email)->send(
                new WelcomeTemporaryPasswordMail($manager, $temporaryPassword, $managerRole->label)
            );
        }

        $shop->load(['users.role:id,name,label']);

        return response()->json([
            'data' => new ShopResource($shop),
            'message' => $manager
                ? 'Restaurant created and manager credentials sent via email.'
                : 'Restaurant created successfully.',
        ], Response::HTTP_CREATED);
    }

    public function update(Request $request, Shop $shop): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:500'],
            'timezone' => ['sometimes', 'timezone'],
            'max_weekly_hours' => ['sometimes', 'integer', 'min:1', 'max:168'],
            'max_weekly_days' => ['sometimes', 'integer', 'min:1', 'max:7'],
            'qr_rotation_seconds' => ['sometimes', 'integer', 'min:15', 'max:300'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $oldValues = $shop->only(['name', 'address', 'timezone', 'max_weekly_hours', 'max_weekly_days', 'qr_rotation_seconds', 'is_active']);
        $shop->fill($validated)->save();

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $request->user()->id,
            'entity_type' => 'shop',
            'entity_id' => $shop->id,
            'action' => 'updated',
            'old_values' => $oldValues,
            'new_values' => $shop->only(['name', 'address', 'timezone', 'max_weekly_hours', 'max_weekly_days', 'qr_rotation_seconds', 'is_active']),
            'ip_address' => $request->ip(),
        ]);

        $shop->load(['users.role:id,name,label']);

        return response()->json([
            'data' => new ShopResource($shop),
        ]);
    }

    public function updateStatus(Request $request, Shop $shop): JsonResponse
    {
        $validated = $request->validate([
            'is_active' => ['required', 'boolean'],
        ]);

        $oldStatus = $shop->is_active;
        $shop->forceFill(['is_active' => $validated['is_active']])->save();

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $request->user()->id,
            'entity_type' => 'shop',
            'entity_id' => $shop->id,
            'action' => 'status_changed',
            'old_values' => ['is_active' => $oldStatus],
            'new_values' => ['is_active' => $shop->is_active],
            'ip_address' => $request->ip(),
        ]);

        $shop->load(['users.role:id,name,label']);

        return response()->json([
            'data' => new ShopResource($shop),
            'message' => $shop->is_active ? 'Restaurant activated.' : 'Restaurant suspended.',
        ]);
    }

    public function destroy(Request $request, Shop $shop, DeletionGuardService $guard): JsonResponse
    {
        $blocked = $guard->check('this restaurant', [
            'user(s)' => $shop->users()->count(),
            'shift(s)' => $shop->shifts()->count(),
            'time entry(ies)' => $shop->timeEntries()->count(),
        ]);

        if ($blocked) {
            return $blocked;
        }

        $oldValues = $shop->only(['name', 'slug', 'address', 'is_active']);
        $shop->delete();

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $request->user()->id,
            'entity_type' => 'shop',
            'entity_id' => $shop->id,
            'action' => 'deleted',
            'old_values' => $oldValues,
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'message' => 'Restaurant deleted successfully.',
        ]);
    }
}
