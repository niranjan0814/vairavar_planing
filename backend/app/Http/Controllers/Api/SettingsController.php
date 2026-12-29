<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Shop;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SettingsController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $actor = $request->user();

        if ($actor->isSuperAdmin()) {
            $shopId = $request->integer('shop_id');
            $shop = $shopId
                ? Shop::findOrFail($shopId)
                : Shop::where('is_active', true)->orderBy('id')->first();
        } else {
            $shop = $actor->shop;
        }

        if (! $shop) {
            return response()->json([
                'message' => 'No shop is assigned or available.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $shop->timezone ?: 'Europe/Paris',
                'clock_in_grace_minutes' => (int) ($shop->clock_in_grace_minutes ?? 30),
            ],
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'clock_in_grace_minutes' => ['required', 'integer', 'min:0', 'max:180'],
        ]);

        if ($actor->isSuperAdmin()) {
            $shop = isset($validated['shop_id'])
                ? Shop::findOrFail((int) $validated['shop_id'])
                : Shop::where('is_active', true)->orderBy('id')->first();
        } else {
            if (isset($validated['shop_id']) && (int) $validated['shop_id'] !== (int) $actor->shop_id) {
                return response()->json([
                    'message' => 'Forbidden. You cannot update settings for another shop.',
                ], Response::HTTP_FORBIDDEN);
            }
            $shop = $actor->shop;
        }

        if (! $shop) {
            return response()->json([
                'message' => 'No shop is assigned or available.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $oldValue = (int) ($shop->clock_in_grace_minutes ?? 30);
        $newValue = (int) $validated['clock_in_grace_minutes'];

        $shop->update(['clock_in_grace_minutes' => $newValue]);

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'shop_settings',
            'entity_id' => $shop->id,
            'action' => 'updated',
            'old_values' => ['clock_in_grace_minutes' => $oldValue],
            'new_values' => ['clock_in_grace_minutes' => $newValue],
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $shop->timezone ?: 'Europe/Paris',
                'clock_in_grace_minutes' => $newValue,
            ],
            'message' => 'Settings updated successfully.',
        ]);
    }
}
