'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Copy,
  Lock,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  AlertBanner,
  Avatar,
  Badge,
  Button,
  Card,
  DatePicker,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { ConfirmModal, FormField, WeekNavigator } from '@/components/molecules';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  shiftsApi,
  shopsApi,
  usersApi,
  type AuthUser,
  type ShiftRecord,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// ---------- Timezone & ISO week helpers ----------

function formatHours(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

function getMondayOfDate(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7; // Mon=1..Sun=7
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d;
}

function toIsoWeek(mondayUtc: Date): string {
  const target = new Date(mondayUtc.getTime());
  target.setUTCDate(target.getUTCDate() + 3); // Thursday determines ISO year/week
  const jan4 = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const firstThursday = new Date(jan4.getTime());
  firstThursday.setUTCDate(jan4.getUTCDate() + (4 - jan4Day));
  const weekNum =
    1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return `${target.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

function addDaysUtc(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function formatDateKeyUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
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

/**
 * Convert a local YYYY-MM-DD + HH:mm in a given IANA timezone into a UTC ISO string.
 */
function localDateTimeToUtcIso(dateStr: string, timeStr: string, tz: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  // Start with a UTC guess matching the wall clock digits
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
  const offsetMs = asUtc - guess.getTime();
  return new Date(guess.getTime() - offsetMs).toISOString();
}

export default function TeamPlanningPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [employees, setEmployees] = React.useState<AuthUser[]>([]);
  const [shifts, setShifts] = React.useState<ShiftRecord[]>([]);
  const [weekMonday, setWeekMonday] = React.useState<Date | null>(null);
  const [todayLocalKey, setTodayLocalKey] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Shift modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingShift, setEditingShift] = React.useState<ShiftRecord | null>(null);
  const [formUserId, setFormUserId] = React.useState('');
  const [formDate, setFormDate] = React.useState('');
  const [formStart, setFormStart] = React.useState('09:00');
  const [formEnd, setFormEnd] = React.useState('17:00');
  const [formBreak, setFormBreak] = React.useState('30');
  const [formLabel, setFormLabel] = React.useState('');
  const [formPosition, setFormPosition] = React.useState('');
  const [formStatus, setFormStatus] = React.useState<'draft' | 'published'>('draft');
  const [formNotes, setFormNotes] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  // Confirm modals
  const [pendingDelete, setPendingDelete] = React.useState<ShiftRecord | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [confirmCopyOpen, setConfirmCopyOpen] = React.useState(false);
  const [copying, setCopying] = React.useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);

  const activeShop = React.useMemo(() => {
    if (shops.length > 0 && selectedShopId) {
      return shops.find((s) => String(s.id) === selectedShopId) ?? null;
    }
    return user?.shop ?? null;
  }, [shops, selectedShopId, user]);

  const tz = activeShop?.timezone || 'Europe/Paris';
  const isoWeek = weekMonday ? toIsoWeek(weekMonday) : '';

  const loadWeekData = React.useCallback(
    async (
      currentUser: AuthUser,
      monday: Date,
      shopIdNum?: number
    ) => {
      const weekStr = toIsoWeek(monday);
      const canViewUsers = hasPermission(currentUser, 'users.view');
      try {
        const [shiftRes, userRes] = await Promise.all([
          shiftsApi.list({
            shop_id: shopIdNum,
            week: weekStr,
          }),
          canViewUsers
            ? usersApi.list(shopIdNum ? { shop_id: shopIdNum } : undefined)
            : Promise.resolve(null),
        ]);
        setShifts(shiftRes.data);
        if (userRes) {
          setEmployees(
            userRes.data.filter(
              (u) =>
                u.is_active &&
                u.role.name !== 'super_admin' &&
                !hasPermission(u, 'clockin.bypass')
            )
          );
        }
        setError(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        toast.error(msg);
      }
    },
    [t.auth.serverError, toast]
  );

  // Initial load
  React.useEffect(() => {
    let active = true;
    const initialMonday = getMondayOfDate(new Date());

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'shifts.view')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        setWeekMonday(initialMonday);
        const initialTz = meRes.user.shop?.timezone || 'Europe/Paris';
        setTodayLocalKey(getLocalDateKey(new Date().toISOString(), initialTz));

        if (meRes.user.role.name === 'super_admin') {
          const shopRes = await shopsApi.list({ status: 'active' });
          if (!active) return;
          setShops(shopRes.data);
          if (shopRes.data.length > 0) {
            const firstId = shopRes.data[0].id;
            setSelectedShopId(String(firstId));
            await loadWeekData(meRes.user, initialMonday, firstId);
          }
        } else {
          const shopId = meRes.user.shop?.id;
          if (shopId) setSelectedShopId(String(shopId));
          await loadWeekData(meRes.user, initialMonday, shopId);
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
  const shopIdParam = selectedShopId ? Number(selectedShopId) : undefined;

  async function handleShopChange(nextId: string) {
    setSelectedShopId(nextId);
    if (user && weekMonday && nextId) {
      await loadWeekData(user, weekMonday, Number(nextId));
    }
  }

  async function shiftWeek(deltaWeeks: number) {
    if (!user || !weekMonday) return;
    const nextMonday = addDaysUtc(weekMonday, deltaWeeks * 7);
    setWeekMonday(nextMonday);
    await loadWeekData(user, nextMonday, shopIdParam);
  }

  const weekDays = React.useMemo(() => {
    if (!weekMonday) return [];
    const dayFmt = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      weekday: 'short',
      timeZone: 'UTC',
    });
    const numFmt = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    });
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDaysUtc(weekMonday, i);
      return {
        dateKey: formatDateKeyUtc(d),
        shortDay: dayFmt.format(d),
        shortDate: numFmt.format(d),
      };
    });
  }, [weekMonday, locale]);

  const weekRangeLabel = React.useMemo(() => {
    if (!weekMonday) return '';
    const sun = addDaysUtc(weekMonday, 6);
    const fmt = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
    return `${fmt.format(weekMonday)} – ${fmt.format(sun)}`;
  }, [weekMonday, locale]);

  const weekNumberLabel = isoWeek
    ? `${t.teamPlanning.weekPrefix} ${isoWeek.split('-W')[1]}`
    : '';

  // Merge employees list with any shift owners (in case user doesn't have users.view)
  const displayEmployees = React.useMemo(() => {
    const map = new Map<number, { id: number; name: string }>();
    for (const e of employees) {
      map.set(e.id, { id: e.id, name: e.name });
    }
    for (const s of shifts) {
      if (!map.has(s.user_id)) {
        map.set(s.user_id, {
          id: s.user_id,
          name: s.user?.name ?? `#${s.user_id}`,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, shifts]);

  const shiftsByUserDay = React.useMemo(() => {
    const map = new Map<string, ShiftRecord[]>();
    for (const s of shifts) {
      const dKey = getLocalDateKey(s.start_at, tz);
      const key = `${s.user_id}|${dKey}`;
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [shifts, tz]);

  const stats = React.useMemo(() => {
    let drafts = 0;
    let published = 0;
    let minutes = 0;
    for (const s of shifts) {
      if (s.status === 'draft') drafts++;
      else published++;
      minutes += s.duration_minutes;
    }
    return { total: shifts.length, drafts, published, minutes };
  }, [shifts]);

  const canCreate = hasPermission(user, 'shifts.create');
  const canEdit = hasPermission(user, 'shifts.edit');
  const canDelete = hasPermission(user, 'shifts.delete');
  const canPublish = hasPermission(user, 'shifts.publish');
  const isPastWeek =
    Boolean(todayLocalKey) &&
    weekDays.length > 0 &&
    weekDays[weekDays.length - 1].dateKey < todayLocalKey;

  function openCreateModal(prefillUserId?: number, prefillDate?: string) {
    setEditingShift(null);
    setFormUserId(
      prefillUserId
        ? String(prefillUserId)
        : displayEmployees[0]
          ? String(displayEmployees[0].id)
          : ''
    );
    setFormDate(prefillDate ?? (weekDays[0]?.dateKey || ''));
    setFormStart('09:00');
    setFormEnd('17:00');
    setFormBreak('30');
    setFormLabel('');
    setFormPosition('');
    setFormStatus('draft');
    setFormNotes('');
    setModalOpen(true);
  }

  function openEditModal(shift: ShiftRecord) {
    setEditingShift(shift);
    setFormUserId(String(shift.user_id));
    setFormDate(getLocalDateKey(shift.start_at, tz));
    setFormStart(getLocalTimeHHMM(shift.start_at, tz));
    setFormEnd(getLocalTimeHHMM(shift.end_at, tz));
    setFormBreak(String(shift.break_minutes));
    setFormLabel(shift.label ?? '');
    setFormPosition(shift.position ?? '');
    setFormStatus(shift.status);
    setFormNotes(shift.notes ?? '');
    setModalOpen(true);
  }

  async function handleSaveShift(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formUserId || !formDate || !formStart || !formEnd) {
      toast.error(t.auth.validationError);
      return;
    }

    if (todayLocalKey && formDate < todayLocalKey) {
      toast.error(t.teamPlanning.pastDateError);
      return;
    }

    const startIso = localDateTimeToUtcIso(formDate, formStart, tz);
    // Support overnight shifts ending past midnight
    let endDateStr = formDate;
    if (formEnd <= formStart) {
      const nextDay = addDaysUtc(new Date(`${formDate}T00:00:00Z`), 1);
      endDateStr = formatDateKeyUtc(nextDay);
    }
    const endIso = localDateTimeToUtcIso(endDateStr, formEnd, tz);

    const grossMinutes = Math.round(
      (new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000
    );
    const breakMins = Math.max(0, Number(formBreak) || 0);

    if (grossMinutes <= 0) {
      toast.error(t.teamPlanning.timeValidationError);
      return;
    }
    if (grossMinutes > 840) {
      toast.error(t.teamPlanning.maxDurationError);
      return;
    }
    if (breakMins >= grossMinutes) {
      toast.error(t.teamPlanning.breakDurationError);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        label: formLabel.trim() || undefined,
        position: formPosition.trim() || undefined,
        start_at: startIso,
        end_at: endIso,
        break_minutes: Math.max(0, Number(formBreak) || 0),
        status: formStatus,
        notes: formNotes.trim() || undefined,
      };

      const res = editingShift
        ? await shiftsApi.update(editingShift.id, payload)
        : await shiftsApi.create({
            ...payload,
            shop_id: isSuperAdmin ? shopIdParam : undefined,
            user_id: Number(formUserId),
          });

      toast.success(
        editingShift ? t.teamPlanning.updatedSuccess : t.teamPlanning.createdSuccess
      );

      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        for (const w of res.warnings) {
          toast.warning(w.message, 7000);
        }
      }

      setModalOpen(false);
      setEditingShift(null);
      if (user && weekMonday) await loadWeekData(user, weekMonday, shopIdParam);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteShift() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await shiftsApi.remove(pendingDelete.id);
      setPendingDelete(null);
      toast.success(t.teamPlanning.deletedSuccess);
      if (user && weekMonday) await loadWeekData(user, weekMonday, shopIdParam);
    } catch (err) {
      setPendingDelete(null);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setDeleting(false);
    }
  }

  async function confirmCopyWeek() {
    if (!weekMonday || !isoWeek) return;
    setCopying(true);
    try {
      const prevWeek = toIsoWeek(addDaysUtc(weekMonday, -7));
      const res = await shiftsApi.copyWeek({
        shop_id: isSuperAdmin ? shopIdParam : undefined,
        source_week: prevWeek,
        target_week: isoWeek,
      });
      setConfirmCopyOpen(false);
      if (res.copied === 0) {
        toast.warning(t.teamPlanning.noShiftsCopiedWarning);
      } else {
        toast.success(
          `${res.copied} ${t.teamPlanning.copiedSuccess}${res.skipped > 0 ? ` (${res.skipped} ${t.teamPlanning.skippedSuffix})` : ''}`
        );
      }
      if (user) await loadWeekData(user, weekMonday, shopIdParam);
    } catch (err) {
      setConfirmCopyOpen(false);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setCopying(false);
    }
  }

  async function confirmPublishWeek() {
    if (!isoWeek) return;
    setPublishing(true);
    try {
      const res = await shiftsApi.publishWeek({
        shop_id: isSuperAdmin ? shopIdParam : undefined,
        week: isoWeek,
      });
      setConfirmPublishOpen(false);
      toast.success(`${res.published} ${t.teamPlanning.publishedSuccess}`);
      if (user && weekMonday) await loadWeekData(user, weekMonday, shopIdParam);
    } catch (err) {
      setConfirmPublishOpen(false);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setPublishing(false);
    }
  }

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
    () =>
      employees.map((e) => ({
        value: String(e.id),
        label: e.name,
      })),
    [employees]
  );

  const statusOptions = React.useMemo(
    () => [
      { value: 'draft', label: t.teamPlanning.statusDraft },
      { value: 'published', label: t.teamPlanning.statusPublished },
    ],
    [t.teamPlanning.statusDraft, t.teamPlanning.statusPublished]
  );

  return (
    <AppShell user={user} maxWidthClass="max-w-[1320px]">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <Typography variant="headline-lg" as="h1">
            {t.teamPlanning.title}
          </Typography>
          <Typography variant="body-md">{t.teamPlanning.subtitle}</Typography>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {canCreate ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              pill={false}
              onClick={() => setConfirmCopyOpen(true)}
              disabled={loading || !isoWeek || isPastWeek}
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>{t.teamPlanning.copyPrevWeekButton}</span>
            </Button>
          ) : null}

          {canPublish ? (
            <Button
              type="button"
              variant="secondary"
              size="md"
              pill={false}
              onClick={() => setConfirmPublishOpen(true)}
              disabled={loading || stats.drafts === 0}
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>
                {t.teamPlanning.publishWeekButton}
                {stats.drafts > 0 ? ` (${stats.drafts})` : ''}
              </span>
            </Button>
          ) : null}

          {canCreate ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              pill={false}
              onClick={() => openCreateModal()}
              disabled={loading || displayEmployees.length === 0}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.teamPlanning.newShiftButton}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Super Admin Shop Picker + Week Navigator */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-end">
        <WeekNavigator
          rangeLabel={weekRangeLabel || '—'}
          weekLabel={weekNumberLabel}
          onPrev={() => shiftWeek(-1)}
          onNext={() => shiftWeek(1)}
        />

        {isSuperAdmin && shopOptions.length > 0 ? (
          <SelectDropdown
            id="planning-shop-select"
            label={t.teamPlanning.selectShopLabel}
            placeholder={t.teamPlanning.selectShopPlaceholder}
            options={shopOptions}
            value={selectedShopId}
            onChange={handleShopChange}
          />
        ) : null}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="rounded-[20px] bg-secondary text-on-secondary p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-secondary/75">
            {t.teamPlanning.statTotalShifts}
          </span>
          <span className="text-headline-md tabular-nums">{stats.total}</span>
        </div>
        <div className="rounded-[20px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.teamPlanning.statDraft}
          </span>
          <span className="text-headline-md tabular-nums text-primary">
            {stats.drafts}
          </span>
        </div>
        <div className="rounded-[20px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.teamPlanning.statPublished}
          </span>
          <span className="text-headline-md tabular-nums text-success">
            {stats.published}
          </span>
        </div>
        <div className="rounded-[20px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.teamPlanning.statTotalHours}
          </span>
          <span className="text-headline-md tabular-nums">
            {formatHours(stats.minutes)}
          </span>
        </div>
      </div>

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* Desktop Weekly Grid (>= lg) */}
      <div className="hidden lg:block rounded-[20px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full border-collapse text-left min-w-[980px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="sticky left-0 z-20 bg-surface px-gutter-md py-gutter-sm font-medium w-[190px] min-w-[190px] shadow-[1px_0_0_0_var(--color-outline-variant)]">
                {t.teamPlanning.colEmployee}
              </th>
              {weekDays.map((day) => (
                <th
                  key={day.dateKey}
                  className="px-2 py-gutter-sm font-medium text-center border-l border-outline-variant"
                >
                  <div className="flex flex-col items-center">
                    <span className="capitalize text-on-surface font-semibold">
                      {day.shortDay}
                    </span>
                    <span className="text-body-sm">{day.shortDate}</span>
                  </div>
                </th>
              ))}
              <th className="sticky right-0 z-20 bg-surface px-gutter-md py-gutter-sm font-medium text-right w-[84px] min-w-[84px] shadow-[-1px_0_0_0_var(--color-outline-variant)]">
                {t.teamPlanning.colTotal}
              </th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.auth.loadingSession}</Typography>
                </td>
              </tr>
            ) : displayEmployees.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">
                    {t.teamPlanning.emptyEmployees}
                  </Typography>
                </td>
              </tr>
            ) : (
              displayEmployees.map((emp) => {
                const empTotalMins = shifts
                  .filter((s) => s.user_id === emp.id)
                  .reduce((acc, s) => acc + s.duration_minutes, 0);

                return (
                  <tr
                    key={emp.id}
                    className="border-b last:border-b-0 border-outline-variant align-top"
                  >
                    <td className="sticky left-0 z-10 bg-surface px-gutter-md py-3 shadow-[1px_0_0_0_var(--color-outline-variant)]">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={emp.name} size="sm" tone="primary" />
                        <Typography variant="label-md" as="span" className="truncate">
                          {emp.name}
                        </Typography>
                      </div>
                    </td>

                    {weekDays.map((day) => {
                      const isPastDay = Boolean(todayLocalKey) && day.dateKey < todayLocalKey;
                      const cellShifts =
                        shiftsByUserDay.get(`${emp.id}|${day.dateKey}`) ?? [];
                      return (
                        <td
                          key={day.dateKey}
                          className="p-1.5 border-l border-outline-variant min-w-[110px]"
                        >
                          <div className="flex flex-col gap-1.5">
                            {cellShifts.map((s) => (
                              <div
                                key={s.id}
                                className={cn(
                                  'group rounded-[10px] p-2 text-left transition-colors border',
                                  s.status === 'published'
                                    ? 'bg-secondary text-on-secondary border-secondary'
                                    : 'bg-surface-container text-on-surface border-dashed border-outline'
                                )}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-label-sm tabular-nums font-semibold">
                                    {getLocalTimeHHMM(s.start_at, tz)}–
                                    {getLocalTimeHHMM(s.end_at, tz)}
                                  </span>
                                  <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                                    {s.has_time_entries ? (
                                      <span
                                        title="Locked — shift has clock-in records"
                                        className="p-0.5 opacity-75"
                                      >
                                        <Lock className="w-3 h-3" aria-hidden="true" />
                                      </span>
                                    ) : (
                                      <>
                                        {canEdit && !isPastDay ? (
                                          <button
                                            type="button"
                                            onClick={() => openEditModal(s)}
                                            aria-label={t.teamPlanning.editModalTitle}
                                            className="p-0.5 rounded hover:opacity-70 cursor-pointer"
                                          >
                                            <Pencil className="w-3 h-3" aria-hidden="true" />
                                          </button>
                                        ) : null}
                                        {canDelete ? (
                                          <button
                                            type="button"
                                            onClick={() => setPendingDelete(s)}
                                            aria-label={t.teamPlanning.deleteButton}
                                            className={cn(
                                              'p-0.5 rounded hover:opacity-70 cursor-pointer',
                                              s.status === 'published'
                                                ? 'text-primary'
                                                : 'text-error'
                                            )}
                                          >
                                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                                          </button>
                                        ) : null}
                                      </>
                                    )}
                                  </div>
                                </div>
                                {s.label || s.position ? (
                                  <div
                                    className={cn(
                                      'text-[11px] truncate mt-0.5',
                                      s.status === 'published'
                                        ? 'text-on-secondary/75'
                                        : 'text-on-surface-variant'
                                    )}
                                  >
                                    {[s.label, s.position].filter(Boolean).join(' • ')}
                                  </div>
                                ) : null}
                              </div>
                            ))}

                            {canCreate && !isPastDay ? (
                              <button
                                type="button"
                                onClick={() => openCreateModal(emp.id, day.dateKey)}
                                aria-label={t.teamPlanning.newShiftButton}
                                className="w-full h-7 rounded-[8px] border border-dashed border-outline-variant/80 text-on-surface-variant/60 hover:text-on-surface hover:border-outline hover:bg-surface-container flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      );
                    })}

                    <td className="sticky right-0 z-10 bg-surface px-gutter-md py-3 text-right shadow-[-1px_0_0_0_var(--color-outline-variant)]">
                      <Typography variant="label-md" as="span" className="tabular-nums">
                        {formatHours(empTotalMins)}
                      </Typography>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Day-by-Day View (< lg) */}
      <div className="flex flex-col gap-gutter-sm lg:hidden">
        {weekDays.map((day) => {
          const isPastDay = Boolean(todayLocalKey) && day.dateKey < todayLocalKey;
          const dayShifts = shifts.filter(
            (s) => getLocalDateKey(s.start_at, tz) === day.dateKey
          );
          return (
            <Card key={day.dateKey} className="p-gutter-md rounded-[20px] gap-gutter-sm">
              <div className="flex items-center justify-between gap-2">
                <Typography variant="title-md" as="h3" className="capitalize">
                  {day.shortDay} {day.shortDate}
                </Typography>
                {canCreate && !isPastDay ? (
                  <button
                    type="button"
                    onClick={() => openCreateModal(undefined, day.dateKey)}
                    className="inline-flex items-center gap-1 px-2.5 h-8 rounded-md border border-outline-variant text-label-sm text-on-surface hover:bg-surface-container cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.teamPlanning.newShiftButton}</span>
                  </button>
                ) : null}
              </div>

              {dayShifts.length === 0 ? (
                <Typography variant="body-sm">{t.teamPlanning.emptyDay}</Typography>
              ) : (
                <div className="flex flex-col gap-2">
                  {dayShifts.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-[12px] border border-outline-variant bg-surface"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={s.user?.name ?? `#${s.user_id}`}
                          size="sm"
                          tone="primary"
                        />
                        <div className="flex flex-col min-w-0">
                          <Typography variant="label-md" as="span" className="truncate">
                            {s.user?.name ?? `#${s.user_id}`}
                          </Typography>
                          <span className="text-body-sm text-on-surface-variant tabular-nums">
                            {getLocalTimeHHMM(s.start_at, tz)}–
                            {getLocalTimeHHMM(s.end_at, tz)}
                            {s.position ? ` • ${s.position}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Badge
                          variant={s.status === 'published' ? 'success' : 'warning'}
                        >
                          {s.status === 'published'
                            ? t.teamPlanning.statusPublished
                            : t.teamPlanning.statusDraft}
                        </Badge>
                        {s.has_time_entries ? (
                          <span
                            title="Locked — shift has clock-in records"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant text-on-surface-variant"
                          >
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <>
                            {canEdit && !isPastDay ? (
                              <button
                                type="button"
                                onClick={() => openEditModal(s)}
                                aria-label={t.teamPlanning.editModalTitle}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant hover:bg-surface-container cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                            {canDelete ? (
                              <button
                                type="button"
                                onClick={() => setPendingDelete(s)}
                                aria-label={t.teamPlanning.deleteButton}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant text-error hover:bg-error-container cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Create / Edit Shift Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[520px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[24px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="headline-sm" as="h2">
                {editingShift
                  ? t.teamPlanning.editModalTitle
                  : t.teamPlanning.createModalTitle}
              </Typography>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveShift} className="flex flex-col gap-gutter-md">
              <SelectDropdown
                id="shift-employee"
                label={t.teamPlanning.employeeLabel}
                placeholder={t.teamPlanning.employeePlaceholder}
                options={employeeOptions}
                value={formUserId}
                disabled={Boolean(editingShift)}
                onChange={(val) => setFormUserId(val)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <DatePicker
                  id="shift-date"
                  label={t.teamPlanning.dateLabel}
                  locale={locale}
                  required
                  value={formDate}
                  onChange={(val) => setFormDate(val)}
                />

                <SelectDropdown
                  id="shift-status"
                  label={t.teamPlanning.statusLabel}
                  options={statusOptions}
                  value={formStatus}
                  onChange={(val) =>
                    setFormStatus(val === 'published' ? 'published' : 'draft')
                  }
                />
              </div>

              <div className="grid grid-cols-3 gap-gutter-sm">
                <FormField
                  id="shift-start"
                  type="time"
                  label={t.teamPlanning.startTimeLabel}
                  required
                  pill={false}
                  value={formStart}
                  onChange={(e) => setFormStart(e.target.value)}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <FormField
                  id="shift-end"
                  type="time"
                  label={t.teamPlanning.endTimeLabel}
                  required
                  pill={false}
                  value={formEnd}
                  onChange={(e) => setFormEnd(e.target.value)}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <FormField
                  id="shift-break"
                  type="number"
                  min="0"
                  max="480"
                  label={t.teamPlanning.breakLabel}
                  pill={false}
                  value={formBreak}
                  onChange={(e) => setFormBreak(e.target.value)}
                  className="min-h-[46px] text-body-md bg-surface"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <FormField
                  id="shift-label"
                  label={t.teamPlanning.labelField}
                  placeholder={t.teamPlanning.labelPlaceholder}
                  pill={false}
                  value={formLabel}
                  onChange={(e) => setFormLabel(e.target.value)}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <FormField
                  id="shift-position"
                  label={t.teamPlanning.positionField}
                  placeholder={t.teamPlanning.positionPlaceholder}
                  pill={false}
                  value={formPosition}
                  onChange={(e) => setFormPosition(e.target.value)}
                  className="min-h-[46px] text-body-md bg-surface"
                />
              </div>

              <FormField
                id="shift-notes"
                label={t.teamPlanning.notesLabel}
                placeholder={t.teamPlanning.notesPlaceholder}
                pill={false}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                className="min-h-[46px] text-body-md bg-surface"
              />

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <Button
                  type="button"
                  variant="tertiary"
                  pill={false}
                  onClick={() => setModalOpen(false)}
                >
                  {t.teamPlanning.cancelButton}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  pill={false}
                  disabled={saving}
                >
                  {saving ? t.teamPlanning.savingButton : t.teamPlanning.saveButton}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}

      {/* Centralized Confirm Modals */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={t.teamPlanning.confirmDeleteTitle}
        description={`${t.teamPlanning.confirmDeleteDesc} ${pendingDelete?.user?.name ?? ''}?`}
        confirmLabel={deleting ? t.users.deletingButton : t.teamPlanning.deleteButton}
        cancelLabel={t.teamPlanning.cancelButton}
        loading={deleting}
        tone="danger"
        onConfirm={confirmDeleteShift}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmModal
        open={confirmCopyOpen}
        title={t.teamPlanning.confirmCopyTitle}
        description={t.teamPlanning.confirmCopyDesc}
        confirmLabel={copying ? t.teamPlanning.savingButton : t.teamPlanning.confirmCopyButton}
        cancelLabel={t.teamPlanning.cancelButton}
        loading={copying}
        tone="warning"
        onConfirm={confirmCopyWeek}
        onCancel={() => setConfirmCopyOpen(false)}
      />

      <ConfirmModal
        open={confirmPublishOpen}
        title={t.teamPlanning.confirmPublishTitle}
        description={t.teamPlanning.confirmPublishDesc}
        confirmLabel={publishing ? t.teamPlanning.savingButton : t.teamPlanning.confirmPublishButton}
        cancelLabel={t.teamPlanning.cancelButton}
        loading={publishing}
        tone="warning"
        onConfirm={confirmPublishWeek}
        onCancel={() => setConfirmPublishOpen(false)}
      />
    </AppShell>
  );
}
