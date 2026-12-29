<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Shop extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'name',
        'slug',
        'address',
        'timezone',
        'max_weekly_hours',
        'max_weekly_days',
        'qr_rotation_seconds',
        'clock_in_grace_minutes',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'max_weekly_hours' => 'integer',
            'max_weekly_days' => 'integer',
            'qr_rotation_seconds' => 'integer',
            'clock_in_grace_minutes' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function shifts(): HasMany
    {
        return $this->hasMany(Shift::class);
    }

    public function timeEntries(): HasMany
    {
        return $this->hasMany(TimeEntry::class);
    }

    public function qrTokens(): HasMany
    {
        return $this->hasMany(QrToken::class);
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class);
    }
}
