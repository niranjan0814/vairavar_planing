<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\Shop
 */
class ShopResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $manager = $this->relationLoaded('users')
            ? $this->users->first(fn ($u) => $u->role?->name === 'manager')
            : null;

        $staffCount = $this->relationLoaded('users')
            ? $this->users->filter(fn ($u) => $u->role?->name === 'staff')->count()
            : ($this->staff_count ?? 0);

        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'address' => $this->address,
            'timezone' => $this->timezone,
            'max_weekly_hours' => $this->max_weekly_hours,
            'max_weekly_days' => $this->max_weekly_days,
            'qr_rotation_seconds' => $this->qr_rotation_seconds,
            'clock_in_grace_minutes' => (int) ($this->clock_in_grace_minutes ?? 30),
            'is_active' => $this->is_active,
            'staff_count' => $staffCount,
            'manager' => $manager ? [
                'id' => $manager->id,
                'name' => $manager->name,
                'email' => $manager->email,
                'phone' => $manager->phone,
            ] : null,
            'created_at' => $this->created_at?->utc()->toISOString(),
        ];
    }
}
