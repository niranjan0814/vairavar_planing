<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $perPage = min(100, max(10, $request->integer('per_page', 30)));

        $query = AuditLog::query()
            ->with(['user:id,name,email', 'shop:id,name,timezone'])
            ->orderByDesc('created_at')
            ->orderByDesc('id');

        if ($actor->isSuperAdmin()) {
            if ($request->filled('shop_id')) {
                $query->where('shop_id', $request->integer('shop_id'));
            }
        } else {
            $query->where('shop_id', $actor->shop_id);
        }

        if ($request->filled('entity_type')) {
            $query->where('entity_type', $request->string('entity_type')->toString());
        }

        if ($request->filled('action')) {
            $query->where('action', $request->string('action')->toString());
        }

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }

        if ($request->filled('date_from')) {
            $from = CarbonImmutable::parse($request->string('date_from')->toString(), 'UTC')->startOfDay();
            $query->where('created_at', '>=', $from);
        }

        if ($request->filled('date_to')) {
            $to = CarbonImmutable::parse($request->string('date_to')->toString(), 'UTC')->endOfDay();
            $query->where('created_at', '<=', $to);
        }

        $paginated = $query->paginate($perPage);

        $facetBase = AuditLog::query();
        if (! $actor->isSuperAdmin()) {
            $facetBase->where('shop_id', $actor->shop_id);
        }

        $entityTypes = (clone $facetBase)
            ->select('entity_type')
            ->distinct()
            ->orderBy('entity_type')
            ->pluck('entity_type')
            ->values();

        $actions = (clone $facetBase)
            ->select('action')
            ->distinct()
            ->orderBy('action')
            ->pluck('action')
            ->values();

        $data = collect($paginated->items())->map(fn (AuditLog $log) => [
            'id' => $log->id,
            'shop_id' => $log->shop_id,
            'shop' => $log->shop ? [
                'id' => $log->shop->id,
                'name' => $log->shop->name,
                'timezone' => $log->shop->timezone,
            ] : null,
            'user_id' => $log->user_id,
            'user' => $log->user ? [
                'id' => $log->user->id,
                'name' => $log->user->name,
                'email' => $log->user->email,
            ] : null,
            'entity_type' => $log->entity_type,
            'entity_id' => $log->entity_id,
            'action' => $log->action,
            'old_values' => $log->old_values,
            'new_values' => $log->new_values,
            'ip_address' => $log->ip_address,
            'created_at' => $log->created_at?->utc()->toISOString(),
        ]);

        return response()->json([
            'data' => $data,
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
            'facets' => [
                'entity_types' => $entityTypes,
                'actions' => $actions,
            ],
        ]);
    }
}
