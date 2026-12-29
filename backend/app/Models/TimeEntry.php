<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class TimeEntry extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'shop_id',
        'user_id',
        'shift_id',
        'clock_in_at',
        'clock_out_at',
        'break_minutes',
        'break_started_at',
        'status',
        'approved_by',
        'approved_at',
        'notes',
        'clock_in_photo_path',
        'clock_in_signature_path',
        'clock_out_photo_path',
        'clock_out_signature_path',
        'clock_method',
        'auto_closed',
    ];

    protected function casts(): array
    {
        return [
            'clock_in_at' => 'datetime',
            'clock_out_at' => 'datetime',
            'break_minutes' => 'integer',
            'break_started_at' => 'datetime',
            'approved_at' => 'datetime',
            'auto_closed' => 'boolean',
        ];
    }

    public function durationMinutes(): int
    {
        if (! $this->clock_out_at) {
            return 0;
        }

        $gross = (int) round($this->clock_in_at->diffInMinutes($this->clock_out_at));

        return max(0, $gross - (int) $this->break_minutes);
    }

    public function shop(): BelongsTo
    {
        return $this->belongsTo(Shop::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function shift(): BelongsTo
    {
        return $this->belongsTo(Shift::class);
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
