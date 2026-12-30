<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\User
 */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'avatar_url' => $this->avatar_url,
            'contract_hours' => $this->contract_hours !== null ? (float) $this->contract_hours : null,
            'hourly_rate' => $this->when(
                $request->user() && ($request->user()->hasPermission('users.view') || $request->user()->hasPermission('reports.view')),
                fn () => $this->hourly_rate !== null ? (float) $this->hourly_rate : null
            ),
            'is_active' => $this->is_active,
            'has_kiosk_pin' => ! empty($this->kiosk_pin_hash),
            'locale' => $this->locale ?? 'fr',
            'must_change_password' => $this->must_change_password,
            'password_changed_at' => $this->password_changed_at?->toISOString(),
            'last_login_at' => $this->last_login_at?->toISOString(),
            'role' => $this->whenLoaded('role', fn () => [
                'id' => $this->role->id,
                'name' => $this->role->name,
                'label' => $this->role->label,
            ]),
            'permissions' => $this->whenLoaded('role', fn () => $this->allPermissions()),
            'shop' => $this->whenLoaded('shop', fn () => $this->shop ? [
                'id' => $this->shop->id,
                'name' => $this->shop->name,
                'slug' => $this->shop->slug,
                'timezone' => $this->shop->timezone,
            ] : null),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}
