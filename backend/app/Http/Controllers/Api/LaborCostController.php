<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\DailySale;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class LaborCostController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $shopId = $actor->isSuperAdmin()
            ? $request->integer('shop_id')
            : (int) $actor->shop_id;

        if (! $shopId) {
            return response()->json([
                'message' => __('messages.common.shop_required'),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = Shop::findOrFail($shopId);
        $tz = $shop->timezone ?: 'Europe/Paris';

        $monthParam = $request->query('month');
        if (is_string($monthParam) && preg_match('/^\d{4}-\d{2}$/', $monthParam)) {
            $monthStartLocal = CarbonImmutable::createFromFormat('Y-m-d', "{$monthParam}-01", $tz)->startOfDay();
        } else {
            $monthStartLocal = CarbonImmutable::now($tz)->startOfMonth();
        }

        $monthEndLocal = $monthStartLocal->endOfMonth();
        $monthStr = $monthStartLocal->format('Y-m');
        $statusFilter = $request->query('status', 'all_completed');

        $salesByDate = DailySale::query()
            ->where('shop_id', $shop->id)
            ->whereBetween('sale_date', [$monthStartLocal->toDateString(), $monthEndLocal->toDateString()])
            ->get()
            ->keyBy(fn (DailySale $sale) => $sale->sale_date->toDateString());

        $entryQuery = TimeEntry::query()
            ->with('user:id,name,hourly_rate')
            ->where('shop_id', $shop->id)
            ->whereNotNull('clock_out_at')
            ->where('status', '!=', 'rejected')
            ->where('clock_in_at', '>=', $monthStartLocal->utc())
            ->where('clock_in_at', '<=', $monthEndLocal->utc());

        if ($statusFilter === 'approved') {
            $entryQuery->where('status', 'approved');
        }

        $entries = $entryQuery->get();

        $shifts = Shift::query()
            ->with('user:id,name,hourly_rate')
            ->where('shop_id', $shop->id)
            ->whereNotNull('user_id')
            ->where('status', 'published')
            ->where('start_at', '>=', $monthStartLocal->utc())
            ->where('start_at', '<=', $monthEndLocal->utc())
            ->get();

        /** @var array<string, array{worked_minutes: int, actual_cost: float, scheduled_minutes: int, scheduled_cost: float, missing_rate_user_ids: array<int, int>}> $dayStats */
        $dayStats = [];
        /** @var array<int, string> $missingRateUsers */
        $missingRateUsers = [];

        foreach ($entries as $entry) {
            $dateKey = $entry->clock_in_at->toImmutable()->setTimezone($tz)->toDateString();
            $dayStats[$dateKey] ??= [
                'worked_minutes' => 0,
                'actual_cost' => 0.0,
                'scheduled_minutes' => 0,
                'scheduled_cost' => 0.0,
                'missing_rate_user_ids' => [],
            ];

            $mins = $entry->durationMinutes();
            $dayStats[$dateKey]['worked_minutes'] += $mins;

            $rate = $entry->user?->hourly_rate !== null ? (float) $entry->user->hourly_rate : null;
            if ($rate !== null) {
                $dayStats[$dateKey]['actual_cost'] += ($mins / 60) * $rate;
            } elseif ($entry->user) {
                $dayStats[$dateKey]['missing_rate_user_ids'][$entry->user->id] = $entry->user->id;
                $missingRateUsers[$entry->user->id] = $entry->user->name;
            }
        }

        foreach ($shifts as $shift) {
            $dateKey = $shift->start_at->toImmutable()->setTimezone($tz)->toDateString();
            $dayStats[$dateKey] ??= [
                'worked_minutes' => 0,
                'actual_cost' => 0.0,
                'scheduled_minutes' => 0,
                'scheduled_cost' => 0.0,
                'missing_rate_user_ids' => [],
            ];

            $mins = $shift->durationMinutes();
            $dayStats[$dateKey]['scheduled_minutes'] += $mins;

            $rate = $shift->user?->hourly_rate !== null ? (float) $shift->user->hourly_rate : null;
            if ($rate !== null) {
                $dayStats[$dateKey]['scheduled_cost'] += ($mins / 60) * $rate;
            }
        }

        $days = [];
        $totalRevenue = 0.0;
        $totalActualCost = 0.0;
        $totalScheduledCost = 0.0;
        $totalWorkedMinutes = 0;
        $totalScheduledMinutes = 0;

        $cursor = $monthStartLocal;
        while ($cursor->lessThanOrEqualTo($monthEndLocal)) {
            $dateKey = $cursor->toDateString();
            $sale = $salesByDate->get($dateKey);
            $stat = $dayStats[$dateKey] ?? null;

            $revenue = $sale ? (float) $sale->revenue : 0.0;
            $workedMins = $stat['worked_minutes'] ?? 0;
            $actualCost = round($stat['actual_cost'] ?? 0.0, 2);
            $scheduledMins = $stat['scheduled_minutes'] ?? 0;
            $scheduledCost = round($stat['scheduled_cost'] ?? 0.0, 2);
            $ratio = $revenue > 0 ? round(($actualCost / $revenue) * 100, 1) : null;

            $totalRevenue += $revenue;
            $totalActualCost += $actualCost;
            $totalScheduledCost += $scheduledCost;
            $totalWorkedMinutes += $workedMins;
            $totalScheduledMinutes += $scheduledMins;

            $days[] = [
                'date' => $dateKey,
                'revenue' => round($revenue, 2),
                'has_sale' => $sale !== null,
                'notes' => $sale?->notes,
                'worked_minutes' => $workedMins,
                'actual_cost' => $actualCost,
                'scheduled_minutes' => $scheduledMins,
                'scheduled_cost' => $scheduledCost,
                'ratio_percent' => $ratio,
                'missing_rate_count' => $stat ? count($stat['missing_rate_user_ids']) : 0,
            ];

            $cursor = $cursor->addDay();
        }

        $totalRevenue = round($totalRevenue, 2);
        $totalActualCost = round($totalActualCost, 2);
        $totalScheduledCost = round($totalScheduledCost, 2);
        $overallRatio = $totalRevenue > 0 ? round(($totalActualCost / $totalRevenue) * 100, 1) : null;

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $tz,
            ],
            'month' => $monthStr,
            'status' => $statusFilter,
            'summary' => [
                'total_revenue' => $totalRevenue,
                'total_actual_cost' => $totalActualCost,
                'total_scheduled_cost' => $totalScheduledCost,
                'overall_ratio_percent' => $overallRatio,
                'total_worked_minutes' => $totalWorkedMinutes,
                'total_scheduled_minutes' => $totalScheduledMinutes,
                'missing_rate_users' => array_values($missingRateUsers),
            ],
            'days' => $days,
        ]);
    }

    public function upsertSale(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'sale_date' => ['required', 'date_format:Y-m-d'],
            'revenue' => ['required', 'numeric', 'min:0', 'max:9999999'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $shopId = $actor->isSuperAdmin()
            ? ($validated['shop_id'] ?? null)
            : (int) $actor->shop_id;

        if (! $shopId) {
            return response()->json([
                'message' => __('messages.common.shop_required'),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = Shop::findOrFail($shopId);
        $existing = DailySale::query()
            ->where('shop_id', $shop->id)
            ->whereDate('sale_date', $validated['sale_date'])
            ->first();

        $oldValues = $existing ? [
            'sale_date' => $existing->sale_date->toDateString(),
            'revenue' => (float) $existing->revenue,
            'notes' => $existing->notes,
        ] : null;

        $sale = DailySale::updateOrCreate(
            [
                'shop_id' => $shop->id,
                'sale_date' => $validated['sale_date'],
            ],
            [
                'revenue' => round((float) $validated['revenue'], 2),
                'notes' => $validated['notes'] ?? null,
                'recorded_by' => $actor->id,
            ]
        );

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'daily_sale',
            'entity_id' => $sale->id,
            'action' => $existing ? 'updated' : 'created',
            'old_values' => $oldValues,
            'new_values' => [
                'sale_date' => $sale->sale_date->toDateString(),
                'revenue' => (float) $sale->revenue,
                'notes' => $sale->notes,
            ],
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'data' => [
                'id' => $sale->id,
                'shop_id' => $sale->shop_id,
                'sale_date' => $sale->sale_date->toDateString(),
                'revenue' => (float) $sale->revenue,
                'notes' => $sale->notes,
            ],
        ]);
    }
}
