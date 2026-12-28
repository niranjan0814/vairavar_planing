<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DashboardController extends Controller
{
    public function today(Request $request): JsonResponse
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
                'message' => 'No shop is assigned or available for this dashboard.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        $nowLocal = CarbonImmutable::now($tz);
        $todayStartUtc = $nowLocal->startOfDay()->utc();
        $todayEndUtc = $nowLocal->endOfDay()->utc();
        $weekStartUtc = $nowLocal->startOfWeek(CarbonImmutable::MONDAY)->startOfDay()->utc();
        $weekEndUtc = $nowLocal->endOfWeek(CarbonImmutable::SUNDAY)->endOfDay()->utc();

        // Active (clocked-in) entries right now for this shop
        $openEntries = TimeEntry::query()
            ->with([
                'user:id,name,email',
                'shift:id,label,position,start_at,end_at',
            ])
            ->where('shop_id', $shop->id)
            ->whereNull('clock_out_at')
            ->orderByDesc('clock_in_at')
            ->get();

        $openByUserId = $openEntries->keyBy('user_id');

        // Completed entries overlapping today (for marking shifts as 'done')
        $completedToday = TimeEntry::query()
            ->where('shop_id', $shop->id)
            ->whereNotNull('clock_out_at')
            ->where('clock_in_at', '<=', $todayEndUtc)
            ->where('clock_out_at', '>=', $todayStartUtc)
            ->get();

        $completedShiftIds = $completedToday->pluck('shift_id')->filter()->unique()->flip();
        $completedUserIds = $completedToday->pluck('user_id')->unique()->flip();

        // Published shifts overlapping today
        $todayShifts = Shift::query()
            ->with('user:id,name,email')
            ->where('shop_id', $shop->id)
            ->where('status', 'published')
            ->where('start_at', '<=', $todayEndUtc)
            ->where('end_at', '>=', $todayStartUtc)
            ->orderBy('start_at')
            ->get();

        $scheduledPayload = $todayShifts->map(function (Shift $shift) use ($openByUserId, $completedShiftIds, $completedUserIds): array {
            $isWorking = $openByUserId->has($shift->user_id);
            $isDone = ! $isWorking && (
                $completedShiftIds->has($shift->id) || $completedUserIds->has($shift->user_id)
            );

            $status = $isWorking ? 'working' : ($isDone ? 'done' : 'not_arrived');

            return [
                'shift_id' => $shift->id,
                'user' => $shift->user ? [
                    'id' => $shift->user->id,
                    'name' => $shift->user->name,
                    'email' => $shift->user->email,
                ] : null,
                'label' => $shift->label,
                'position' => $shift->position,
                'start_at' => $shift->start_at?->utc()->toISOString(),
                'end_at' => $shift->end_at?->utc()->toISOString(),
                'duration_minutes' => $shift->durationMinutes(),
                'attendance_status' => $status,
            ];
        })->values();

        $onDutyPayload = $openEntries->map(fn (TimeEntry $entry): array => [
            'id' => $entry->id,
            'user' => $entry->user ? [
                'id' => $entry->user->id,
                'name' => $entry->user->name,
                'email' => $entry->user->email,
            ] : null,
            'clock_in_at' => $entry->clock_in_at?->utc()->toISOString(),
            'shift_label' => $entry->shift?->label,
            'position' => $entry->shift?->position,
        ])->values();

        $pendingApprovalsCount = TimeEntry::query()
            ->where('shop_id', $shop->id)
            ->where('status', 'pending')
            ->count();

        $weekScheduledMinutes = Shift::query()
            ->where('shop_id', $shop->id)
            ->where('status', 'published')
            ->where('start_at', '<=', $weekEndUtc)
            ->where('end_at', '>=', $weekStartUtc)
            ->get()
            ->sum(fn (Shift $shift): int => $shift->durationMinutes());

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $tz,
            ],
            'date' => $nowLocal->toDateString(),
            'stats' => [
                'on_duty_count' => $onDutyPayload->count(),
                'scheduled_today_count' => $scheduledPayload->count(),
                'pending_approvals_count' => $pendingApprovalsCount,
                'week_scheduled_minutes' => (int) $weekScheduledMinutes,
            ],
            'on_duty' => $onDutyPayload,
            'scheduled_today' => $scheduledPayload,
        ]);
    }
}
