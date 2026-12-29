<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\TimeEntryResource;
use App\Models\AuditLog;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class KioskController extends Controller
{
    public function roster(Request $request): JsonResponse
    {
        $actor = $request->user();
        $shop = $this->resolveShop($actor, $request->integer('shop_id'));

        if (! $shop) {
            return response()->json([
                'message' => 'No active shop is available for the counter kiosk.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $tz = $shop->timezone ?: 'Europe/Paris';
        $graceMinutes = (int) ($shop->clock_in_grace_minutes ?? 30);
        $nowLocal = CarbonImmutable::now($tz);
        $nowUtc = $nowLocal->utc();
        $todayStartUtc = $nowLocal->startOfDay()->utc();
        $todayEndUtc = $nowLocal->endOfDay()->utc();

        $todayShifts = Shift::query()
            ->with('user.role.permissions')
            ->where('shop_id', $shop->id)
            ->whereNotNull('user_id')
            ->where('status', 'published')
            ->where('start_at', '<=', $todayEndUtc)
            ->where('end_at', '>=', $todayStartUtc)
            ->orderBy('start_at')
            ->get();

        $openEntries = TimeEntry::query()
            ->with(['user.role.permissions', 'shift:id,label,position,start_at,end_at'])
            ->where('shop_id', $shop->id)
            ->whereNull('clock_out_at')
            ->orderByDesc('clock_in_at')
            ->get()
            ->keyBy('user_id');

        $completedTodayShiftIds = TimeEntry::query()
            ->where('shop_id', $shop->id)
            ->whereNotNull('clock_out_at')
            ->where('clock_in_at', '<=', $todayEndUtc)
            ->where('clock_out_at', '>=', $todayStartUtc)
            ->pluck('shift_id')
            ->filter()
            ->unique()
            ->flip();

        $roster = [];
        $seenUsers = [];

        foreach ($todayShifts as $shift) {
            $u = $shift->user;
            if (! $u || ! $u->is_active || $u->hasPermission('clockin.bypass')) {
                continue;
            }

            $open = $openEntries->get($u->id);
            $isActiveForThisShift = $open && (! $open->shift_id || (int) $open->shift_id === (int) $shift->id);
            $opensAtUtc = $shift->start_at->toImmutable()->subMinutes($graceMinutes)->utc();
            $endUtc = $shift->end_at->toImmutable()->utc();
            $canClockIn = ! $isActiveForThisShift
                && $nowUtc->greaterThanOrEqualTo($opensAtUtc)
                && $nowUtc->lessThan($endUtc);
            $seenUsers[$u->id] = true;

            $roster[] = [
                'row_key' => "shift-{$shift->id}",
                'user' => [
                    'id' => $u->id,
                    'name' => $u->name,
                    'email' => $u->email,
                    'has_kiosk_pin' => ! empty($u->kiosk_pin_hash),
                ],
                'shift' => [
                    'id' => $shift->id,
                    'label' => $shift->label,
                    'position' => $shift->position,
                    'start_at' => $shift->start_at?->utc()->toISOString(),
                    'end_at' => $shift->end_at?->utc()->toISOString(),
                ],
                'active_entry' => $isActiveForThisShift ? [
                    'id' => $open->id,
                    'clock_in_at' => $open->clock_in_at?->utc()->toISOString(),
                    'break_started_at' => $open->break_started_at?->utc()->toISOString(),
                    'is_on_break' => $open->break_started_at !== null,
                    'break_minutes' => (int) $open->break_minutes,
                ] : null,
                'completed' => ! $isActiveForThisShift && $completedTodayShiftIds->has($shift->id),
                'can_clock_in' => $canClockIn,
                'opens_at' => $opensAtUtc->toISOString(),
            ];
        }

        // Also include any staff currently clocked in whose shift was from yesterday (overnight)
        foreach ($openEntries as $userId => $open) {
            if (isset($seenUsers[$userId])) {
                continue;
            }
            $u = $open->user;
            if (! $u || ! $u->is_active || $u->hasPermission('clockin.bypass')) {
                continue;
            }
            $roster[] = [
                'row_key' => "entry-{$open->id}",
                'user' => [
                    'id' => $u->id,
                    'name' => $u->name,
                    'email' => $u->email,
                    'has_kiosk_pin' => ! empty($u->kiosk_pin_hash),
                ],
                'shift' => $open->shift ? [
                    'id' => $open->shift->id,
                    'label' => $open->shift->label,
                    'position' => $open->shift->position,
                    'start_at' => $open->shift->start_at?->utc()->toISOString(),
                    'end_at' => $open->shift->end_at?->utc()->toISOString(),
                ] : null,
                'active_entry' => [
                    'id' => $open->id,
                    'clock_in_at' => $open->clock_in_at?->utc()->toISOString(),
                    'break_started_at' => $open->break_started_at?->utc()->toISOString(),
                    'is_on_break' => $open->break_started_at !== null,
                    'break_minutes' => (int) $open->break_minutes,
                ],
                'completed' => false,
            ];
        }

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $tz,
                'clock_in_grace_minutes' => $graceMinutes,
            ],
            'date' => $nowLocal->toDateString(),
            'roster' => $roster,
        ]);
    }

    public function clock(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'pin' => ['nullable', 'digits:4'],
            'photo_base64' => ['nullable', 'string', 'max:900000'],
            'signature_base64' => ['nullable', 'string', 'max:500000'],
        ]);

        $actor = $request->user();
        $shop = $this->resolveShop($actor, isset($validated['shop_id']) ? (int) $validated['shop_id'] : 0);

        if (! $shop) {
            return response()->json([
                'message' => 'No active shop is available for the counter kiosk.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $targetUser = User::with('role.permissions')->findOrFail($validated['user_id']);
        if ((int) $targetUser->shop_id !== (int) $shop->id) {
            return response()->json([
                'message' => 'Forbidden. Target employee does not belong to this shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        if (! $targetUser->is_active) {
            return response()->json([
                'message' => 'Cannot clock in/out an inactive user.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($targetUser->hasPermission('clockin.bypass')) {
            return response()->json([
                'message' => 'Users with clock-in bypass permission do not need to clock in.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! empty($targetUser->kiosk_pin_hash)) {
            if (empty($validated['pin']) || ! Hash::check($validated['pin'], $targetUser->kiosk_pin_hash)) {
                return response()->json([
                    'message' => 'Invalid 4-digit PIN.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        $now = now()->utc();
        $nowUtc = CarbonImmutable::instance($now)->utc();
        $tz = $shop->timezone ?: 'Europe/Paris';

        $photoPath = ! empty($validated['photo_base64'])
            ? $this->storeDataUrl($validated['photo_base64'], $shop->id, 'photo')
            : null;
        $signaturePath = ! empty($validated['signature_base64'])
            ? $this->storeDataUrl($validated['signature_base64'], $shop->id, 'sig')
            : null;

        $result = DB::transaction(function () use (
            $actor,
            $targetUser,
            $shop,
            $now,
            $nowUtc,
            $tz,
            $photoPath,
            $signaturePath,
            $request
        ): array {
            $openEntry = TimeEntry::query()
                ->with('shift:id,label,position,start_at,end_at')
                ->where('user_id', $targetUser->id)
                ->where('shop_id', $shop->id)
                ->whereNull('clock_out_at')
                ->latest('clock_in_at')
                ->first();

            // Auto-close forgotten previous entry (>16h old OR linked shift ended >4h ago)
            if ($openEntry) {
                $isStale = $openEntry->clock_in_at->diffInHours($nowUtc) >= 16
                    || ($openEntry->shift && $openEntry->shift->end_at->addHours(4)->lessThan($nowUtc));

                if ($isStale) {
                    $capTime = $openEntry->shift && $openEntry->shift->end_at->greaterThan($openEntry->clock_in_at)
                        ? $openEntry->shift->end_at
                        : $openEntry->clock_in_at->addHours(8);

                    $openEntry->update([
                        'clock_out_at' => $capTime,
                        'auto_closed' => true,
                        'notes' => trim(($openEntry->notes ? $openEntry->notes.' | ' : '').'Auto-closed: missed clock-out'),
                    ]);

                    AuditLog::create([
                        'shop_id' => $shop->id,
                        'user_id' => $actor->id,
                        'entity_type' => 'time_entry',
                        'entity_id' => $openEntry->id,
                        'action' => 'auto_closed',
                        'new_values' => ['clock_out_at' => $capTime->toISOString(), 'auto_closed' => true],
                        'ip_address' => $request->ip(),
                    ]);

                    $openEntry = null;
                }
            }

            if ($openEntry) {
                $totalBreakMinutes = (int) $openEntry->break_minutes;
                if ($openEntry->break_started_at) {
                    $elapsedBreak = max(1, (int) round($openEntry->break_started_at->diffInMinutes($nowUtc)));
                    $totalBreakMinutes += $elapsedBreak;
                }

                $openEntry->update([
                    'clock_out_at' => $now,
                    'break_minutes' => $totalBreakMinutes,
                    'break_started_at' => null,
                    'clock_out_photo_path' => $photoPath ?? $openEntry->clock_out_photo_path,
                    'clock_out_signature_path' => $signaturePath ?? $openEntry->clock_out_signature_path,
                ]);

                AuditLog::create([
                    'shop_id' => $shop->id,
                    'user_id' => $actor->id,
                    'entity_type' => 'time_entry',
                    'entity_id' => $openEntry->id,
                    'action' => 'kiosk_clock_out',
                    'new_values' => [
                        'target_user_id' => $targetUser->id,
                        'clock_out_at' => $now->toISOString(),
                        'has_photo' => (bool) $photoPath,
                        'has_signature' => (bool) $signaturePath,
                    ],
                    'ip_address' => $request->ip(),
                ]);

                $openEntry->load(['user:id,name,email', 'shift:id,label,position,start_at,end_at']);

                return ['action' => 'clock_out', 'entry' => $openEntry];
            }

            if (! $shop->is_active) {
                return ['error' => 'Cannot clock in while this restaurant is suspended.'];
            }

            // Pick nearest published shift (window: shop grace period before start until shift end)
            $earlyAllowanceMinutes = (int) ($shop->clock_in_grace_minutes ?? 30);
            $candidates = Shift::query()
                ->where('shop_id', $shop->id)
                ->where('user_id', $targetUser->id)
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
                    ->where('user_id', $targetUser->id)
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
                        'error' => "Too early to clock in. Allowed from {$allowedFrom} ({$earlyAllowanceMinutes} min before shift).",
                    ];
                }

                return ['error' => 'No scheduled shift found right now.'];
            }

            $entry = TimeEntry::create([
                'shop_id' => $shop->id,
                'user_id' => $targetUser->id,
                'shift_id' => $matchingShift->id,
                'clock_in_at' => $now,
                'status' => 'pending',
                'clock_in_photo_path' => $photoPath,
                'clock_in_signature_path' => $signaturePath,
                'clock_method' => 'kiosk',
            ]);

            AuditLog::create([
                'shop_id' => $shop->id,
                'user_id' => $actor->id,
                'entity_type' => 'time_entry',
                'entity_id' => $entry->id,
                'action' => 'kiosk_clock_in',
                'new_values' => [
                    'target_user_id' => $targetUser->id,
                    'clock_in_at' => $now->toISOString(),
                    'shift_id' => $matchingShift->id,
                    'has_photo' => (bool) $photoPath,
                    'has_signature' => (bool) $signaturePath,
                ],
                'ip_address' => $request->ip(),
            ]);

            $entry->load(['user:id,name,email', 'shift:id,label,position,start_at,end_at']);

            return ['action' => 'clock_in', 'entry' => $entry];
        });

        if (isset($result['error'])) {
            if ($photoPath) {
                Storage::disk('local')->delete($photoPath);
            }
            if ($signaturePath) {
                Storage::disk('local')->delete($signaturePath);
            }

            return response()->json([
                'message' => $result['error'],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return response()->json([
            'action' => $result['action'],
            'data' => new TimeEntryResource($result['entry']),
        ]);
    }

    public function toggleBreak(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'pin' => ['nullable', 'digits:4'],
        ]);

        $actor = $request->user();
        $shop = $this->resolveShop($actor, isset($validated['shop_id']) ? (int) $validated['shop_id'] : 0);

        if (! $shop) {
            return response()->json([
                'message' => 'No active shop is available for the counter kiosk.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $targetUser = User::with('role.permissions')->findOrFail($validated['user_id']);
        if ((int) $targetUser->shop_id !== (int) $shop->id) {
            return response()->json([
                'message' => 'Forbidden. Target employee does not belong to this shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        if (! empty($targetUser->kiosk_pin_hash)) {
            if (empty($validated['pin']) || ! Hash::check($validated['pin'], $targetUser->kiosk_pin_hash)) {
                return response()->json([
                    'message' => 'Invalid 4-digit PIN.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        $openEntry = TimeEntry::query()
            ->where('user_id', $targetUser->id)
            ->where('shop_id', $shop->id)
            ->whereNull('clock_out_at')
            ->latest('clock_in_at')
            ->first();

        if (! $openEntry) {
            return response()->json([
                'message' => 'No active clock-in found for this employee.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $nowUtc = now()->utc();

        if ($openEntry->break_started_at === null) {
            $openEntry->update(['break_started_at' => $nowUtc]);
            $action = 'break_start';
        } else {
            $elapsed = max(1, (int) round($openEntry->break_started_at->diffInMinutes($nowUtc)));
            $openEntry->update([
                'break_minutes' => (int) $openEntry->break_minutes + $elapsed,
                'break_started_at' => null,
            ]);
            $action = 'break_end';
        }

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'time_entry',
            'entity_id' => $openEntry->id,
            'action' => $action,
            'new_values' => [
                'target_user_id' => $targetUser->id,
                'break_minutes' => $openEntry->break_minutes,
                'break_started_at' => $openEntry->break_started_at?->toISOString(),
            ],
            'ip_address' => $request->ip(),
        ]);

        $openEntry->load(['user:id,name,email', 'shift:id,label,position,start_at,end_at']);

        return response()->json([
            'action' => $action,
            'data' => new TimeEntryResource($openEntry),
        ]);
    }

    private function resolveShop(User $actor, int $requestedShopId): ?Shop
    {
        if ($actor->isSuperAdmin()) {
            return $requestedShopId
                ? Shop::findOrFail($requestedShopId)
                : Shop::where('is_active', true)->orderBy('id')->first();
        }

        return $actor->shop;
    }

    private function storeDataUrl(string $dataUrl, int $shopId, string $prefix): ?string
    {
        if (! preg_match('/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i', $dataUrl, $matches)) {
            return null;
        }

        $ext = strtolower($matches[1]) === 'jpeg' ? 'jpg' : strtolower($matches[1]);
        $binary = base64_decode($matches[2], true);

        if ($binary === false || strlen($binary) === 0 || strlen($binary) > 700_000) {
            return null;
        }

        $path = "clock-proofs/shop-{$shopId}/{$prefix}-".now()->format('Ymd-His').'-'.Str::random(10).".{$ext}";
        Storage::disk('local')->put($path, $binary);

        return $path;
    }
}
