<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ShiftResource;
use App\Models\AuditLog;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\User;
use App\Services\DeletionGuardService;
use App\Services\ShiftComplianceService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

class ShiftController extends Controller
{
    public function __construct(
        private readonly ShiftComplianceService $compliance
    ) {}

    public function myShifts(Request $request): JsonResponse
    {
        $user = $request->user();
        $shop = $user->shop;

        if (! $shop) {
            return response()->json([
                'week' => null,
                'week_number' => null,
                'week_start' => null,
                'week_end' => null,
                'timezone' => 'Europe/Paris',
                'total_minutes' => 0,
                'today_minutes' => 0,
                'today_shifts' => [],
                'shifts' => [],
            ]);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        [$weekStartLocal, $weekEndLocal, $isoWeek] = $this->resolveWeekBounds($request->query('week'), $tz);

        $shifts = Shift::query()
            ->where('shop_id', $shop->id)
            ->where('user_id', $user->id)
            ->where('status', 'published')
            ->where('start_at', '<=', $weekEndLocal->utc())
            ->where('end_at', '>=', $weekStartLocal->utc())
            ->orderBy('start_at')
            ->get();

        $todayLocal = CarbonImmutable::now($tz)->toDateString();
        $todayStartUtc = CarbonImmutable::parse($todayLocal, $tz)->startOfDay()->utc();
        $todayEndUtc = CarbonImmutable::parse($todayLocal, $tz)->endOfDay()->utc();

        $todayShifts = Shift::query()
            ->where('shop_id', $shop->id)
            ->where('user_id', $user->id)
            ->where('status', 'published')
            ->where('start_at', '<=', $todayEndUtc)
            ->where('end_at', '>=', $todayStartUtc)
            ->orderBy('start_at')
            ->get();

        $totalMinutes = $shifts->sum(fn (Shift $s) => $s->durationMinutes());
        $todayMinutes = $todayShifts->sum(fn (Shift $s) => $s->durationMinutes());

        return response()->json([
            'week' => $isoWeek,
            'week_number' => $weekStartLocal->isoWeek,
            'week_start' => $weekStartLocal->toDateString(),
            'week_end' => $weekEndLocal->toDateString(),
            'timezone' => $tz,
            'total_minutes' => $totalMinutes,
            'today_minutes' => $todayMinutes,
            'today_shifts' => ShiftResource::collection($todayShifts),
            'shifts' => ShiftResource::collection($shifts),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $query = Shift::query()->with('user:id,name')->withCount('timeEntries')->orderBy('start_at');

        if ($actor->isSuperAdmin()) {
            if ($request->filled('shop_id')) {
                $shop = Shop::findOrFail($request->integer('shop_id'));
                $query->where('shop_id', $shop->id);
            } else {
                $shop = null;
            }
        } else {
            $shop = $actor->shop;
            $query->where('shop_id', $actor->shop_id);
        }

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('week')) {
            $tz = $shop?->timezone ?: 'Europe/Paris';
            [$weekStartLocal, $weekEndLocal] = $this->resolveWeekBounds($request->query('week'), $tz);
            $query->where('start_at', '<=', $weekEndLocal->utc())
                ->where('end_at', '>=', $weekStartLocal->utc());
        }

        return response()->json([
            'data' => ShiftResource::collection($query->get()),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'label' => ['nullable', 'string', 'max:100'],
            'position' => ['nullable', 'string', 'max:100'],
            'start_at' => ['required', 'date'],
            'end_at' => ['required', 'date', 'after:start_at'],
            'break_minutes' => ['sometimes', 'integer', 'min:0', 'max:480'],
            'status' => ['sometimes', 'string', Rule::in(['draft', 'published'])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $targetUser = User::findOrFail($validated['user_id']);
        $shopId = $actor->isSuperAdmin()
            ? ($validated['shop_id'] ?? $targetUser->shop_id)
            : $actor->shop_id;

        if (! $shopId || (int) $targetUser->shop_id !== (int) $shopId) {
            return response()->json([
                'message' => 'Forbidden. Target user does not belong to this shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $shop = Shop::findOrFail($shopId);
        if (! $shop->is_active) {
            return response()->json([
                'message' => 'Cannot create shifts for a suspended restaurant.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $targetUser->is_active) {
            return response()->json([
                'message' => 'Cannot assign shifts to an inactive user.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($targetUser->hasPermission('clockin.bypass')) {
            return response()->json([
                'message' => 'Users with clock-in bypass permission do not require shifts.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        $startAt = CarbonImmutable::parse($validated['start_at'])->utc();
        $endAt = CarbonImmutable::parse($validated['end_at'])->utc();
        $breakMinutes = (int) ($validated['break_minutes'] ?? 0);

        if ($startAt->setTimezone($tz)->toDateString() < CarbonImmutable::now($tz)->toDateString()) {
            return response()->json([
                'message' => 'Cannot create shifts in the past.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $grossMinutes = (int) round($startAt->diffInMinutes($endAt));
        if ($grossMinutes > 840) {
            return response()->json([
                'message' => 'Shift duration cannot exceed 14 hours.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($breakMinutes >= $grossMinutes) {
            return response()->json([
                'message' => 'Break duration must be shorter than the shift duration.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($this->hasOverlap($shop->id, $targetUser->id, $startAt, $endAt)) {
            return response()->json([
                'message' => 'This employee already has an overlapping shift.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shift = Shift::create([
            'shop_id' => $shop->id,
            'user_id' => $targetUser->id,
            'label' => $validated['label'] ?? null,
            'position' => $validated['position'] ?? null,
            'start_at' => $startAt,
            'end_at' => $endAt,
            'break_minutes' => $validated['break_minutes'] ?? 0,
            'status' => $validated['status'] ?? 'draft',
            'notes' => $validated['notes'] ?? null,
            'created_by' => $actor->id,
        ]);

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'shift',
            'entity_id' => $shift->id,
            'action' => 'created',
            'new_values' => [
                'user_id' => $shift->user_id,
                'label' => $shift->label,
                'position' => $shift->position,
                'start_at' => $startAt->toISOString(),
                'end_at' => $endAt->toISOString(),
                'status' => $shift->status,
            ],
            'ip_address' => $request->ip(),
        ]);

        $compliance = $this->compliance->checkWeek($shop, $targetUser->id, $startAt);
        $shift->load('user:id,name');

        return response()->json([
            'data' => new ShiftResource($shift),
            'compliance' => $compliance,
            'warnings' => $compliance['warnings'],
        ], Response::HTTP_CREATED);
    }

    public function update(Request $request, Shift $shift): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $shift->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot modify shifts from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validated = $request->validate([
            'label' => ['nullable', 'string', 'max:100'],
            'position' => ['nullable', 'string', 'max:100'],
            'start_at' => ['sometimes', 'date'],
            'end_at' => ['sometimes', 'date'],
            'break_minutes' => ['sometimes', 'integer', 'min:0', 'max:480'],
            'status' => ['sometimes', 'string', Rule::in(['draft', 'published'])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        if ($shift->timeEntries()->exists()) {
            return response()->json([
                'message' => 'Cannot edit a shift that already has clock-in records.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = Shop::findOrFail($shift->shop_id);
        $tz = $shop->timezone ?: 'Europe/Paris';
        $todayLocal = CarbonImmutable::now($tz)->toDateString();

        $existingDate = $shift->start_at->toImmutable()->setTimezone($tz)->toDateString();
        if ($existingDate < $todayLocal) {
            return response()->json([
                'message' => 'Cannot edit shifts from past dates.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $startAt = isset($validated['start_at'])
            ? CarbonImmutable::parse($validated['start_at'])->utc()
            : $shift->start_at->toImmutable();
        $endAt = isset($validated['end_at'])
            ? CarbonImmutable::parse($validated['end_at'])->utc()
            : $shift->end_at->toImmutable();
        $breakMinutes = array_key_exists('break_minutes', $validated)
            ? (int) $validated['break_minutes']
            : (int) $shift->break_minutes;

        if ($startAt->setTimezone($tz)->toDateString() < $todayLocal) {
            return response()->json([
                'message' => 'Cannot move a shift to a past date.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($endAt->lessThanOrEqualTo($startAt)) {
            return response()->json([
                'message' => 'Shift end time must be after start time.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $grossMinutes = (int) round($startAt->diffInMinutes($endAt));
        if ($grossMinutes > 840) {
            return response()->json([
                'message' => 'Shift duration cannot exceed 14 hours.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($breakMinutes >= $grossMinutes) {
            return response()->json([
                'message' => 'Break duration must be shorter than the shift duration.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($this->hasOverlap($shift->shop_id, $shift->user_id, $startAt, $endAt, $shift->id)) {
            return response()->json([
                'message' => 'This employee already has an overlapping shift.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $oldValues = $shift->only(['label', 'position', 'start_at', 'end_at', 'break_minutes', 'status', 'notes']);

        $shift->fill([
            ...$validated,
            'start_at' => $startAt,
            'end_at' => $endAt,
        ])->save();

        AuditLog::create([
            'shop_id' => $shift->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'shift',
            'entity_id' => $shift->id,
            'action' => 'updated',
            'old_values' => $oldValues,
            'new_values' => $shift->only(['label', 'position', 'start_at', 'end_at', 'break_minutes', 'status', 'notes']),
            'ip_address' => $request->ip(),
        ]);

        $shop = Shop::findOrFail($shift->shop_id);
        $compliance = $this->compliance->checkWeek($shop, $shift->user_id, $startAt);
        $shift->load('user:id,name');

        return response()->json([
            'data' => new ShiftResource($shift),
            'compliance' => $compliance,
            'warnings' => $compliance['warnings'],
        ]);
    }

    public function destroy(Request $request, Shift $shift, DeletionGuardService $guard): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $shift->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot delete shifts from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $blocked = $guard->check('this shift', [
            'time entry(ies)' => $shift->timeEntries()->count(),
        ]);

        if ($blocked) {
            return $blocked;
        }

        $oldValues = $shift->only(['user_id', 'label', 'position', 'start_at', 'end_at', 'status']);
        $shift->delete();

        AuditLog::create([
            'shop_id' => $shift->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'shift',
            'entity_id' => $shift->id,
            'action' => 'deleted',
            'old_values' => $oldValues,
            'ip_address' => $request->ip(),
        ]);

        return response()->json(['message' => 'Shift deleted successfully.']);
    }

    public function copyWeek(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'source_week' => ['required', 'string', 'regex:/^\d{4}-W\d{2}$/'],
            'target_week' => ['required', 'string', 'regex:/^\d{4}-W\d{2}$/'],
        ]);

        $shopId = $actor->isSuperAdmin() ? ($validated['shop_id'] ?? null) : $actor->shop_id;
        if (! $shopId) {
            return response()->json([
                'message' => 'A shop_id is required.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = Shop::findOrFail($shopId);
        if (! $shop->is_active) {
            return response()->json([
                'message' => 'Cannot copy shifts into a suspended restaurant.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        $todayLocal = CarbonImmutable::now($tz)->toDateString();

        [$srcStart, $srcEnd] = $this->resolveWeekBounds($validated['source_week'], $tz);
        [$tgtStart, $tgtEnd] = $this->resolveWeekBounds($validated['target_week'], $tz);

        if ($tgtEnd->toDateString() < $todayLocal) {
            return response()->json([
                'message' => 'Cannot copy shifts into a past week.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $dayOffset = (int) round($srcStart->diffInDays($tgtStart, false));

        $sourceShifts = Shift::query()
            ->with('user.role.permissions')
            ->where('shop_id', $shop->id)
            ->where('start_at', '<=', $srcEnd->utc())
            ->where('end_at', '>=', $srcStart->utc())
            ->get();

        $copied = 0;
        $skipped = 0;
        $skippedPast = 0;

        DB::transaction(function () use ($sourceShifts, $dayOffset, $tz, $todayLocal, $actor, &$copied, &$skipped, &$skippedPast): void {
            foreach ($sourceShifts as $shift) {
                $targetUser = $shift->user;
                if (! $targetUser || ! $targetUser->is_active || $targetUser->hasPermission('clockin.bypass')) {
                    $skipped++;
                    continue;
                }

                $newStartLocal = $shift->start_at->toImmutable()->setTimezone($tz)->addDays($dayOffset);
                if ($newStartLocal->toDateString() < $todayLocal) {
                    $skippedPast++;
                    continue;
                }

                $newStart = $newStartLocal->utc();
                $newEnd = $shift->end_at->toImmutable()->setTimezone($tz)->addDays($dayOffset)->utc();

                if ($this->hasOverlap($shift->shop_id, $shift->user_id, $newStart, $newEnd)) {
                    $skipped++;
                    continue;
                }

                Shift::create([
                    'shop_id' => $shift->shop_id,
                    'user_id' => $shift->user_id,
                    'label' => $shift->label,
                    'position' => $shift->position,
                    'start_at' => $newStart,
                    'end_at' => $newEnd,
                    'break_minutes' => $shift->break_minutes,
                    'status' => 'draft',
                    'notes' => $shift->notes,
                    'created_by' => $actor->id,
                ]);
                $copied++;
            }
        });

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'shift',
            'entity_id' => $shop->id,
            'action' => 'week_copied',
            'new_values' => [
                'source_week' => $validated['source_week'],
                'target_week' => $validated['target_week'],
                'copied' => $copied,
                'skipped' => $skipped,
                'skipped_past' => $skippedPast,
            ],
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'copied' => $copied,
            'skipped' => $skipped,
            'skipped_past' => $skippedPast,
        ]);
    }

    public function publishWeek(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'week' => ['required', 'string', 'regex:/^\d{4}-W\d{2}$/'],
        ]);

        $shopId = $actor->isSuperAdmin() ? ($validated['shop_id'] ?? null) : $actor->shop_id;
        if (! $shopId) {
            return response()->json([
                'message' => 'A shop_id is required.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = Shop::findOrFail($shopId);
        if (! $shop->is_active) {
            return response()->json([
                'message' => 'Cannot publish shifts for a suspended restaurant.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        [$weekStart, $weekEnd] = $this->resolveWeekBounds($validated['week'], $tz);

        $count = Shift::query()
            ->where('shop_id', $shop->id)
            ->where('status', 'draft')
            ->where('start_at', '<=', $weekEnd->utc())
            ->where('end_at', '>=', $weekStart->utc())
            ->update(['status' => 'published']);

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'shift',
            'entity_id' => $shop->id,
            'action' => 'week_published',
            'new_values' => [
                'week' => $validated['week'],
                'published_count' => $count,
            ],
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'published' => $count,
        ]);
    }

    private function hasOverlap(
        int $shopId,
        int $userId,
        CarbonImmutable $startAt,
        CarbonImmutable $endAt,
        ?int $ignoreId = null
    ): bool {
        return Shift::query()
            ->where('shop_id', $shopId)
            ->where('user_id', $userId)
            ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))
            ->where('start_at', '<', $endAt)
            ->where('end_at', '>', $startAt)
            ->exists();
    }

    /**
     * @return array{0: CarbonImmutable, 1: CarbonImmutable, 2: string}
     */
    private function resolveWeekBounds(?string $weekParam, string $tz): array
    {
        if (is_string($weekParam) && preg_match('/^(\d{4})-W(\d{2})$/', $weekParam, $matches)) {
            $year = (int) $matches[1];
            $week = (int) $matches[2];
            $start = CarbonImmutable::now($tz)->setISODate($year, $week, 1)->startOfDay();
        } else {
            $start = CarbonImmutable::now($tz)->startOfWeek(CarbonImmutable::MONDAY);
        }

        $end = $start->endOfWeek(CarbonImmutable::SUNDAY);
        $isoWeek = sprintf('%04d-W%02d', $start->isoWeekYear, $start->isoWeek);

        return [$start, $end, $isoWeek];
    }
}
