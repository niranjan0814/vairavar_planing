<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ShiftTemplate;
use App\Models\Shop;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ShiftTemplateController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $query = ShiftTemplate::query()->orderBy('name')->orderBy('start_time');

        if ($actor->isSuperAdmin()) {
            if ($request->filled('shop_id')) {
                $query->where('shop_id', $request->integer('shop_id'));
            }
        } else {
            $query->where('shop_id', $actor->shop_id);
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        $validated = $request->validate([
            'shop_id' => ['nullable', 'integer', 'exists:shops,id'],
            'name' => ['required', 'string', 'max:100'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i'],
            'break_minutes' => ['sometimes', 'integer', 'min:0', 'max:480'],
            'label' => ['nullable', 'string', 'max:100'],
            'position' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:1000'],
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
                'message' => 'Cannot create shift templates for a suspended restaurant.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $durationError = $this->validateDuration(
            $validated['start_time'],
            $validated['end_time'],
            (int) ($validated['break_minutes'] ?? 0)
        );
        if ($durationError) {
            return $durationError;
        }

        $template = ShiftTemplate::create([
            'shop_id' => $shop->id,
            'name' => trim($validated['name']),
            'start_time' => $validated['start_time'],
            'end_time' => $validated['end_time'],
            'break_minutes' => (int) ($validated['break_minutes'] ?? 0),
            'label' => $validated['label'] ?? null,
            'position' => $validated['position'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'created_by' => $actor->id,
        ]);

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $actor->id,
            'entity_type' => 'shift_template',
            'entity_id' => $template->id,
            'action' => 'created',
            'new_values' => $template->only(['name', 'start_time', 'end_time', 'break_minutes', 'label', 'position']),
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'data' => $template,
        ], Response::HTTP_CREATED);
    }

    public function update(Request $request, ShiftTemplate $shiftTemplate): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $shiftTemplate->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot modify shift templates from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'start_time' => ['sometimes', 'date_format:H:i'],
            'end_time' => ['sometimes', 'date_format:H:i'],
            'break_minutes' => ['sometimes', 'integer', 'min:0', 'max:480'],
            'label' => ['nullable', 'string', 'max:100'],
            'position' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $startTime = $validated['start_time'] ?? $shiftTemplate->start_time;
        $endTime = $validated['end_time'] ?? $shiftTemplate->end_time;
        $breakMinutes = array_key_exists('break_minutes', $validated)
            ? (int) $validated['break_minutes']
            : (int) $shiftTemplate->break_minutes;

        $durationError = $this->validateDuration($startTime, $endTime, $breakMinutes);
        if ($durationError) {
            return $durationError;
        }

        $oldValues = $shiftTemplate->only(['name', 'start_time', 'end_time', 'break_minutes', 'label', 'position', 'notes']);

        $shiftTemplate->fill([
            ...$validated,
            'name' => isset($validated['name']) ? trim($validated['name']) : $shiftTemplate->name,
            'break_minutes' => $breakMinutes,
        ])->save();

        AuditLog::create([
            'shop_id' => $shiftTemplate->shop_id,
            'user_id' => $actor->id,
            'entity_type' => 'shift_template',
            'entity_id' => $shiftTemplate->id,
            'action' => 'updated',
            'old_values' => $oldValues,
            'new_values' => $shiftTemplate->only(['name', 'start_time', 'end_time', 'break_minutes', 'label', 'position', 'notes']),
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'data' => $shiftTemplate,
        ]);
    }

    public function destroy(Request $request, ShiftTemplate $shiftTemplate): JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin() && (int) $shiftTemplate->shop_id !== (int) $actor->shop_id) {
            return response()->json([
                'message' => 'Forbidden. You cannot delete shift templates from another shop.',
            ], Response::HTTP_FORBIDDEN);
        }

        $oldValues = $shiftTemplate->only(['name', 'start_time', 'end_time', 'break_minutes', 'label', 'position']);
        $shopId = $shiftTemplate->shop_id;
        $id = $shiftTemplate->id;
        $shiftTemplate->delete();

        AuditLog::create([
            'shop_id' => $shopId,
            'user_id' => $actor->id,
            'entity_type' => 'shift_template',
            'entity_id' => $id,
            'action' => 'deleted',
            'old_values' => $oldValues,
            'ip_address' => $request->ip(),
        ]);

        return response()->json(['message' => 'Shift template deleted successfully.']);
    }

    private function validateDuration(string $startTime, string $endTime, int $breakMinutes): ?JsonResponse
    {
        [$sh, $sm] = array_map('intval', explode(':', $startTime));
        [$eh, $em] = array_map('intval', explode(':', $endTime));
        $startTotal = $sh * 60 + $sm;
        $endTotal = $eh * 60 + $em;

        $grossMinutes = $endTotal - $startTotal;
        if ($grossMinutes <= 0) {
            return response()->json([
                'message' => 'Template end time must be after start time.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($grossMinutes > 840) {
            return response()->json([
                'message' => 'Shift template duration cannot exceed 14 hours.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($breakMinutes >= $grossMinutes) {
            return response()->json([
                'message' => 'Break duration must be shorter than the shift duration.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return null;
    }
}
