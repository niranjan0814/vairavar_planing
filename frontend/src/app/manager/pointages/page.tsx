'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  Pencil,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  AlertBanner,
  Avatar,
  Badge,
  Button,
  Card,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { ConfirmModal, FormField } from '@/components/molecules';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  backupApi,
  shopsApi,
  timeEntriesApi,
  usersApi,
  type AuthUser,
  type ShopRecord,
  type TimeEntriesListResponse,
  type TimeEntryRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import {
  calcShiftDurationMinutes,
  extractApiErrors,
  isValidInteger,
  isValidTimeHHMM,
  type FieldErrors,
} from '@/lib/validation';

function formatHours(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

function getLocalDateKey(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function getLocalTimeHHMM(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return '09:00';
  }
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function localDateTimeToUtcIso(dateStr: string, timeStr: string, tz: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(guess).map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour === '24' ? '0' : parts.hour),
    Number(parts.minute),
    0
  );
  return new Date(guess.getTime() - (asUtc - guess.getTime())).toISOString();
}

const EXPORT_COLUMNS_STORAGE_KEY = 'bw_time_entries_export_cols';

const EXPORT_COLUMN_DEFS: Array<{ key: string; label: string }> = [
  { key: 'date', label: 'Date' },
  { key: 'employee', label: 'Employee' },
  { key: 'email', label: 'Email' },
  { key: 'shift', label: 'Shift (Label / Position)' },
  { key: 'planned_time', label: 'Planned Time' },
  { key: 'clock_in', label: 'Clock In' },
  { key: 'clock_out', label: 'Clock Out' },
  { key: 'break_minutes', label: 'Break (min)' },
  { key: 'net_minutes', label: 'Net (min)' },
  { key: 'net_hours', label: 'Net (h)' },
  { key: 'method', label: 'Method' },
  { key: 'status', label: 'Status' },
  { key: 'auto_closed', label: 'Auto Closed' },
  { key: 'notes', label: 'Notes' },
];

