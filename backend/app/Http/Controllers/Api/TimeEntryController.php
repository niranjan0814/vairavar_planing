<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\TimeEntryResource;
use App\Models\AuditLog;
use App\Models\QrToken;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

class TimeEntryController extends Controller
{
    public function index(Request $request): JsonResponse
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
                'message' => 'No shop is assigned or available.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        $monthParam = $request->query('month');
        if (is_string($monthParam) && preg_match('/^\d{4}-\d{2}$/', $monthParam)) {
            $monthStart = CarbonImmutable::createFromFormat('Y-m-d', "{$monthParam}-01", $tz)->startOfMonth();
        } else {
            $monthStart = CarbonImmutable::now($tz)->startOfMonth();
        }
        $monthEnd = $monthStart->endOfMonth();

        $query = TimeEntry::query()
            ->with([
                'user:id,name,email',
                'shift:id,label,position,start_at,end_at',
            ])
            ->where('shop_id', $shop->id)
            ->where('clock_in_at', '>=', $monthStart->utc())
            ->where('clock_in_at', '<=', $monthEnd->utc())
            ->orderByDesc('clock_in_at');

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }

        if ($request->filled('status') && in_array($request->query('status'), ['pending', 'approved', 'rejected'], true)) {
            $query->where('status', $request->query('status'));
        }

        $entries = $query->get();

        $pendingCount = 0;
        $approvedCount = 0;
        $rejectedCount = 0;
        $totalMinutes = 0;
        $approvedMinutes = 0;
        $pendingMinutes = 0;

        foreach ($entries as $entry) {
            $mins = $entry->durationMinutes();
            if ($entry->clock_out_at) {
                $totalMinutes += $mins;
            }
            if ($entry->status === 'pending') {
                $pendingCount++;
                if ($entry->clock_out_at) {
                    $pendingMinutes += $mins;
                }
            } elseif ($entry->status === 'approved') {
                $approvedCount++;
                if ($entry->clock_out_at) {
                    $approvedMinutes += $mins;
                }
            } elseif ($entry->status === 'rejected') {
                $rejectedCount++;
            }
        }

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $tz,
            ],
            'month' => $monthStart->format('Y-m'),
            'timezone' => $tz,
            'stats' => [
                'total_count' => $entries->count(),
                'pending_count' => $pendingCount,
                'approved_count' => $approvedCount,
                'rejected_count' => $rejectedCount,
                'total_minutes' => $totalMinutes,
                'approved_minutes' => $approvedMinutes,
                'pending_minutes' => $pendingMinutes,
            ],
            'entries' => TimeEntryResource::collection($entries),
        ]);
    }

    public function update(Request $request, TimeEntry $timeEntry): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $timeEntry->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot edit time entries from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        if ($timeEntry->status === 'approved') {
            return response()->json([
                'message' => 'Approved time entries are locked and cannot be edited.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $validated = $request->validate([
            'clock_in_at' => ['sometimes', 'date'],
            'clock_out_at' => ['nullable', 'date'],
            'break_minutes' => ['sometimes', 'integer', 'min:0', 'max:480'],
            'notes' => ['required', 'string', 'min:3', 'max:1000'],
        ]);

        // Editable only by users with time_entries.edit; original -> new values are always audited
        $clockIn = isset($validated['clock_in_at'])
            ? CarbonImmutable::parse($validated['clock_in_at'])->utc()
            : $timeEntry->clock_in_at->toImmutable();

        $clockOut = array_key_exists('clock_out_at', $validated)
            ? ($validated['clock_out_at'] ? CarbonImmutable::parse($validated['clock_out_at'])->utc() : null)
            : $timeEntry->clock_out_at?->toImmutable();

        $breakMinutes = array_key_exists('break_minutes', $validated)
            ? (int) $validated['break_minutes']
            : (int) $timeEntry->break_minutes;

        if ($clockOut) {
            if ($clockOut->lessThanOrEqualTo($clockIn)) {
                return response()->json([
                    'message' => 'Clock-out time must be after clock-in time.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $grossMinutes = (int) round($clockIn->diffInMinutes($clockOut));
            if ($breakMinutes >= $grossMinutes) {
                return response()->json([
                    'message' => 'Break duration must be shorter than the worked duration.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        $oldValues = $timeEntry->only(['clock_in_at', 'clock_out_at', 'break_minutes', 'notes']);

        $timeEntry->fill([
            'clock_in_at' => $clockIn,
            'clock_out_at' => $clockOut,
            'break_minutes' => $breakMinutes,
            'notes' => trim($validated['notes']),
        ])->save();

        AuditLog::create([
            'shop_id' => $timeEntry->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'time_entry',
            'entity_id' => $timeEntry->id,
            'action' => 'updated',
            'old_values' => $oldValues,
            'new_values' => $timeEntry->only(['clock_in_at', 'clock_out_at', 'break_minutes', 'notes']),
            'ip_address' => $request->ip(),
        ]);

        $timeEntry->load(['user:id,name,email', 'shift:id,label,position,start_at,end_at']);

        return response()->json([
            'data' => new TimeEntryResource($timeEntry),
            'message' => 'Time entry updated.',
        ]);
    }

    public function media(Request $request, TimeEntry $timeEntry, string $type): Response
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $timeEntry->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden.',
            ], Response::HTTP_FORBIDDEN);
        }

        $path = match ($type) {
            'clock_in_photo' => $timeEntry->clock_in_photo_path,
            'clock_in_signature' => $timeEntry->clock_in_signature_path,
            'clock_out_photo' => $timeEntry->clock_out_photo_path,
            'signature' => $timeEntry->clock_out_signature_path,
            default => null,
        };

        if (! $path || ! Storage::disk('local')->exists($path)) {
            return response()->json([
                'message' => 'Proof media not found.',
            ], Response::HTTP_NOT_FOUND);
        }

        return Storage::disk('local')->response($path);
    }

    public function updateStatus(Request $request, TimeEntry $timeEntry): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $timeEntry->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot update time entries from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['approved', 'rejected'])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        if ($validated['status'] === 'approved' && ! $timeEntry->clock_out_at) {
            return response()->json([
                'message' => 'Cannot approve an entry before clock-out. Please set the clock-out time first.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $oldStatus = $timeEntry->status;

        $timeEntry->update([
            'status' => $validated['status'],
            'approved_by' => $actor->id,
            'approved_at' => now()->utc(),
            ...(array_key_exists('notes', $validated) ? ['notes' => $validated['notes']] : []),
        ]);

        AuditLog::create([
            'shop_id' => $timeEntry->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'time_entry',
            'entity_id' => $timeEntry->id,
            'action' => $validated['status'],
            'old_values' => ['status' => $oldStatus],
            'new_values' => ['status' => $validated['status']],
            'ip_address' => $request->ip(),
        ]);

        $timeEntry->load(['user:id,name,email', 'shift:id,label,position,start_at,end_at']);

        return response()->json([
            'data' => new TimeEntryResource($timeEntry),
            'message' => $validated['status'] === 'approved'
                ? 'Time entry approved.'
                : 'Time entry rejected.',
        ]);
    }

    public function bulkApprove(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'month' => ['required', 'string', 'regex:/^\d{4}-\d{2}$/'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        if ($actor->isSuperAdmin()) {
            $shop = isset($validated['shop_id'])
                ? Shop::findOrFail((int) $validated['shop_id'])
                : Shop::where('is_active', true)->orderBy('id')->first();
        } else {
            $shop = $actor->shop;
        }

        if (! $shop) {
            return response()->json([
                'message' => 'No shop is assigned or available.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        $monthStart = CarbonImmutable::createFromFormat('Y-m-d', "{$validated['month']}-01", $tz)->startOfMonth();
        $monthEnd = $monthStart->endOfMonth();

        $query = TimeEntry::query()
            ->where('shop_id', $shop->id)
            ->where('status', 'pending')
            ->whereNotNull('clock_out_at')
            ->where('clock_in_at', '>=', $monthStart->utc())
            ->where('clock_in_at', '<=', $monthEnd->utc());

        if (! empty($validated['user_id'])) {
            $query->where('user_id', (int) $validated['user_id']);
        }

        $nowUtc = now()->utc();
        $ids = $query->pluck('id')->all();

        if (count($ids) === 0) {
            return response()->json([
                'approved_count' => 0,
                'message' => 'No completed pending time entries to approve.',
            ]);
        }

        DB::transaction(function () use ($ids, $actor, $nowUtc, $shop, $validated, $request): void {
            TimeEntry::whereIn('id', $ids)->update([
                'status' => 'approved',
                'approved_by' => $actor->id,
                'approved_at' => $nowUtc,
            ]);

            AuditLog::create([
                'shop_id' => $shop->id,
                'user_id' => $actor->id,
                'entity_type' => 'time_entry',
                'entity_id' => $shop->id,
                'action' => 'bulk_approved',
                'new_values' => [
                    'month' => $validated['month'],
                    'count' => count($ids),
                    'entry_ids' => $ids,
                ],
                'ip_address' => $request->ip(),
            ]);
        });

        return response()->json([
            'approved_count' => count($ids),
            'message' => count($ids).' time entry(ies) approved.',
        ]);
    }

    public function myEntries(Request $request): JsonResponse
    {
        $user = $request->user();
        $shop = $user->shop;
        $tz = $shop?->timezone ?: 'Europe/Paris';

        $monthParam = $request->query('month');
        if (is_string($monthParam) && preg_match('/^\d{4}-\d{2}$/', $monthParam)) {
            $monthStart = CarbonImmutable::createFromFormat('Y-m-d', "{$monthParam}-01", $tz)->startOfMonth();
        } else {
            $monthStart = CarbonImmutable::now($tz)->startOfMonth();
        }
        $monthEnd = $monthStart->endOfMonth();

        $entries = TimeEntry::query()
            ->with('shift:id,label,position,start_at,end_at')
            ->where('user_id', $user->id)
            ->where('clock_in_at', '>=', $monthStart->utc())
            ->where('clock_in_at', '<=', $monthEnd->utc())
            ->orderByDesc('clock_in_at')
            ->get();

        $activeEntry = TimeEntry::query()
            ->with('shift:id,label,position,start_at,end_at')
            ->where('user_id', $user->id)
            ->whereNull('clock_out_at')
            ->latest('clock_in_at')
            ->first();

        $totalMinutes = 0;
        $validatedMinutes = 0;
        $pendingMinutes = 0;
        $servicesCount = 0;

        foreach ($entries as $entry) {
            if (! $entry->clock_out_at) {
                continue;
            }
            $mins = $entry->durationMinutes();
            $totalMinutes += $mins;
            $servicesCount++;
            if ($entry->status === 'approved') {
                $validatedMinutes += $mins;
            } elseif ($entry->status === 'pending') {
                $pendingMinutes += $mins;
            }
        }

        return response()->json([
            'month' => $monthStart->format('Y-m'),
            'timezone' => $tz,
            'total_minutes' => $totalMinutes,
            'validated_minutes' => $validatedMinutes,
            'pending_minutes' => $pendingMinutes,
            'services_count' => $servicesCount,
            'active_entry' => $activeEntry ? new TimeEntryResource($activeEntry) : null,
            'entries' => TimeEntryResource::collection($entries),
        ]);
    }

    public function clock(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string', 'min:6'],
        ]);

        $user = $request->user();
        if ($user->hasPermission('clockin.bypass')) {
            return response()->json([
                'message' => 'Users with clock-in bypass permission do not need to clock in.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = $user->shop;

        if (! $shop) {
            return response()->json([
                'message' => 'No shop is assigned to this account.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tokenHash = hash('sha256', trim($validated['token']));

        $qrToken = QrToken::query()
            ->where('shop_id', $shop->id)
            ->where('token_hash', $tokenHash)
            ->where('expires_at', '>', now())
            ->first();

        if (! $qrToken) {
            return response()->json([
                'message' => 'Invalid or expired QR code.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $now = now()->utc();

        $result = DB::transaction(function () use ($user, $shop, $now, $request): array {
            $openEntry = TimeEntry::query()
                ->where('user_id', $user->id)
                ->where('shop_id', $shop->id)
                ->whereNull('clock_out_at')
                ->latest('clock_in_at')
                ->first();

            if ($openEntry) {
                $openEntry->update(['clock_out_at' => $now]);

                AuditLog::create([
                    'shop_id' => $shop->id,
                    'user_id' => $user->id,
                    'entity_type' => 'time_entry',
                    'entity_id' => $openEntry->id,
                    'action' => 'clock_out',
                    'new_values' => ['clock_out_at' => $now->toISOString()],
                    'ip_address' => $request->ip(),
                ]);

                $openEntry->load('shift:id,label,position,start_at,end_at');

                return ['action' => 'clock_out', 'entry' => $openEntry];
            }

            if (! $shop->is_active) {
                return [
                    'error' => 'Cannot clock in while this restaurant is suspended.',
                ];
            }

            // Pick the nearest eligible published shift (window: shop grace period before start until shift end)
            $tz = $shop->timezone ?: 'Europe/Paris';
            $nowUtc = CarbonImmutable::instance($now)->utc();
            $earlyAllowanceMinutes = (int) ($shop->clock_in_grace_minutes ?? 30);

            $candidates = Shift::query()
                ->where('shop_id', $shop->id)
                ->where('user_id', $user->id)
                ->where('status', 'published')
                ->where('start_at', '<=', $nowUtc->addMinutes($earlyAllowanceMinutes))
                ->where('end_at', '>', $nowUtc)
                ->get();

            $matchingShift = $candidates
                ->sortBy(fn (Shift $shift): int => abs((int) $shift->start_at->diffInSeconds($nowUtc, false)))
                ->first();

            if (! $matchingShift) {
                $nextShiftToday = Shift::query()
                    ->where('shop_id', $shop->id)
                    ->where('user_id', $user->id)
                    ->where('status', 'published')
                    ->where('start_at', '>', $nowUtc->addMinutes($earlyAllowanceMinutes))
                    ->where('start_at', '<=', $nowUtc->setTimezone($tz)->endOfDay()->utc())
                    ->orderBy('start_at')
                    ->first();

                if ($nextShiftToday) {
                    $allowedFrom = $nextShiftToday->start_at
                        ->toImmutable()
                        ->setTimezone($tz)
                        ->subMinutes($earlyAllowanceMinutes)
                        ->format('H:i');

                    return [
                        'error' => "Too early to clock in. You can clock in from {$allowedFrom} ({$earlyAllowanceMinutes} min before your shift).",
                    ];
                }

                return [
                    'error' => 'No scheduled shift found right now. Clock-in is not available.',
                ];
            }

            $entry = TimeEntry::create([
                'shop_id' => $shop->id,
                'user_id' => $user->id,
                'shift_id' => $matchingShift->id,
                'clock_in_at' => $now,
                'status' => 'pending',
            ]);

            AuditLog::create([
                'shop_id' => $shop->id,
                'user_id' => $user->id,
                'entity_type' => 'time_entry',
                'entity_id' => $entry->id,
                'action' => 'clock_in',
                'new_values' => [
                    'clock_in_at' => $now->toISOString(),
                    'shift_id' => $matchingShift->id,
                ],
                'ip_address' => $request->ip(),
            ]);

            $entry->load('shift:id,label,position,start_at,end_at');

            return ['action' => 'clock_in', 'entry' => $entry];
        });

        if (isset($result['error'])) {
            return response()->json([
                'message' => $result['error'],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return response()->json([
            'action' => $result['action'],
            'data' => new TimeEntryResource($result['entry']),
        ]);
    }
}
