<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\Shift
 */
class ShiftResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'shop_id' => $this->shop_id,
            'user_id' => $this->user_id,
            'label' => $this->label,
            'position' => $this->position,
            'start_at' => $this->start_at?->utc()->toISOString(),
            'end_at' => $this->end_at?->utc()->toISOString(),
            'break_minutes' => $this->break_minutes,
            'duration_minutes' => $this->durationMinutes(),
            'status' => $this->status,
            'notes' => $this->notes,
            'has_time_entries' => $this->when(
                $this->time_entries_count !== null,
                fn () => (int) $this->time_entries_count > 0
            ),
            'user' => $this->whenLoaded('user', fn () => $this->user ? [
                'id' => $this->user->id,
                'name' => $this->user->name,
            ] : null),
        ];
    }
}
