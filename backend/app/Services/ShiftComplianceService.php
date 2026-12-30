<?php

namespace App\Services;

use App\Models\Shift;
use App\Models\Shop;
use App\Models\User;
use Carbon\CarbonImmutable;

class ShiftComplianceService
{
    /**
     * Evaluate ISO-week compliance for a user in a shop (France 48h / 6-day rule).
     *
     * @return array{
     *   week_start: string,
     *   week_end: string,
     *   weekly_minutes: int,
     *   weekly_hours: float,
     *   worked_days: int,
     *   max_weekly_hours: int,
     *   max_weekly_days: int,
     *   warnings: array<int, array{code: string, message: string, limit: int|float, actual: int|float}>
     * }
     */
    public function checkWeek(Shop $shop, int $userId, CarbonImmutable $referenceDate): array
    {
        $tz = $shop->timezone ?: 'Europe/Paris';
        $localRef = $referenceDate->setTimezone($tz);
        $weekStartLocal = $localRef->startOfWeek(CarbonImmutable::MONDAY);
        $weekEndLocal = $localRef->endOfWeek(CarbonImmutable::SUNDAY);

        $shifts = Shift::query()
            ->where('shop_id', $shop->id)
            ->where('user_id', $userId)
            ->where('start_at', '<', $weekEndLocal->utc())
            ->where('end_at', '>', $weekStartLocal->utc())
            ->get();

        $weeklyMinutes = 0;
        $days = [];

        foreach ($shifts as $shift) {
            $weeklyMinutes += $shift->durationMinutes();
            $days[$shift->start_at->setTimezone($tz)->toDateString()] = true;
        }

        $weeklyHours = round($weeklyMinutes / 60, 2);
        $workedDays = count($days);
        $maxHours = (int) $shop->max_weekly_hours;
        $maxDays = (int) $shop->max_weekly_days;

        $warnings = [];

        if ($weeklyHours > $maxHours) {
            $warnings[] = [
                'code' => 'max_weekly_hours_exceeded',
                'message' => __('messages.compliance.max_weekly_hours_exceeded', [
                    'actual' => $weeklyHours,
                    'limit' => $maxHours,
                ]),
                'limit' => $maxHours,
                'actual' => $weeklyHours,
            ];
        }

        if ($workedDays > $maxDays) {
            $warnings[] = [
                'code' => 'max_weekly_days_exceeded',
                'message' => __('messages.compliance.max_weekly_days_exceeded', [
                    'actual' => $workedDays,
                    'limit' => $maxDays,
                ]),
                'limit' => $maxDays,
                'actual' => $workedDays,
            ];
        }

        $user = User::find($userId);
        $contractHours = (float) ($user?->contract_hours ?? 0);
        if ($contractHours > 0 && $weeklyHours > $contractHours) {
            $overtime = round($weeklyHours - $contractHours, 2);
            $warnings[] = [
                'code' => 'contract_hours_exceeded',
                'message' => __('messages.compliance.contract_hours_exceeded', [
                    'actual' => $weeklyHours,
                    'limit' => $contractHours,
                    'overtime' => $overtime,
                ]),
                'limit' => $contractHours,
                'actual' => $weeklyHours,
            ];
        }

        return [
            'week_start' => $weekStartLocal->toDateString(),
            'week_end' => $weekEndLocal->toDateString(),
            'weekly_minutes' => $weeklyMinutes,
            'weekly_hours' => $weeklyHours,
            'worked_days' => $workedDays,
            'max_weekly_hours' => $maxHours,
            'max_weekly_days' => $maxDays,
            'warnings' => $warnings,
        ];
    }
}
