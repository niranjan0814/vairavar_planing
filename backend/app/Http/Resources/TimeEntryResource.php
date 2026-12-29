<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\TimeEntry
 */
class TimeEntryResource extends JsonResource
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
            'shift_id' => $this->shift_id,
            'clock_in_at' => $this->clock_in_at?->utc()->toISOString(),
            'clock_out_at' => $this->clock_out_at?->utc()->toISOString(),
            'break_minutes' => $this->break_minutes,
            'break_started_at' => $this->break_started_at?->utc()->toISOString(),
            'is_on_break' => $this->clock_out_at === null && $this->break_started_at !== null,
            'duration_minutes' => $this->durationMinutes(),
            'status' => $this->status,
            'approved_by' => $this->approved_by,
            'approved_at' => $this->approved_at?->utc()->toISOString(),
            'notes' => $this->notes,
            'clock_method' => $this->clock_method ?? 'qr',
            'auto_closed' => (bool) $this->auto_closed,
            'has_clock_in_photo' => ! empty($this->clock_in_photo_path),
            'has_clock_in_signature' => ! empty($this->clock_in_signature_path),
            'has_clock_out_photo' => ! empty($this->clock_out_photo_path),
            'has_signature' => ! empty($this->clock_out_signature_path),
            'user' => $this->whenLoaded('user', fn () => $this->user ? [
                'id' => $this->user->id,
                'name' => $this->user->name,
                'email' => $this->user->email,
            ] : null),
            'shift' => $this->whenLoaded('shift', fn () => $this->shift ? [
                'id' => $this->shift->id,
                'label' => $this->shift->label,
                'position' => $this->shift->position,
                'start_at' => $this->shift->start_at?->utc()->toISOString(),
                'end_at' => $this->shift->end_at?->utc()->toISOString(),
            ] : null),
        ];
    }
}
