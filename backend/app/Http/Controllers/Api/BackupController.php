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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class BackupController extends Controller
{
    /**
     * Full portable SQL data backup (Super Admin only).
     * Pure PHP generator — works identically on local PostgreSQL, Neon cloud, and Render Docker without pg_dump.
     * Sensitive auth columns (password, kiosk_pin_hash, remember_token) are stripped for safety.
     */
    public function databaseBackup(Request $request): StreamedResponse|JsonResponse
    {
        $actor = $request->user();

        if (! $actor->isSuperAdmin()) {
            return response()->json([
                'message' => __('messages.backup.super_admin_only'),
            ], Response::HTTP_FORBIDDEN);
        }

        $tables = [
            'shops',
            'roles',
            'permissions',
            'role_permission',
            'users',
            'shift_templates',
            'shifts',
            'time_entries',
            'daily_sales',
            'audit_logs',
        ];

        $redactedColumns = ['password', 'kiosk_pin_hash', 'remember_token'];

        AuditLog::create([
            'shop_id' => null,
            'user_id' => $actor->id,
            'entity_type' => 'backup',
            'entity_id' => 0,
            'action' => 'exported',
            'new_values' => ['format' => 'sql', 'tables' => $tables],
            'ip_address' => $request->ip(),
        ]);

        $exportedAt = CarbonImmutable::now('UTC')->toISOString();
        $filename = 'bw-burger-backup-'.CarbonImmutable::now('UTC')->format('Y-m-d-His').'.sql';
        $driver = DB::getDriverName();

        return response()->streamDownload(function () use ($tables, $redactedColumns, $exportedAt, $driver): void {
            $pdo = DB::getPdo();
            $quoteId = fn (string $id): string => '"'.str_replace('"', '""', $id).'"';

            echo "-- =====================================================\n";
            echo '-- '.config('app.name', 'Black & White Burger')." Database Backup (SQL)\n";
            echo "-- Exported at (UTC): {$exportedAt}\n";
            echo "-- Driver: {$driver}\n";
            echo "-- Note: Sensitive columns (password, kiosk_pin_hash, remember_token) are excluded.\n";
            echo "-- =====================================================\n\n";
            echo "BEGIN;\n\n";

            foreach ($tables as $table) {
                if (! Schema::hasTable($table)) {
                    continue;
                }

                $rows = DB::table($table)->get();
                echo "-- -----------------------------------------------------\n";
                echo "-- Table: {$table} (".$rows->count()." rows)\n";
                echo "-- -----------------------------------------------------\n";

                if ($rows->isEmpty()) {
                    echo "\n";

                    continue;
                }

                $first = (array) $rows->first();
                foreach ($redactedColumns as $col) {
                    unset($first[$col]);
                }
                $columns = array_keys($first);
                $columnSql = implode(', ', array_map($quoteId, $columns));
                $tableSql = $quoteId($table);

                foreach ($rows as $row) {
                    $arr = (array) $row;
                    $values = [];
                    foreach ($columns as $col) {
                        $val = $arr[$col] ?? null;
                        if ($val === null) {
                            $values[] = 'NULL';
                        } elseif (is_bool($val)) {
                            $values[] = $driver === 'pgsql' ? ($val ? 'TRUE' : 'FALSE') : ($val ? '1' : '0');
                        } elseif (is_int($val) || is_float($val)) {
                            $values[] = (string) $val;
                        } elseif (is_array($val) || is_object($val)) {
                            $values[] = $pdo->quote(json_encode($val, JSON_UNESCAPED_UNICODE));
                        } else {
                            $values[] = $pdo->quote((string) $val);
                        }
                    }

                    echo "INSERT INTO {$tableSql} ({$columnSql}) VALUES (".implode(', ', $values).");\n";
                }

                echo "\n";
            }

            echo "COMMIT;\n";
        }, $filename, [
            'Content-Type' => 'application/sql; charset=UTF-8',
        ]);
    }

    /**
     * UTF-8 BOM CSV exports for Planning, Time Entries, Labor Cost, and Audit Logs.
     */
    public function exportCsv(Request $request, string $type): StreamedResponse|JsonResponse
    {
        $actor = $request->user();
        $allowed = ['planning', 'time_entries', 'labor_cost', 'audit_logs'];
        if (! in_array($type, $allowed, true)) {
            return response()->json([
                'message' => __('messages.backup.unknown_export'),
            ], Response::HTTP_NOT_FOUND);
        }

        $shopId = $actor->isSuperAdmin()
            ? ($request->filled('shop_id') ? $request->integer('shop_id') : null)
            : (int) $actor->shop_id;

        $shop = $shopId ? Shop::find($shopId) : null;
        $tz = $shop?->timezone ?: 'Europe/Paris';

        AuditLog::create([
            'shop_id' => $shopId,
            'user_id' => $actor->id,
            'entity_type' => 'export',
            'entity_id' => $shopId ?? 0,
            'action' => 'exported',
            'new_values' => [
                'type' => $type,
                'week' => $request->query('week'),
                'month' => $request->query('month'),
            ],
            'ip_address' => $request->ip(),
        ]);

        $stamp = CarbonImmutable::now($tz)->format('Y-m-d');
        $filename = "bw-burger-{$type}-{$stamp}.csv";

        return response()->streamDownload(function () use ($type, $request, $shopId, $tz, $actor): void {
            $out = fopen('php://output', 'w');
            // UTF-8 BOM so Microsoft Excel reads French accents and € correctly
            fwrite($out, "\xEF\xBB\xBF");

            match ($type) {
                'planning' => $this->writePlanningCsv($out, $request, $shopId, $tz),
                'time_entries' => $this->writeTimeEntriesCsv($out, $request, $shopId, $tz),
                'labor_cost' => $this->writeLaborCostCsv($out, $request, $shopId, $tz),
                'audit_logs' => $this->writeAuditLogsCsv($out, $request, $shopId, $tz, $actor->isSuperAdmin()),
            };

            fclose($out);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    /**
     * Neutralize spreadsheet formula injection (=, +, -, @) while keeping clean CSV values.
     */
    private function safeCell(mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        $str = (string) $value;
        if ($str !== '' && in_array($str[0], ['=', '+', '-', '@', "\t", "\r"], true) && ! is_numeric($str)) {
            return "'".$str;
        }

        return $str;
    }

    /**
     * @param  resource  $out
     */
    private function writeRow($out, array $cells): void
    {
        fputcsv($out, array_map(fn ($v) => $this->safeCell($v), $cells));
    }

    /**
     * @param  resource  $out
     */
    private function writePlanningCsv($out, Request $request, ?int $shopId, string $tz): void
    {
        $this->writeRow($out, [
            __('messages.backup.csv.date'),
            __('messages.backup.csv.start'),
            __('messages.backup.csv.end'),
            __('messages.backup.csv.break_min'),
            __('messages.backup.csv.net_min'),
            __('messages.backup.csv.employee'),
            __('messages.backup.csv.label'),
            __('messages.backup.csv.position'),
            __('messages.backup.csv.status'),
            __('messages.backup.csv.notes'),
        ]);

        $query = Shift::query()->with('user:id,name')->orderBy('start_at');
        if ($shopId) {
            $query->where('shop_id', $shopId);
        }

        if ($request->filled('week') && preg_match('/^(\d{4})-W(\d{2})$/', (string) $request->query('week'), $m)) {
            $start = CarbonImmutable::now($tz)->setISODate((int) $m[1], (int) $m[2], 1)->startOfDay();
            $end = $start->endOfWeek(CarbonImmutable::SUNDAY);
            $query->where('start_at', '<=', $end->utc())->where('end_at', '>=', $start->utc());
        }

        foreach ($query->get() as $shift) {
            $startLocal = $shift->start_at->toImmutable()->setTimezone($tz);
            $endLocal = $shift->end_at->toImmutable()->setTimezone($tz);
            $this->writeRow($out, [
                $startLocal->toDateString(),
                $startLocal->format('H:i'),
                $endLocal->format('H:i'),
                $shift->break_minutes,
                $shift->durationMinutes(),
                $shift->user?->name ?? __('messages.common.open_shift'),
                $shift->label,
                $shift->position,
                $shift->status,
                $shift->notes,
            ]);
        }
    }

    /**
     * @param  resource  $out
     */
    private function writeTimeEntriesCsv($out, Request $request, ?int $shopId, string $tz): void
    {
        $columnMap = [
            'date' => __('messages.backup.csv.date'),
            'employee' => __('messages.backup.csv.employee'),
            'email' => __('messages.backup.csv.email'),
            'shift' => __('messages.backup.csv.shift'),
            'planned_time' => __('messages.backup.csv.planned_time'),
            'clock_in' => __('messages.backup.csv.clock_in'),
            'clock_out' => __('messages.backup.csv.clock_out'),
            'break_minutes' => __('messages.backup.csv.break_min'),
            'net_minutes' => __('messages.backup.csv.net_min'),
            'net_hours' => __('messages.backup.csv.net_hours'),
            'method' => __('messages.backup.csv.method'),
            'status' => __('messages.backup.csv.status'),
            'auto_closed' => __('messages.backup.csv.auto_closed'),
            'notes' => __('messages.backup.csv.notes'),
        ];

        $defaultColumns = [
            'date',
            'employee',
            'email',
            'clock_in',
            'clock_out',
            'break_minutes',
            'net_minutes',
            'method',
            'status',
            'auto_closed',
            'notes',
        ];

        $requestedRaw = $request->query('columns');
        $selectedColumns = $defaultColumns;
        if (is_string($requestedRaw) && trim($requestedRaw) !== '') {
            $parsed = array_values(array_filter(
                array_unique(array_map('trim', explode(',', $requestedRaw))),
                fn (string $key) => array_key_exists($key, $columnMap)
            ));
            if (count($parsed) > 0) {
                $selectedColumns = $parsed;
            }
        }

        $this->writeRow($out, array_map(fn (string $col) => $columnMap[$col], $selectedColumns));

        $query = TimeEntry::query()
            ->with(['user:id,name,email', 'shift:id,label,position,start_at,end_at'])
            ->orderBy('clock_in_at');

        if ($shopId) {
            $query->where('shop_id', $shopId);
        }

        if ($request->filled('month') && preg_match('/^\d{4}-\d{2}$/', (string) $request->query('month'))) {
            $start = CarbonImmutable::createFromFormat('Y-m-d', $request->query('month').'-01', $tz)->startOfDay();
            $end = $start->endOfMonth();
            $query->where('clock_in_at', '>=', $start->utc())->where('clock_in_at', '<=', $end->utc());
        }

        $statusFilter = $request->query('status');
        if (is_string($statusFilter) && in_array($statusFilter, ['pending', 'approved', 'rejected'], true)) {
            $query->where('status', $statusFilter);
        }

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }

        foreach ($query->get() as $entry) {
            $inLocal = $entry->clock_in_at->toImmutable()->setTimezone($tz);
            $outLocal = $entry->clock_out_at?->toImmutable()->setTimezone($tz);
            $netMins = $entry->durationMinutes();
            $shiftLabel = $entry->shift
                ? trim(implode(' • ', array_filter([$entry->shift->label, $entry->shift->position])))
                : '';
            $plannedTime = $entry->shift
                ? $entry->shift->start_at->toImmutable()->setTimezone($tz)->format('H:i')
                    .' - '
                    .$entry->shift->end_at->toImmutable()->setTimezone($tz)->format('H:i')
                : '';

            $valuesByKey = [
                'date' => $inLocal->toDateString(),
                'employee' => $entry->user?->name,
                'email' => $entry->user?->email,
                'shift' => $shiftLabel,
                'planned_time' => $plannedTime,
                'clock_in' => $inLocal->format('H:i'),
                'clock_out' => $outLocal ? $outLocal->format('H:i') : '',
                'break_minutes' => $entry->break_minutes,
                'net_minutes' => $netMins,
                'net_hours' => number_format($netMins / 60, 2, '.', ''),
                'method' => $entry->clock_method,
                'status' => $entry->status,
                'auto_closed' => $entry->auto_closed ? __('messages.common.yes') : __('messages.common.no'),
                'notes' => $entry->notes,
            ];

            $this->writeRow($out, array_map(fn (string $col) => $valuesByKey[$col], $selectedColumns));
        }
    }

    /**
     * @param  resource  $out
     */
    private function writeLaborCostCsv($out, Request $request, ?int $shopId, string $tz): void
    {
        $this->writeRow($out, [
            __('messages.backup.csv.date'),
            __('messages.backup.csv.sales_eur'),
            __('messages.backup.csv.actual_cost_eur'),
            __('messages.backup.csv.ratio_pct'),
            __('messages.backup.csv.worked_min'),
            __('messages.backup.csv.planned_min'),
            __('messages.backup.csv.notes'),
        ]);

        $monthParam = $request->query('month');
        $start = is_string($monthParam) && preg_match('/^\d{4}-\d{2}$/', $monthParam)
            ? CarbonImmutable::createFromFormat('Y-m-d', "{$monthParam}-01", $tz)->startOfDay()
            : CarbonImmutable::now($tz)->startOfMonth();
        $end = $start->endOfMonth();
        $statusFilter = $request->query('status', 'all_completed');

        $salesByDate = DailySale::query()
            ->when($shopId, fn ($q) => $q->where('shop_id', $shopId))
            ->whereBetween('sale_date', [$start->toDateString(), $end->toDateString()])
            ->get()
            ->groupBy(fn (DailySale $s) => $s->sale_date->toDateString());

        $entriesQuery = TimeEntry::query()
            ->with('user:id,hourly_rate')
            ->when($shopId, fn ($q) => $q->where('shop_id', $shopId))
            ->whereNotNull('clock_out_at')
            ->where('status', '!=', 'rejected')
            ->where('clock_in_at', '>=', $start->utc())
            ->where('clock_in_at', '<=', $end->utc());

        if ($statusFilter === 'approved') {
            $entriesQuery->where('status', 'approved');
        }

        $workedByDate = [];
        $costByDate = [];
        foreach ($entriesQuery->get() as $entry) {
            $key = $entry->clock_in_at->toImmutable()->setTimezone($tz)->toDateString();
            $mins = $entry->durationMinutes();
            $workedByDate[$key] = ($workedByDate[$key] ?? 0) + $mins;
            if ($entry->user?->hourly_rate !== null) {
                $costByDate[$key] = ($costByDate[$key] ?? 0.0) + ($mins / 60) * (float) $entry->user->hourly_rate;
            }
        }

        $plannedByDate = [];
        $shifts = Shift::query()
            ->when($shopId, fn ($q) => $q->where('shop_id', $shopId))
            ->whereNotNull('user_id')
            ->where('status', 'published')
            ->where('start_at', '>=', $start->utc())
            ->where('start_at', '<=', $end->utc())
            ->get();

        foreach ($shifts as $shift) {
            $key = $shift->start_at->toImmutable()->setTimezone($tz)->toDateString();
            $plannedByDate[$key] = ($plannedByDate[$key] ?? 0) + $shift->durationMinutes();
        }

        $cursor = $start;
        while ($cursor->lessThanOrEqualTo($end)) {
            $key = $cursor->toDateString();
            $daySales = $salesByDate->get($key);
            $rev = $daySales ? (float) $daySales->sum('revenue') : 0.0;
            $notes = $daySales ? $daySales->pluck('notes')->filter()->implode(' | ') : '';
            $cost = round($costByDate[$key] ?? 0.0, 2);
            $ratio = $rev > 0 ? round(($cost / $rev) * 100, 1) : '';

            $this->writeRow($out, [
                $key,
                number_format($rev, 2, '.', ''),
                number_format($cost, 2, '.', ''),
                $ratio,
                $workedByDate[$key] ?? 0,
                $plannedByDate[$key] ?? 0,
                $notes,
            ]);

            $cursor = $cursor->addDay();
        }
    }

    /**
     * @param  resource  $out
     */
    private function writeAuditLogsCsv($out, Request $request, ?int $shopId, string $tz, bool $isSuperAdmin): void
    {
        $this->writeRow($out, [
            __('messages.backup.csv.timestamp'),
            __('messages.backup.csv.actor'),
            __('messages.backup.csv.email'),
            __('messages.backup.csv.action'),
            __('messages.backup.csv.entity'),
            __('messages.backup.csv.entity_id'),
            __('messages.backup.csv.ip'),
            __('messages.backup.csv.old_values'),
            __('messages.backup.csv.new_values'),
        ]);

        $query = AuditLog::query()->with('user:id,name,email')->orderByDesc('created_at')->limit(5000);
        if ($shopId) {
            $query->where('shop_id', $shopId);
        } elseif (! $isSuperAdmin) {
            $query->whereRaw('1 = 0');
        }

        if ($request->filled('entity_type')) {
            $query->where('entity_type', $request->string('entity_type')->toString());
        }
        if ($request->filled('action')) {
            $query->where('action', $request->string('action')->toString());
        }

        foreach ($query->get() as $log) {
            $this->writeRow($out, [
                $log->created_at?->toImmutable()->setTimezone($tz)->toDateTimeString(),
                $log->user?->name ?? __('messages.common.system'),
                $log->user?->email ?? '',
                $log->action,
                $log->entity_type,
                $log->entity_id,
                $log->ip_address,
                $log->old_values ? json_encode($log->old_values, JSON_UNESCAPED_UNICODE) : '',
                $log->new_values ? json_encode($log->new_values, JSON_UNESCAPED_UNICODE) : '',
            ]);
        }
    }
}