const DEFAULT_EXPORT_COLUMNS = [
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

export default function TimeEntriesPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [employees, setEmployees] = React.useState<AuthUser[]>([]);
  const [month, setMonth] = React.useState('');
  const [employeeFilter, setEmployeeFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [data, setData] = React.useState<TimeEntriesListResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<number | null>(null);

  // Edit modal (date & clock-in are permanently read-only)
  const [editingEntry, setEditingEntry] = React.useState<TimeEntryRecord | null>(null);
  const [editDate, setEditDate] = React.useState('');
  const [editInTime, setEditInTime] = React.useState('');
  const [editOutTime, setEditOutTime] = React.useState('');
  const [editBreak, setEditBreak] = React.useState('0');
  const [editNotes, setEditNotes] = React.useState('');
  const [editErrors, setEditErrors] = React.useState<FieldErrors>({});
  const [savingEdit, setSavingEdit] = React.useState(false);

  function clearEditError(field: string) {
    setEditErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  // Proof viewer modal
  const [proofEntry, setProofEntry] = React.useState<TimeEntryRecord | null>(null);

  // Reject confirm modal
  const [pendingReject, setPendingReject] = React.useState<TimeEntryRecord | null>(null);
  const [rejecting, setRejecting] = React.useState(false);

  // Bulk approve confirm modal
  const [confirmBulkOpen, setConfirmBulkOpen] = React.useState(false);
  const [bulkApproving, setBulkApproving] = React.useState(false);

  // Export CSV modal
  const [exportOpen, setExportOpen] = React.useState(false);
  const [exportStatus, setExportStatus] = React.useState('');
  const [exportColumns, setExportColumns] = React.useState<string[]>(DEFAULT_EXPORT_COLUMNS);
  const [exporting, setExporting] = React.useState(false);

  const canExport = hasPermission(user, 'reports.export');

  function openExportModal() {
    setExportStatus(statusFilter);
    try {
      const saved = window.localStorage.getItem(EXPORT_COLUMNS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setExportColumns(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    setExportOpen(true);
  }

  function toggleExportColumn(key: string) {
    setExportColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  async function handleDownloadExport() {
    if (exportColumns.length === 0) {
      toast.error(t.timeEntries.exportMinColumnError);
      return;
    }
    setExporting(true);
    try {
      try {
        window.localStorage.setItem(
          EXPORT_COLUMNS_STORAGE_KEY,
          JSON.stringify(exportColumns)
        );
      } catch {
        // ignore storage errors
      }
      await backupApi.exportCsv('time_entries', {
        shop_id: selectedShopId ? Number(selectedShopId) : undefined,
        user_id: employeeFilter ? Number(employeeFilter) : undefined,
        month: month || undefined,
        status: exportStatus || undefined,
        columns: EXPORT_COLUMN_DEFS.map((c) => c.key).filter((k) =>
          exportColumns.includes(k)
        ),
      });
      toast.success(t.settings.downloadSuccess);
      setExportOpen(false);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setExporting(false);
    }
  }

  const loadEntries = React.useCallback(
    async (
      currentUser: AuthUser,
      monthStr: string,
      opts?: { shopId?: number; userId?: string; status?: string; showSpinner?: boolean }
    ) => {
      if (opts?.showSpinner) setRefreshing(true);
      try {
        const res = await timeEntriesApi.list({
          shop_id: opts?.shopId,
          month: monthStr,
          user_id: opts?.userId ? Number(opts.userId) : undefined,
          status:
            opts?.status === 'pending' ||
            opts?.status === 'approved' ||
            opts?.status === 'rejected'
              ? opts.status
              : undefined,
        });
        setData(res);
        setError(null);

        if (hasPermission(currentUser, 'users.view')) {
          const uRes = await usersApi.list(
            opts?.shopId ? { shop_id: opts.shopId } : undefined
          );
          setEmployees(
            uRes.data.filter(
              (u) => u.role.name !== 'super_admin' && !hasPermission(u, 'clockin.bypass')
            )
          );
        }
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        if (opts?.showSpinner) toast.error(msg);
      } finally {
        if (opts?.showSpinner) setRefreshing(false);
      }
    },
    [t.auth.serverError, toast]
  );

  React.useEffect(() => {
    let active = true;
    const now = new Date();
    const initialMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'time_entries.view')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        setMonth(initialMonth);

        if (meRes.user.role.name === 'super_admin') {
          const shopRes = await shopsApi.list({ status: 'active' });
          if (!active) return;
          setShops(shopRes.data);
          if (shopRes.data.length > 0) {
            const firstId = shopRes.data[0].id;
            setSelectedShopId(String(firstId));
            await loadEntries(meRes.user, initialMonth, { shopId: firstId });
          }
        } else {
          const sId = meRes.user.shop?.id;
          if (sId) setSelectedShopId(String(sId));
          await loadEntries(meRes.user, initialMonth, { shopId: sId });
        }

        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
    // Initial mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isSuperAdmin = user?.role.name === 'super_admin';
  const tz = data?.timezone || user?.shop?.timezone || 'Europe/Paris';

  async function refreshWith(next: {
    shopId?: string;
    monthStr?: string;
    emp?: string;
    status?: string;
    spinner?: boolean;
  }) {
    if (!user) return;
    const sId = next.shopId !== undefined ? next.shopId : selectedShopId;
    const mStr = next.monthStr !== undefined ? next.monthStr : month;
    const eId = next.emp !== undefined ? next.emp : employeeFilter;
    const st = next.status !== undefined ? next.status : statusFilter;
    await loadEntries(user, mStr, {
      shopId: sId ? Number(sId) : undefined,
      userId: eId,
      status: st,
      showSpinner: next.spinner,
    });
  }

  function openEdit(entry: TimeEntryRecord) {
    setEditingEntry(entry);
    setEditDate(getLocalDateKey(entry.clock_in_at, tz));
    setEditInTime(getLocalTimeHHMM(entry.clock_in_at, tz));
    setEditOutTime(entry.clock_out_at ? getLocalTimeHHMM(entry.clock_out_at, tz) : '');
    setEditBreak(String(entry.break_minutes));
    setEditNotes(entry.notes ?? '');
    setEditErrors({});
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingEntry || !editDate) return;

    const errs: FieldErrors = {};
    if (!editInTime || !isValidTimeHHMM(editInTime)) {
      errs.clock_in_at = t.validation.invalidTime;
    }
    if (editOutTime) {
      if (!isValidTimeHHMM(editOutTime)) {
        errs.clock_out_at = t.validation.invalidTime;
      } else if (editOutTime === editInTime) {
        errs.clock_out_at = t.validation.endSameAsStart;
      }
    }
    if (!isValidInteger(editBreak || '0', 0, 480)) {
      errs.break_minutes = t.validation.invalidIntegerRange
        .replace('{min}', '0')
        .replace('{max}', '480');
    } else if (editOutTime && isValidTimeHHMM(editInTime) && isValidTimeHHMM(editOutTime)) {
      const dur = calcShiftDurationMinutes(editInTime, editOutTime);
      if (Number(editBreak || '0') >= dur) {
        errs.break_minutes = t.validation.breakExceedsDuration;
      }
    }
    if (editNotes.trim().length < 3) {
      errs.notes = t.validation.minNotesLength;
    } else if (editNotes.trim().length > 500) {
      errs.notes = t.validation.maxLength.replace('{max}', '500');
    }

    if (Object.keys(errs).length > 0) {
      setEditErrors(errs);
      return;
    }
    setEditErrors({});

    const clockInIso = localDateTimeToUtcIso(editDate, editInTime, tz);
    let clockOutIso: string | null = null;
    if (editOutTime) {
      let outDate = editDate;
      if (editOutTime <= editInTime) {
        const nextDay = new Date(`${editDate}T00:00:00Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        outDate = nextDay.toISOString().slice(0, 10);
      }
      clockOutIso = localDateTimeToUtcIso(outDate, editOutTime, tz);
    }

    setSavingEdit(true);
    try {
      await timeEntriesApi.update(editingEntry.id, {
        clock_in_at: clockInIso,
        clock_out_at: clockOutIso,
        break_minutes: Math.max(0, Number(editBreak) || 0),
        notes: editNotes.trim(),
      });
      setEditingEntry(null);
      toast.success(t.timeEntries.updatedSuccess);
      await refreshWith({});
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setEditErrors(apiErrs);
      }
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleApprove(entry: TimeEntryRecord) {
    setBusyId(entry.id);
    try {
      await timeEntriesApi.updateStatus(entry.id, { status: 'approved' });
      toast.success(t.timeEntries.approvedSuccess);
      await refreshWith({});
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setBusyId(null);
    }
  }

  async function confirmReject() {
    if (!pendingReject) return;
    setRejecting(true);
    try {
      await timeEntriesApi.updateStatus(pendingReject.id, { status: 'rejected' });
      setPendingReject(null);
      toast.success(t.timeEntries.rejectedSuccess);
      await refreshWith({});
    } catch (err) {
      setPendingReject(null);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setRejecting(false);
    }
  }

  async function confirmBulkApprove() {
    if (!month) return;
    setBulkApproving(true);
    try {
      const res = await timeEntriesApi.bulkApprove({
        shop_id: isSuperAdmin && selectedShopId ? Number(selectedShopId) : undefined,
        month,
        user_id: employeeFilter ? Number(employeeFilter) : undefined,
      });
      setConfirmBulkOpen(false);
      toast.success(res.message);
      await refreshWith({});
    } catch (err) {
      setConfirmBulkOpen(false);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setBulkApproving(false);
    }
  }

  const monthLabel = (() => {
    if (!month) return '—';
    const [y, m] = month.split('-').map(Number);
    return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, 1)));
  })();

  const stats = data?.stats ?? {
    total_count: 0,
    pending_count: 0,
    approved_count: 0,
    rejected_count: 0,
    total_minutes: 0,
    approved_minutes: 0,
    pending_minutes: 0,
  };

  const entries = data?.entries ?? [];
  const approvableCount = entries.filter(
    (e) => e.status === 'pending' && Boolean(e.clock_out_at)
  ).length;
  const canEdit = hasPermission(user, 'time_entries.edit');
  const canApprove = hasPermission(user, 'time_entries.approve');

  const shopOptions = React.useMemo(
    () =>
      shops.map((s) => ({
        value: String(s.id),
        label: s.name,
        description: s.address ?? undefined,
      })),
    [shops]
  );

  const employeeOptions = React.useMemo(
    () => [
      { value: '', label: t.timeEntries.allEmployees },
      ...employees.map((e) => ({ value: String(e.id), label: e.name })),
    ],
    [employees, t.timeEntries.allEmployees]
  );

  const statusOptions = React.useMemo(
    () => [
      { value: '', label: t.timeEntries.allStatuses },
      { value: 'pending', label: t.timeEntries.statusPending },
      { value: 'approved', label: t.timeEntries.statusApproved },
      { value: 'rejected', label: t.timeEntries.statusRejected },
    ],
    [
      t.timeEntries.allStatuses,
      t.timeEntries.statusApproved,
      t.timeEntries.statusPending,
      t.timeEntries.statusRejected,
    ]
  );

  return (
    <AppShell user={user}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <Typography variant="headline-lg" as="h1">
            {t.timeEntries.title}
          </Typography>
          <Typography variant="body-md">{t.timeEntries.subtitle}</Typography>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm self-start sm:self-auto">
          {canExport ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              pill={false}
              disabled={loading}
              onClick={openExportModal}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.timeEntries.exportButton}</span>
            </Button>
          ) : null}

          {canApprove ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              pill={false}
              disabled={loading || approvableCount === 0}
              onClick={() => setConfirmBulkOpen(true)}
            >
              <CheckCheck className="w-4 h-4" aria-hidden="true" />
              <span>
                {t.timeEntries.bulkApproveButton}
                {approvableCount > 0 ? ` (${approvableCount})` : ''}
              </span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="md"
            pill={false}
            disabled={refreshing || loading}
            onClick={() => refreshWith({ spinner: true })}
          >
            <RefreshCw
              className={refreshing ? 'w-4 h-4 animate-spin' : 'w-4 h-4'}
              aria-hidden="true"
            />
            <span>{t.timeEntries.refreshButton}</span>
          </Button>
        </div>
      </div>

      {/* Month Switcher & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm items-end">
        <div className="flex items-center justify-between h-[46px] px-2 rounded-md bg-surface border border-outline-variant">
          <button
            type="button"
            disabled={!month}
            onClick={() => {
              const prev = shiftMonth(month, -1);
              setMonth(prev);
              void refreshWith({ monthStr: prev });
            }}
            aria-label={t.laborCost.prevMonth}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-label-md capitalize text-on-surface">
            {monthLabel}
          </span>
          <button
            type="button"
            disabled={!month}
            onClick={() => {
              const next = shiftMonth(month, 1);
              setMonth(next);
              void refreshWith({ monthStr: next });
            }}
            aria-label={t.laborCost.nextMonth}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <SelectDropdown
          id="filter-entry-employee"
          placeholder={t.timeEntries.allEmployees}
          options={employeeOptions}
          value={employeeFilter}
          onChange={(val) => {
            setEmployeeFilter(val);
            void refreshWith({ emp: val });
          }}
        />

        <SelectDropdown
          id="filter-entry-status"
          placeholder={t.timeEntries.allStatuses}
          options={statusOptions}
          value={statusFilter}
          onChange={(val) => {
            setStatusFilter(val);
            void refreshWith({ status: val });
          }}
        />

        {isSuperAdmin && shopOptions.length > 0 ? (
          <SelectDropdown
            id="filter-entry-shop"
            placeholder={t.timeEntries.selectShopLabel}
            options={shopOptions}
            value={selectedShopId}
            onChange={(val) => {
              setSelectedShopId(val);
              setEmployeeFilter('');
              void refreshWith({ shopId: val, emp: '' });
            }}
          />
        ) : null}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="rounded-[14px] bg-secondary text-on-secondary p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-secondary/75">
            {t.timeEntries.statTotal}
          </span>
          <span className="text-headline-md tabular-nums">{stats.total_count}</span>
        </div>
        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.timeEntries.statPending}
          </span>
          <span className="text-headline-md tabular-nums text-primary">
            {stats.pending_count}
          </span>
        </div>
        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.timeEntries.statApproved}
          </span>
          <span className="text-headline-md tabular-nums text-success">
            {stats.approved_count}
          </span>
        </div>
        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.timeEntries.statValidatedHours}
          </span>
          <span className="text-headline-md tabular-nums">
            {formatHours(stats.approved_minutes)}
          </span>
        </div>
      </div>

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* Mobile Cards (< md) */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.auth.loadingSession}</Typography>
          </Card>
        ) : entries.length === 0 ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.timeEntries.emptyList}</Typography>
          </Card>
        ) : (
          entries.map((entry) => {
            const isOpen = !entry.clock_out_at;
            const badgeProps = isOpen
              ? { label: t.timeEntries.statusInProgress, variant: 'warning' as const, cls: '' }
              : entry.status === 'approved'
                ? {
                    label: t.timeEntries.statusApproved,
                    variant: 'success' as const,
                    cls: 'bg-success-container text-on-success-container',
                  }
                : entry.status === 'rejected'
                  ? {
                      label: t.timeEntries.statusRejected,
                      variant: 'error' as const,
                      cls: 'bg-error-container text-on-error-container',
                    }
                  : { label: t.timeEntries.statusPending, variant: 'warning' as const, cls: '' };

            return (
              <div
                key={entry.id}
                className="rounded-[12px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <Avatar
                      name={entry.user?.name ?? `#${entry.user_id}`}
                      size="sm"
                      tone="primary"
                    />
                    <div className="flex flex-col min-w-0">
                      <Typography variant="label-md" as="span" className="truncate">
                        {entry.user?.name ?? `#${entry.user_id}`}
                      </Typography>
                      <Typography variant="body-sm" as="span" className="tabular-nums">
                        {getLocalDateKey(entry.clock_in_at, tz)}
                      </Typography>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                    <Badge variant={badgeProps.variant} className={badgeProps.cls}>
                      {badgeProps.label}
                    </Badge>
                    {entry.auto_closed ? (
                      <Badge variant="warning">{t.timeEntries.autoClosedBadge}</Badge>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-[12px] bg-surface-container/60 px-3 py-2 text-body-sm tabular-nums">
                  <div className="flex flex-col">
                    <span className="text-on-surface-variant text-[11px]">
                      {t.timeEntries.colClock}
                    </span>
                    <span className="font-medium text-on-surface">
                      {getLocalTimeHHMM(entry.clock_in_at, tz)}–
                      {entry.clock_out_at
                        ? getLocalTimeHHMM(entry.clock_out_at, tz)
                        : '…'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-on-surface-variant text-[11px]">
                      {t.timeEntries.colBreak}
                    </span>
                    <span className="font-medium text-on-surface">
                      {entry.break_minutes}m
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-on-surface-variant text-[11px]">
                      {t.timeEntries.colNet}
                    </span>
                    <span className="font-medium text-on-surface">
                      {isOpen ? '—' : formatHours(entry.duration_minutes)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-outline-variant">
                  {entry.has_clock_in_photo ||
                  entry.has_clock_in_signature ||
                  entry.has_clock_out_photo ||
                  entry.has_signature ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      pill={false}
                      onClick={() => setProofEntry(entry)}
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.timeEntries.viewProofButton}</span>
                    </Button>
                  ) : null}

                  {canApprove && entry.status !== 'approved' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      pill={false}
                      disabled={busyId === entry.id || isOpen}
                      onClick={() => handleApprove(entry)}
                    >
                      <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                      <span>{t.timeEntries.approveButton}</span>
                    </Button>
                  ) : null}

                  {canApprove && entry.status !== 'rejected' ? (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      pill={false}
                      disabled={busyId === entry.id}
                      onClick={() => setPendingReject(entry)}
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.timeEntries.rejectButton}</span>
                    </Button>
                  ) : null}

                  {canEdit && entry.status !== 'approved' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      pill={false}
                      aria-label={t.timeEntries.editModalTitle}
                      onClick={() => openEdit(entry)}
                      className="px-2"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  ) : entry.status === 'approved' ? (
                    <span
                      title={t.timeEntries.lockedApprovedHint}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant text-on-surface-variant"
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Table (>= md) */}
      <div className="hidden md:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="px-gutter-lg py-gutter-md font-medium">
                {t.timeEntries.colEmployee}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.timeEntries.colDate}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.timeEntries.colClock}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.timeEntries.colBreak}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.timeEntries.colNet}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.timeEntries.colStatus}
              </th>
              <th className="px-gutter-lg py-gutter-md font-medium text-right">
                {t.timeEntries.colAction}
              </th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.auth.loadingSession}</Typography>
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.timeEntries.emptyList}</Typography>
                </td>
              </tr>
            ) : (
              entries.map((entry) => {
                const isOpen = !entry.clock_out_at;
                const badgeProps = isOpen
                  ? { label: t.timeEntries.statusInProgress, variant: 'warning' as const, cls: '' }
                  : entry.status === 'approved'
                    ? {
                        label: t.timeEntries.statusApproved,
                        variant: 'success' as const,
                        cls: 'bg-success-container text-on-success-container',
                      }
                    : entry.status === 'rejected'
                      ? {
                          label: t.timeEntries.statusRejected,
                          variant: 'error' as const,
                          cls: 'bg-error-container text-on-error-container',
                        }
                      : { label: t.timeEntries.statusPending, variant: 'warning' as const, cls: '' };

                return (
                  <tr
                    key={entry.id}
                    className="border-b last:border-b-0 border-outline-variant"
                  >
                    <td className="px-gutter-lg py-gutter-md">
                      <div className="flex items-center gap-gutter-sm">
                        <Avatar
                          name={entry.user?.name ?? `#${entry.user_id}`}
                          size="sm"
                          tone="primary"
                        />
                        <div className="flex flex-col min-w-0">
                          <Typography variant="label-md" as="span" className="truncate">
                            {entry.user?.name ?? `#${entry.user_id}`}
                          </Typography>
                          <Typography variant="body-sm" as="span" className="truncate">
                            {entry.user?.email ?? ''}
                          </Typography>
                        </div>
                      </div>
                    </td>

                    <td className="px-gutter-md py-gutter-md">
                      <div className="flex flex-col">
                        <Typography variant="label-md" as="span" className="tabular-nums">
                          {getLocalDateKey(entry.clock_in_at, tz)}
                        </Typography>
                        {entry.shift ? (
                          <Typography variant="body-sm" as="span">
                            {[entry.shift.label, entry.shift.position]
                              .filter(Boolean)
                              .join(' • ')}
                          </Typography>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-gutter-md py-gutter-md tabular-nums text-body-md">
                      <div className="flex flex-col">
                        <span>
                          {getLocalTimeHHMM(entry.clock_in_at, tz)} –{' '}
                          {entry.clock_out_at
                            ? getLocalTimeHHMM(entry.clock_out_at, tz)
                            : t.timeEntries.noClockOut}
                        </span>
                        {entry.shift ? (
                          <span className="text-body-sm text-on-surface-variant">
                            {t.timeEntries.plannedVsActual}:{' '}
                            {getLocalTimeHHMM(entry.shift.start_at, tz)}–
                            {getLocalTimeHHMM(entry.shift.end_at, tz)}
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-gutter-md py-gutter-md tabular-nums text-body-md">
                      {entry.break_minutes}m
                    </td>

                    <td className="px-gutter-md py-gutter-md tabular-nums">
                      <div className="flex flex-col">
                        <Typography variant="label-md" as="span">
                          {isOpen ? '—' : formatHours(entry.duration_minutes)}
                        </Typography>
                        {!isOpen && entry.shift ? (() => {
                          const plannedMins = Math.max(
                            0,
                            Math.round(
                              (new Date(entry.shift.end_at).getTime() -
                                new Date(entry.shift.start_at).getTime()) /
                                60000
                            )
                          );
                          const diff = entry.duration_minutes - plannedMins;
                          if (Math.abs(diff) < 5) return null;
                          return (
                            <span
                              className={
                                diff > 0
                                  ? 'text-label-sm text-primary'
                                  : 'text-label-sm text-on-surface-variant'
                              }
                            >
                              {diff > 0 ? `+${diff}m` : `${diff}m`}
                            </span>
                          );
                        })() : null}
                      </div>
                    </td>

                    <td className="px-gutter-md py-gutter-md">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={badgeProps.variant} className={badgeProps.cls}>
                          {badgeProps.label}
                        </Badge>
                        {entry.auto_closed ? (
                          <Badge variant="warning">
                            {t.timeEntries.autoClosedBadge}
                          </Badge>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-gutter-lg py-gutter-md text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {entry.has_clock_in_photo ||
                        entry.has_clock_in_signature ||
                        entry.has_clock_out_photo ||
                        entry.has_signature ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            pill={false}
                            aria-label={t.timeEntries.viewProofButton}
                            onClick={() => setProofEntry(entry)}
                            className="px-2"
                          >
                            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}

                        {canApprove && entry.status !== 'approved' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            pill={false}
                            disabled={busyId === entry.id || isOpen}
                            onClick={() => handleApprove(entry)}
                          >
                            <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                            <span>{t.timeEntries.approveButton}</span>
                          </Button>
                        ) : null}

                        {canApprove && entry.status !== 'rejected' ? (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            pill={false}
                            disabled={busyId === entry.id}
                            onClick={() => setPendingReject(entry)}
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.timeEntries.rejectButton}</span>
                          </Button>
                        ) : null}

                        {canEdit && entry.status !== 'approved' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            pill={false}
                            aria-label={t.timeEntries.editModalTitle}
                            onClick={() => openEdit(entry)}
                            className="px-2"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                        ) : entry.status === 'approved' ? (
                          <span
                            title={t.timeEntries.lockedApprovedHint}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant text-on-surface-variant"
                          >
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Modal */}
      {editingEntry ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[480px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="headline-sm" as="h2">
                {t.timeEntries.editModalTitle}
              </Typography>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                aria-label="Close"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} noValidate className="flex flex-col gap-gutter-md">
              <div className="rounded-[14px] bg-surface-container px-4 py-3 flex items-center justify-between gap-2 text-body-sm">
                <div className="flex flex-col">
                  <span className="text-on-surface-variant">
                    {t.timeEntries.dateLabel}
                  </span>
                  <span className="text-label-md text-on-surface tabular-nums">
                    {editDate}
                  </span>
                </div>
                <Lock className="w-4 h-4 text-on-surface-variant shrink-0" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <FormField
                  id="entry-in"
                  type="time"
                  label={t.timeEntries.clockInLabel}
                  required
                  pill={false}
                  value={editInTime}
                  error={editErrors.clock_in_at}
                  onChange={(e) => {
                    setEditInTime(e.target.value);
                    clearEditError('clock_in_at');
                  }}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <FormField
                  id="entry-out"
                  type="time"
                  label={t.timeEntries.clockOutLabel}
                  pill={false}
                  value={editOutTime}
                  error={editErrors.clock_out_at}
                  onChange={(e) => {
                    setEditOutTime(e.target.value);
                    clearEditError('clock_out_at');
                  }}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <FormField
                  id="entry-break"
                  type="number"
                  min="0"
                  max="480"
                  label={t.timeEntries.breakLabel}
                  pill={false}
                  value={editBreak}
                  error={editErrors.break_minutes}
                  onChange={(e) => {
                    setEditBreak(e.target.value);
                    clearEditError('break_minutes');
                  }}
                  className="min-h-[46px] text-body-md bg-surface"
                />
              </div>

              <p className="text-body-sm text-on-surface-variant -mt-2">
                {t.timeEntries.readOnlyStartHint}
              </p>

              <FormField
                id="entry-notes"
                label={t.timeEntries.notesLabel}
                placeholder={t.timeEntries.notesPlaceholder}
                required
                pill={false}
                value={editNotes}
                error={editErrors.notes}
                onChange={(e) => {
                  setEditNotes(e.target.value);
                  clearEditError('notes');
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <Button
                  type="button"
                  variant="tertiary"
                  size="md"
                  pill={false}
                  onClick={() => setEditingEntry(null)}
                >
                  {t.timeEntries.cancelButton}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  pill={false}
                  disabled={savingEdit}
                >
                  {savingEdit ? t.timeEntries.savingButton : t.timeEntries.saveButton}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}

      {/* Proof Viewer Modal (Photos & Signature) */}
      {proofEntry ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[600px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="headline-sm" as="h2">
                {t.timeEntries.proofModalTitle} — {proofEntry.user?.name ?? ''}
              </Typography>
              <button
                type="button"
                onClick={() => setProofEntry(null)}
                aria-label="Close"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {proofEntry.has_clock_in_photo ? (
                <div className="flex flex-col gap-1.5">
                  <Typography variant="label-md" as="span">
                    {t.timeEntries.clockInPhotoLabel}
                  </Typography>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={timeEntriesApi.mediaUrl(proofEntry.id, 'clock_in_photo')}
                    alt={t.timeEntries.clockInPhotoLabel}
                    className="w-full aspect-[4/3] object-cover rounded-[14px] border border-outline-variant bg-surface-container"
                  />
                </div>
              ) : null}

              {proofEntry.has_clock_out_photo ? (
                <div className="flex flex-col gap-1.5">
                  <Typography variant="label-md" as="span">
                    {t.timeEntries.clockOutPhotoLabel}
                  </Typography>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={timeEntriesApi.mediaUrl(proofEntry.id, 'clock_out_photo')}
                    alt={t.timeEntries.clockOutPhotoLabel}
                    className="w-full aspect-[4/3] object-cover rounded-[14px] border border-outline-variant bg-surface-container"
                  />
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {proofEntry.has_clock_in_signature ? (
                <div className="flex flex-col gap-1.5">
                  <Typography variant="label-md" as="span">
                    {t.timeEntries.clockInSignatureProofLabel}
                  </Typography>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={timeEntriesApi.mediaUrl(proofEntry.id, 'clock_in_signature')}
                    alt={t.timeEntries.clockInSignatureProofLabel}
                    className="w-full h-[140px] object-contain rounded-[14px] border border-outline-variant bg-surface-container p-2"
                  />
                </div>
              ) : null}

              {proofEntry.has_signature ? (
                <div className="flex flex-col gap-1.5">
                  <Typography variant="label-md" as="span">
                    {t.timeEntries.signatureProofLabel}
                  </Typography>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={timeEntriesApi.mediaUrl(proofEntry.id, 'signature')}
                    alt={t.timeEntries.signatureProofLabel}
                    className="w-full h-[140px] object-contain rounded-[14px] border border-outline-variant bg-surface-container p-2"
                  />
                </div>
              ) : null}
            </div>
          </Card>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(pendingReject)}
        title={t.timeEntries.confirmRejectTitle}
        description={`${t.timeEntries.confirmRejectDesc} ${pendingReject?.user?.name ?? ''}?`}
        confirmLabel={rejecting ? t.timeEntries.savingButton : t.timeEntries.rejectButton}
        cancelLabel={t.timeEntries.cancelButton}
        loading={rejecting}
        tone="danger"
        onConfirm={confirmReject}
        onCancel={() => setPendingReject(null)}
      />

      {/* Dynamic Export CSV Modal */}
      {exportOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[520px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="headline-sm" as="h2">
                {t.timeEntries.exportModalTitle}
              </Typography>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                aria-label={t.timeEntries.cancelButton}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <SelectDropdown
              id="export-status-filter"
              label={t.timeEntries.exportStatusLabel}
              options={statusOptions}
              value={exportStatus}
              onChange={(val) => setExportStatus(val)}
            />

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-md font-medium text-on-surface">
                  {t.timeEntries.exportColumnsLabel} ({exportColumns.length})
                </span>
                <div className="flex items-center gap-3 text-body-sm">
                  <button
                    type="button"
                    onClick={() =>
                      setExportColumns(EXPORT_COLUMN_DEFS.map((c) => c.key))
                    }
                    className="text-primary hover:underline cursor-pointer"
                  >
                    {t.timeEntries.exportSelectAll}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportColumns(DEFAULT_EXPORT_COLUMNS)}
                    className="text-on-surface-variant hover:underline cursor-pointer"
                  >
                    {t.timeEntries.exportReset}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {EXPORT_COLUMN_DEFS.map((col) => {
                  const checked = exportColumns.includes(col.key);
                  const colLabel =
                    t.timeEntries[`exportCol_${col.key}` as keyof typeof t.timeEntries] ||
                    col.label;
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center gap-2 px-3 py-2 rounded-[12px] border text-body-sm cursor-pointer transition-colors ${
                        checked
                          ? 'border-primary bg-primary/10 text-on-surface font-medium'
                          : 'border-outline-variant bg-surface text-on-surface-variant hover:bg-surface-container'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleExportColumn(col.key)}
                        className="accent-primary w-4 h-4 shrink-0"
                      />
                      <span className="truncate">{colLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-gutter-sm pt-2">
              <Button
                type="button"
                variant="tertiary"
                pill={false}
                onClick={() => setExportOpen(false)}
              >
                {t.timeEntries.cancelButton}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                pill={false}
                disabled={exporting || exportColumns.length === 0}
                onClick={handleDownloadExport}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>
                  {exporting
                    ? t.settings.downloadingLabel
                    : t.timeEntries.exportDownloadButton}
                </span>
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      <ConfirmModal
        open={confirmBulkOpen}
        title={t.timeEntries.confirmBulkTitle}
        description={`${t.timeEntries.confirmBulkDesc} (${approvableCount})`}
        confirmLabel={
          bulkApproving ? t.timeEntries.savingButton : t.timeEntries.bulkApproveButton
        }
        cancelLabel={t.timeEntries.cancelButton}
        loading={bulkApproving}
        tone="warning"
        onConfirm={confirmBulkApprove}
        onCancel={() => setConfirmBulkOpen(false)}
      />
    </AppShell>
  );
}
