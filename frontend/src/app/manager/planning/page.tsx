'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  Copy,
  LayoutTemplate,
  Lock,
  Pencil,
  Plus,
  Send,
  Sparkles,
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
  shiftTemplatesApi,
  shopsApi,
  usersApi,
  type AuthUser,
  type ShiftRecord,
  type ShiftTemplateRecord,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import {
  calcShiftDurationMinutes,
  extractApiErrors,
  isValidInteger,
  isValidTimeHHMM,
  type FieldErrors,
} from '@/lib/validation';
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

const OPEN_SHIFT_VALUE = '__open__';

export default function TeamPlanningPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [employees, setEmployees] = React.useState<AuthUser[]>([]);
  const [shifts, setShifts] = React.useState<ShiftRecord[]>([]);
  const [monthlySummaries, setMonthlySummaries] = React.useState<
    Array<{
      month: string;
      totals: Record<string, number>;
      openTotal: number;
    }>
  >([]);
  const [templates, setTemplates] = React.useState<ShiftTemplateRecord[]>([]);
  const [weekMonday, setWeekMonday] = React.useState<Date | null>(null);
  const [todayLocalKey, setTodayLocalKey] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Shift modal state
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingShift, setEditingShift] = React.useState<ShiftRecord | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = React.useState('');
  const [formUserId, setFormUserId] = React.useState('');

  // Templates modal state
  const [templatesModalOpen, setTemplatesModalOpen] = React.useState(false);
  const [editingTemplate, setEditingTemplate] = React.useState<ShiftTemplateRecord | null>(null);
  const [tplName, setTplName] = React.useState('');
  const [tplStart, setTplStart] = React.useState('11:00');
  const [tplEnd, setTplEnd] = React.useState('15:00');
  const [tplBreakMode, setTplBreakMode] = React.useState<'0' | '5' | '30' | 'custom'>('30');
  const [tplBreak, setTplBreak] = React.useState('30');
  const [tplLabel, setTplLabel] = React.useState('Open');
  const [tplPosition, setTplPosition] = React.useState('Kitchen');
  const [tplNotes, setTplNotes] = React.useState('');
  const [savingTpl, setSavingTpl] = React.useState(false);
  const [shiftErrors, setShiftErrors] = React.useState<FieldErrors>({});
  const [tplErrors, setTplErrors] = React.useState<FieldErrors>({});

  function clearShiftError(field: string) {
    setShiftErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function clearTplError(field: string) {
    setTplErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }
  const [pendingDeleteTemplate, setPendingDeleteTemplate] =
    React.useState<ShiftTemplateRecord | null>(null);
  const [deletingTpl, setDeletingTpl] = React.useState(false);

  // Drag & drop state (draft shifts only)
  const [draggingShiftId, setDraggingShiftId] = React.useState<number | null>(null);
  const [dragOverCellKey, setDragOverCellKey] = React.useState<string | null>(null);
  const [formDate, setFormDate] = React.useState('');
  const [formStart, setFormStart] = React.useState('09:00');
  const [formEnd, setFormEnd] = React.useState('17:00');
  const [formBreakMode, setFormBreakMode] = React.useState<'0' | '5' | '30' | 'custom'>('30');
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
  const [copySourceWeek, setCopySourceWeek] = React.useState('');
  const [copyScope, setCopyScope] = React.useState('all');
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
      const startMonth = formatDateKeyUtc(monday).slice(0, 7);
      const endMonth = formatDateKeyUtc(addDaysUtc(monday, 6)).slice(0, 7);
      const monthsToFetch = startMonth === endMonth ? [startMonth] : [startMonth, endMonth];
      const canViewUsers = hasPermission(currentUser, 'users.view');
      try {
        const [shiftRes, userRes, tplRes, monthResults] = await Promise.all([
          shiftsApi.list({
            shop_id: shopIdNum,
            week: weekStr,
          }),
          canViewUsers
            ? usersApi.list(shopIdNum ? { shop_id: shopIdNum } : undefined)
            : Promise.resolve(null),
          shiftTemplatesApi.list(shopIdNum).catch(() => ({ data: [] })),
          Promise.all(
            monthsToFetch.map((m) =>
              shiftsApi
                .monthlyTotals({ shop_id: shopIdNum, month: m })
                .then((res) => ({
                  month: m,
                  totals: res.totals,
                  openTotal: res.open_total_minutes,
                }))
                .catch(() => ({
                  month: m,
                  totals: {},
                  openTotal: 0,
                }))
            )
          ),
        ]);
        setShifts(shiftRes.data);
        setTemplates(tplRes.data);
        setMonthlySummaries(monthResults);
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
    const monthFmt = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      month: 'short',
      timeZone: 'UTC',
    });
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDaysUtc(weekMonday, i);
      const dateKey = formatDateKeyUtc(d);
      const isMonthStart = i > 0 && dateKey.endsWith('-01');
      return {
        dateKey,
        shortDay: dayFmt.format(d),
        shortDate: numFmt.format(d),
        shortMonth: monthFmt.format(d),
        isMonthStart,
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
      if (s.user_id !== null && !map.has(s.user_id)) {
        map.set(s.user_id, {
          id: s.user_id,
          name: s.user?.name ?? `#${s.user_id}`,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, shifts]);

  const openShifts = React.useMemo(
    () => shifts.filter((s) => s.user_id === null),
    [shifts]
  );

  const openShiftsByDay = React.useMemo(() => {
    const map = new Map<string, ShiftRecord[]>();
    for (const s of openShifts) {
      const dKey = getLocalDateKey(s.start_at, tz);
      const list = map.get(dKey) ?? [];
      list.push(s);
      map.set(dKey, list);
    }
    return map;
  }, [openShifts, tz]);

  const shiftsByUserDay = React.useMemo(() => {
    const map = new Map<string, ShiftRecord[]>();
    for (const s of shifts) {
      if (s.user_id === null) continue;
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
  const canManageOpen = hasPermission(user, 'open_shifts.manage');
  const isPastWeek =
    Boolean(todayLocalKey) &&
    weekDays.length > 0 &&
    weekDays[weekDays.length - 1].dateKey < todayLocalKey;

  function openCreateModal(prefillUserId?: number | null, prefillDate?: string) {
    setEditingShift(null);
    setSelectedTemplateId('');
    setFormUserId(
      prefillUserId === null
        ? OPEN_SHIFT_VALUE
        : prefillUserId
          ? String(prefillUserId)
          : displayEmployees[0]
            ? String(displayEmployees[0].id)
            : OPEN_SHIFT_VALUE
    );
    setFormDate(prefillDate ?? (weekDays[0]?.dateKey || ''));
    setFormStart('09:00');
    setFormEnd('17:00');
    setFormBreakMode('30');
    setFormBreak('30');
    setFormLabel('Open');
    setFormPosition('Kitchen');
    setFormStatus('draft');
    setFormNotes('');
    setModalOpen(true);
  }

  async function handleDropShift(
    targetUserId: number | null,
    targetDateKey: string
  ) {
    setDragOverCellKey(null);
    const shiftId = draggingShiftId;
    setDraggingShiftId(null);

    if (!shiftId || !canEdit) return;
    if (todayLocalKey && targetDateKey < todayLocalKey) {
      toast.error(t.teamPlanning.pastDateError);
      return;
    }

    const shift = shifts.find((s) => s.id === shiftId);
    if (!shift || shift.status !== 'draft' || shift.has_time_entries) return;

    const currentDateKey = getLocalDateKey(shift.start_at, tz);
    if (shift.user_id === targetUserId && currentDateKey === targetDateKey) {
      return;
    }

    const startHHMM = getLocalTimeHHMM(shift.start_at, tz);
    const endHHMM = getLocalTimeHHMM(shift.end_at, tz);
    const newStartIso = localDateTimeToUtcIso(targetDateKey, startHHMM, tz);
    let endDateStr = targetDateKey;
    if (endHHMM <= startHHMM) {
      const nextDay = addDaysUtc(new Date(`${targetDateKey}T00:00:00Z`), 1);
      endDateStr = formatDateKeyUtc(nextDay);
    }
    const newEndIso = localDateTimeToUtcIso(endDateStr, endHHMM, tz);

    try {
      const res = await shiftsApi.update(shift.id, {
        user_id: targetUserId,
        start_at: newStartIso,
        end_at: newEndIso,
      });
      toast.success(t.teamPlanning.updatedSuccess);
      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        for (const w of res.warnings) {
          toast.warning(w.message, 7000);
        }
      }
      if (user && weekMonday) await loadWeekData(user, weekMonday, shopIdParam);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    }
  }

  function applyTemplate(templateId: string) {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((item) => String(item.id) === templateId);
    if (!tpl) return;
    setFormStart(tpl.start_time);
    setFormEnd(tpl.end_time);
    const bStr = String(tpl.break_minutes);
    if (bStr === '0' || bStr === '5' || bStr === '30') {
      setFormBreakMode(bStr);
    } else {
      setFormBreakMode('custom');
    }
    setFormBreak(bStr);
    setFormLabel(tpl.label ?? '');
    setFormPosition(tpl.position ?? '');
    setFormNotes(tpl.notes ?? '');
  }

  function openEditModal(shift: ShiftRecord) {
    setEditingShift(shift);
    setSelectedTemplateId('');
    setFormUserId(shift.user_id === null ? OPEN_SHIFT_VALUE : String(shift.user_id));
    setFormDate(getLocalDateKey(shift.start_at, tz));
    setFormStart(getLocalTimeHHMM(shift.start_at, tz));
    setFormEnd(getLocalTimeHHMM(shift.end_at, tz));
    const bStr = String(shift.break_minutes);
    if (bStr === '0' || bStr === '5' || bStr === '30') {
      setFormBreakMode(bStr);
    } else {
      setFormBreakMode('custom');
    }
    setFormBreak(bStr);
    setFormLabel(shift.label ?? '');
    setFormPosition(shift.position ?? '');
    setFormStatus(shift.status);
    setFormNotes(shift.notes ?? '');
    setModalOpen(true);
  }

  function resetTemplateForm() {
    setEditingTemplate(null);
    setTplName('');
    setTplStart('11:00');
    setTplEnd('15:00');
    setTplBreakMode('30');
    setTplBreak('30');
    setTplLabel('Open');
    setTplPosition('Kitchen');
    setTplNotes('');
  }

  function startEditTemplate(tpl: ShiftTemplateRecord) {
    setEditingTemplate(tpl);
    setTplName(tpl.name);
    setTplStart(tpl.start_time);
    setTplEnd(tpl.end_time);
    const bStr = String(tpl.break_minutes);
    if (bStr === '0' || bStr === '5' || bStr === '30') {
      setTplBreakMode(bStr);
    } else {
      setTplBreakMode('custom');
    }
    setTplBreak(bStr);
    setTplLabel(tpl.label ?? '');
    setTplPosition(tpl.position ?? '');
    setTplNotes(tpl.notes ?? '');
    setTplErrors({});
  }

  async function handleSaveTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errs: FieldErrors = {};
    if (!tplName.trim()) {
      errs.name = t.validation.required;
    } else if (tplName.trim().length < 2) {
      errs.name = t.validation.minLength.replace('{min}', '2');
    } else if (tplName.trim().length > 100) {
      errs.name = t.validation.maxLength.replace('{max}', '100');
    }
    if (!isValidTimeHHMM(tplStart)) {
      errs.start_time = t.validation.invalidTime;
    }
    if (!isValidTimeHHMM(tplEnd)) {
      errs.end_time = t.validation.invalidTime;
    } else if (tplEnd === tplStart) {
      errs.end_time = t.validation.endSameAsStart;
    }
    if (!isValidInteger(tplBreak || '0', 0, 480)) {
      errs.break_minutes = t.validation.invalidIntegerRange
        .replace('{min}', '0')
        .replace('{max}', '480');
    } else if (isValidTimeHHMM(tplStart) && isValidTimeHHMM(tplEnd) && tplEnd !== tplStart) {
      const dur = calcShiftDurationMinutes(tplStart, tplEnd);
      if (Number(tplBreak || '0') >= dur) {
        errs.break_minutes = t.validation.breakExceedsDuration;
      }
    }
    if (Object.keys(errs).length > 0) {
      setTplErrors(errs);
      return;
    }
    setTplErrors({});

    setSavingTpl(true);
    try {
      const payload = {
        shop_id: isSuperAdmin ? shopIdParam : undefined,
        name: tplName.trim(),
        start_time: tplStart,
        end_time: tplEnd,
        break_minutes: Math.max(0, Number(tplBreak) || 0),
        label: tplLabel.trim() || null,
        position: tplPosition.trim() || null,
        notes: tplNotes.trim() || null,
      };
      if (editingTemplate) {
        await shiftTemplatesApi.update(editingTemplate.id, payload);
      } else {
        await shiftTemplatesApi.create(payload);
      }
      toast.success(t.teamPlanning.templateSavedSuccess);
      resetTemplateForm();
      const tplRes = await shiftTemplatesApi.list(shopIdParam);
      setTemplates(tplRes.data);
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setTplErrors(apiErrs);
      }
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setSavingTpl(false);
    }
  }

  async function confirmDeleteTemplate() {
    if (!pendingDeleteTemplate) return;
    setDeletingTpl(true);
    try {
      await shiftTemplatesApi.remove(pendingDeleteTemplate.id);
      toast.success(t.teamPlanning.templateDeletedSuccess);
      if (editingTemplate?.id === pendingDeleteTemplate.id) {
        resetTemplateForm();
      }
      setPendingDeleteTemplate(null);
      const tplRes = await shiftTemplatesApi.list(shopIdParam);
      setTemplates(tplRes.data);
    } catch (err) {
      setPendingDeleteTemplate(null);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setDeletingTpl(false);
    }
  }

  async function handleSaveShift(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errs: FieldErrors = {};
    if (!formUserId) {
      errs.user_id = t.validation.required;
    }
    if (!formDate) {
      errs.date = t.validation.required;
    } else if (todayLocalKey && formDate < todayLocalKey) {
      errs.date = t.teamPlanning.pastDateError;
    }
    if (!isValidTimeHHMM(formStart)) {
      errs.start_time = t.validation.invalidTime;
    }
    if (!isValidTimeHHMM(formEnd)) {
      errs.end_time = t.validation.invalidTime;
    } else if (formEnd === formStart) {
      errs.end_time = t.validation.endSameAsStart;
    }
    if (!isValidInteger(formBreak || '0', 0, 480)) {
      errs.break_minutes = t.validation.invalidIntegerRange
        .replace('{min}', '0')
        .replace('{max}', '480');
    }
    if (formNotes.trim().length > 500) {
      errs.notes = t.validation.maxLength.replace('{max}', '500');
    }

    if (Object.keys(errs).length > 0) {
      setShiftErrors(errs);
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
      setShiftErrors({ end_time: t.teamPlanning.timeValidationError });
      return;
    }
    if (grossMinutes > 840) {
      setShiftErrors({ end_time: t.teamPlanning.maxDurationError });
      return;
    }
    if (breakMins >= grossMinutes) {
      setShiftErrors({ break_minutes: t.teamPlanning.breakDurationError });
      return;
    }
    setShiftErrors({});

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

      const targetUserId =
        formUserId === OPEN_SHIFT_VALUE || !formUserId ? null : Number(formUserId);

      const res = editingShift
        ? await shiftsApi.update(editingShift.id, {
            ...payload,
            user_id: targetUserId,
          })
        : await shiftsApi.create({
            ...payload,
            shop_id: isSuperAdmin ? shopIdParam : undefined,
            user_id: targetUserId,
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
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setShiftErrors(apiErrs);
      }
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

  const copySourceWeekOptions = React.useMemo(() => {
    if (!weekMonday) return [];
    const fmt = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
    return Array.from({ length: 8 }, (_, idx) => {
      const weeksBack = idx + 1;
      const srcMon = addDaysUtc(weekMonday, -7 * weeksBack);
      const srcSun = addDaysUtc(srcMon, 6);
      const code = toIsoWeek(srcMon);
      const weekNum = code.split('-W')[1];
      return {
        value: code,
        label: `${t.teamPlanning.weekPrefix} ${weekNum} (${fmt.format(srcMon)} – ${fmt.format(srcSun)})`,
      };
    });
  }, [weekMonday, locale, t.teamPlanning.weekPrefix]);

  const copyScopeOptions = React.useMemo(
    () => [
      { value: 'all', label: t.teamPlanning.copyScopeAll },
      ...(canManageOpen
        ? [{ value: 'open', label: t.teamPlanning.copyScopeOpenOnly }]
        : []),
      ...displayEmployees.map((e) => ({
        value: String(e.id),
        label: e.name,
      })),
    ],
    [
      canManageOpen,
      displayEmployees,
      t.teamPlanning.copyScopeAll,
      t.teamPlanning.copyScopeOpenOnly,
    ]
  );

  function openCopyWeekModal() {
    if (!weekMonday) return;
    setCopySourceWeek(toIsoWeek(addDaysUtc(weekMonday, -7)));
    setCopyScope('all');
    setConfirmCopyOpen(true);
  }

  async function confirmCopyWeek() {
    if (!weekMonday || !isoWeek) return;
    const sourceWeek = copySourceWeek || toIsoWeek(addDaysUtc(weekMonday, -7));
    setCopying(true);
    try {
      const res = await shiftsApi.copyWeek({
        shop_id: isSuperAdmin ? shopIdParam : undefined,
        source_week: sourceWeek,
        target_week: isoWeek,
        open_only: copyScope === 'open' ? true : undefined,
        user_id:
          copyScope !== 'all' && copyScope !== 'open' ? Number(copyScope) : undefined,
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
    () => [
      ...(canManageOpen
        ? [{ value: OPEN_SHIFT_VALUE, label: t.teamPlanning.openShiftOption }]
        : []),
      ...employees.map((e) => ({
        value: String(e.id),
        label: e.name,
      })),
    ],
    [canManageOpen, employees, t.teamPlanning.openShiftOption]
  );

  const templateOptions = React.useMemo(
    () =>
      templates.map((tpl) => ({
        value: String(tpl.id),
        label: `${tpl.name} (${tpl.start_time}–${tpl.end_time})`,
        description: [tpl.label, tpl.position, `${tpl.break_minutes}m`]
          .filter(Boolean)
          .join(' • '),
      })),
    [templates]
  );

  const statusOptions = React.useMemo(
    () => [
      { value: 'draft', label: t.teamPlanning.statusDraft },
      { value: 'published', label: t.teamPlanning.statusPublished },
    ],
    [t.teamPlanning.statusDraft, t.teamPlanning.statusPublished]
  );

  const translateShiftMeta = React.useCallback(
    (value: string | null | undefined): string => {
      if (!value) return '';
      if (value === 'Open') return t.teamPlanning.labelOpen;
      if (value === 'Close') return t.teamPlanning.labelClose;
      if (value === 'Extra') return t.teamPlanning.labelExtra;
      if (value === 'Kitchen') return t.teamPlanning.positionKitchen;
      if (value === 'Cashier') return t.teamPlanning.positionCashier;
      if (value === 'Service') return t.teamPlanning.positionService;
      return value;
    },
    [
      t.teamPlanning.labelOpen,
      t.teamPlanning.labelClose,
      t.teamPlanning.labelExtra,
      t.teamPlanning.positionKitchen,
      t.teamPlanning.positionCashier,
      t.teamPlanning.positionService,
    ]
  );

  const formatShortMonthLabel = React.useCallback(
    (monthKey: string) => {
      const [y, m] = monthKey.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1, 15));
      const raw = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        month: 'short',
        timeZone: 'UTC',
      }).format(d);
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    },
    [locale]
  );

  const labelOptions = React.useMemo(() => {
    const base = [
      { value: 'Open', label: t.teamPlanning.labelOpen },
      { value: 'Close', label: t.teamPlanning.labelClose },
      { value: 'Extra', label: t.teamPlanning.labelExtra },
    ];
    if (formLabel && !base.some((o) => o.value === formLabel)) {
      return [...base, { value: formLabel, label: formLabel }];
    }
    return base;
  }, [formLabel, t.teamPlanning.labelOpen, t.teamPlanning.labelClose, t.teamPlanning.labelExtra]);

  const positionOptions = React.useMemo(() => {
    const base = [
      { value: 'Kitchen', label: t.teamPlanning.positionKitchen },
      { value: 'Cashier', label: t.teamPlanning.positionCashier },
      { value: 'Service', label: t.teamPlanning.positionService },
    ];
    if (formPosition && !base.some((o) => o.value === formPosition)) {
      return [...base, { value: formPosition, label: formPosition }];
    }
    return base;
  }, [
    formPosition,
    t.teamPlanning.positionKitchen,
    t.teamPlanning.positionCashier,
    t.teamPlanning.positionService,
  ]);

  const breakOptions = React.useMemo(
    () => [
      { value: '0', label: '0 mins' },
      { value: '5', label: '5 mins' },
      { value: '30', label: '30 mins' },
      { value: 'custom', label: t.teamPlanning.breakCustom },
    ],
    [t.teamPlanning.breakCustom]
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
              onClick={() => {
                resetTemplateForm();
                setTemplatesModalOpen(true);
              }}
              disabled={loading}
            >
              <LayoutTemplate className="w-4 h-4" aria-hidden="true" />
              <span>{t.teamPlanning.templatesButton}</span>
            </Button>
          ) : null}

          {canCreate ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              pill={false}
              onClick={openCopyWeekModal}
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
              disabled={loading}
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
        <div className="rounded-[14px] bg-secondary text-on-secondary p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-secondary/75">
            {t.teamPlanning.statTotalShifts}
          </span>
          <span className="text-headline-md tabular-nums">{stats.total}</span>
        </div>
        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.teamPlanning.statDraft}
          </span>
          <span className="text-headline-md tabular-nums text-primary">
            {stats.drafts}
          </span>
        </div>
        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.teamPlanning.statPublished}
          </span>
          <span className="text-headline-md tabular-nums text-success">
            {stats.published}
          </span>
        </div>
        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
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
      <div className="hidden lg:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full border-collapse text-left min-w-[980px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="sticky left-0 z-20 bg-surface px-gutter-md py-gutter-sm font-medium w-[190px] min-w-[190px] shadow-[1px_0_0_0_var(--color-outline-variant)]">
                {t.teamPlanning.colEmployee}
              </th>
              {weekDays.map((day) => (
                <th
                  key={day.dateKey}
                  className={cn(
                    'px-2 py-gutter-sm font-medium text-center border-l border-outline-variant',
                    day.isMonthStart && 'border-l-2 border-l-primary'
                  )}
                >
                  <div className="flex flex-col items-center gap-0.5">
                    {day.isMonthStart ? (
                      <span className="text-[10px] leading-none font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-primary/15 text-primary">
                        {day.shortMonth}
                      </span>
                    ) : null}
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
            ) : (
              <>
                {/* Pinned Open Shifts Row (permission-gated: open_shifts.manage) */}
                {canManageOpen ? (
                <tr className="border-b border-outline-variant align-top bg-primary/5">
                  <td className="sticky left-0 z-10 bg-surface px-gutter-md py-3 shadow-[1px_0_0_0_var(--color-outline-variant)]">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-primary/15 text-primary shrink-0">
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <Typography variant="label-md" as="span" className="truncate font-semibold text-primary">
                        {t.teamPlanning.openShiftRowLabel}
                      </Typography>
                    </div>
                  </td>

                  {weekDays.map((day) => {
                    const isPastDay = Boolean(todayLocalKey) && day.dateKey < todayLocalKey;
                    const cellKey = `open|${day.dateKey}`;
                    const isDropTarget = dragOverCellKey === cellKey && !isPastDay;
                    const cellOpenShifts = openShiftsByDay.get(day.dateKey) ?? [];
                    return (
                      <td
                        key={`open-${day.dateKey}`}
                        onDragOver={(e) => {
                          if (!isPastDay && draggingShiftId !== null) {
                            e.preventDefault();
                            if (dragOverCellKey !== cellKey) setDragOverCellKey(cellKey);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverCellKey === cellKey) setDragOverCellKey(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          void handleDropShift(null, day.dateKey);
                        }}
                        className={cn(
                          'p-1.5 border-l border-outline-variant min-w-[110px] transition-colors',
                          day.isMonthStart && 'border-l-2 border-l-primary',
                          isDropTarget && 'bg-primary/15 ring-2 ring-inset ring-primary/70'
                        )}
                      >
                        <div className="flex flex-col gap-1.5">
                          {cellOpenShifts.map((s) => {
                            const canDrag =
                              canEdit &&
                              s.status === 'draft' &&
                              !s.has_time_entries &&
                              !isPastDay;
                            return (
                            <div
                              key={s.id}
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', String(s.id));
                                setDraggingShiftId(s.id);
                              }}
                              onDragEnd={() => {
                                setDraggingShiftId(null);
                                setDragOverCellKey(null);
                              }}
                              className={cn(
                                'group rounded-[10px] p-2 text-left transition-all border border-dashed',
                                s.status === 'published'
                                  ? 'bg-primary/15 text-on-surface border-primary'
                                  : 'bg-surface text-on-surface border-outline',
                                canDrag && 'cursor-grab active:cursor-grabbing',
                                draggingShiftId === s.id && 'opacity-40 scale-95'
                              )}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-label-sm tabular-nums font-semibold">
                                  {getLocalTimeHHMM(s.start_at, tz)}–
                                  {getLocalTimeHHMM(s.end_at, tz)}
                                </span>
                                <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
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
                                      className="p-0.5 rounded text-error hover:opacity-70 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                              <div className="text-[11px] text-on-surface-variant truncate">
                                {[translateShiftMeta(s.position), translateShiftMeta(s.label)]
                                  .filter(Boolean)
                                  .join(' • ') || t.teamPlanning.openShiftBadge}
                              </div>
                              <div className="text-[10px] font-medium text-primary mt-0.5">
                                {s.status === 'published'
                                  ? t.teamPlanning.statusPublished
                                  : t.teamPlanning.statusDraft}
                              </div>
                            </div>
                            );
                          })}

                          {canCreate && !isPastDay ? (
                            <button
                              type="button"
                              onClick={() => openCreateModal(null, day.dateKey)}
                              aria-label={`${t.teamPlanning.openShiftRowLabel} — ${day.dateKey}`}
                              className="w-full py-1.5 rounded-[8px] border border-dashed border-primary/50 text-primary hover:bg-primary/10 transition-colors flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    );
                  })}

                  <td className="sticky right-0 z-10 bg-surface px-gutter-md py-3 text-right tabular-nums shadow-[-1px_0_0_0_var(--color-outline-variant)]">
                    <div className="flex flex-col items-end leading-tight gap-0.5">
                      <span className="font-semibold text-label-md">
                        {formatHours(
                          openShifts.reduce((acc, s) => acc + s.duration_minutes, 0)
                        )}
                      </span>
                      {monthlySummaries.map((ms) => (
                        <span
                          key={ms.month}
                          className="text-[11px] text-on-surface-variant whitespace-nowrap"
                        >
                          {formatShortMonthLabel(ms.month)}: {formatHours(ms.openTotal)}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
                ) : null}

                {displayEmployees.length === 0 ? (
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
                      const cellKey = `${emp.id}|${day.dateKey}`;
                      const isDropTarget = dragOverCellKey === cellKey && !isPastDay;
                      const cellShifts =
                        shiftsByUserDay.get(`${emp.id}|${day.dateKey}`) ?? [];
                      return (
                        <td
                          key={day.dateKey}
                          onDragOver={(e) => {
                            if (!isPastDay && draggingShiftId !== null) {
                              e.preventDefault();
                              if (dragOverCellKey !== cellKey) setDragOverCellKey(cellKey);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverCellKey === cellKey) setDragOverCellKey(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropShift(emp.id, day.dateKey);
                          }}
                          className={cn(
                            'p-1.5 border-l border-outline-variant min-w-[110px] transition-colors',
                            day.isMonthStart && 'border-l-2 border-l-primary',
                            isDropTarget && 'bg-primary/15 ring-2 ring-inset ring-primary/70'
                          )}
                        >
                          <div className="flex flex-col gap-1.5">
                            {cellShifts.map((s) => {
                              const canDrag =
                                canEdit &&
                                s.status === 'draft' &&
                                !s.has_time_entries &&
                                !isPastDay;
                              return (
                              <div
                                key={s.id}
                                draggable={canDrag}
                                onDragStart={(e) => {
                                  if (!canDrag) return;
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', String(s.id));
                                  setDraggingShiftId(s.id);
                                }}
                                onDragEnd={() => {
                                  setDraggingShiftId(null);
                                  setDragOverCellKey(null);
                                }}
                                className={cn(
                                  'group rounded-[10px] p-2 text-left transition-all border',
                                  s.status === 'published'
                                    ? 'bg-secondary text-on-secondary border-secondary'
                                    : 'bg-surface-container text-on-surface border-dashed border-outline',
                                  canDrag && 'cursor-grab active:cursor-grabbing',
                                  draggingShiftId === s.id && 'opacity-40 scale-95'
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
                                        title={t.teamPlanning.lockedShiftTooltip}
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
                                    {[translateShiftMeta(s.label), translateShiftMeta(s.position)]
                                      .filter(Boolean)
                                      .join(' • ')}
                                  </div>
                                ) : null}
                              </div>
                              );
                            })}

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
                      <div className="flex flex-col items-end leading-tight tabular-nums gap-0.5">
                        <Typography variant="label-md" as="span" className="font-semibold">
                          {formatHours(empTotalMins)}
                        </Typography>
                        {monthlySummaries.map((ms) => (
                          <span
                            key={ms.month}
                            className="text-[11px] text-on-surface-variant whitespace-nowrap"
                          >
                            {formatShortMonthLabel(ms.month)}:{' '}
                            {formatHours(ms.totals[String(emp.id)] ?? 0)}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })
                )}
              </>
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
            <Card key={day.dateKey} className="p-gutter-md rounded-[14px] gap-gutter-sm">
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
                          name={s.user?.name ?? t.teamPlanning.openShiftBadge}
                          size="sm"
                          tone="primary"
                        />
                        <div className="flex flex-col min-w-0">
                          <Typography variant="label-md" as="span" className="truncate">
                            {s.user_id === null
                              ? t.teamPlanning.openShiftRowLabel
                              : (s.user?.name ?? `#${s.user_id}`)}
                          </Typography>
                          <span className="text-body-sm text-on-surface-variant tabular-nums">
                            {getLocalTimeHHMM(s.start_at, tz)}–
                            {getLocalTimeHHMM(s.end_at, tz)}
                            {s.position ? ` • ${translateShiftMeta(s.position)}` : ''}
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
                            title={t.teamPlanning.lockedShiftTooltip}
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
          <Card className="w-full max-w-[520px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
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

            <form onSubmit={handleSaveShift} noValidate className="flex flex-col gap-gutter-md">
              {!editingShift && templateOptions.length > 0 ? (
                <SelectDropdown
                  id="shift-template"
                  label={t.teamPlanning.templateSelectLabel}
                  placeholder={t.teamPlanning.templateSelectPlaceholder}
                  options={templateOptions}
                  value={selectedTemplateId}
                  onChange={applyTemplate}
                />
              ) : null}

              <SelectDropdown
                id="shift-employee"
                label={t.teamPlanning.employeeLabel}
                placeholder={t.teamPlanning.employeePlaceholder}
                options={employeeOptions}
                value={formUserId}
                error={shiftErrors.user_id}
                onChange={(val) => {
                  setFormUserId(val);
                  clearShiftError('user_id');
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <DatePicker
                  id="shift-date"
                  label={t.teamPlanning.dateLabel}
                  locale={locale}
                  required
                  value={formDate}
                  error={shiftErrors.date}
                  onChange={(val) => {
                    setFormDate(val);
                    clearShiftError('date');
                  }}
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <FormField
                  id="shift-start"
                  type="time"
                  label={t.teamPlanning.startTimeLabel}
                  required
                  pill={false}
                  value={formStart}
                  error={shiftErrors.start_time}
                  onChange={(e) => {
                    setFormStart(e.target.value);
                    clearShiftError('start_time');
                  }}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <FormField
                  id="shift-end"
                  type="time"
                  label={t.teamPlanning.endTimeLabel}
                  required
                  pill={false}
                  value={formEnd}
                  error={shiftErrors.end_time}
                  onChange={(e) => {
                    setFormEnd(e.target.value);
                    clearShiftError('end_time');
                  }}
                  className="min-h-[46px] text-body-md bg-surface"
                />
                <SelectDropdown
                  id="shift-break"
                  label={t.teamPlanning.breakLabel}
                  options={breakOptions}
                  value={formBreakMode}
                  error={formBreakMode !== 'custom' ? shiftErrors.break_minutes : undefined}
                  onChange={(val) => {
                    clearShiftError('break_minutes');
                    if (val === '0' || val === '5' || val === '30') {
                      setFormBreakMode(val);
                      setFormBreak(val);
                    } else {
                      setFormBreakMode('custom');
                    }
                  }}
                />
              </div>

              {formBreakMode === 'custom' ? (
                <FormField
                  id="shift-break-custom"
                  type="number"
                  min="0"
                  max="480"
                  label={t.teamPlanning.breakCustomLabel}
                  pill={false}
                  value={formBreak}
                  error={shiftErrors.break_minutes}
                  onChange={(e) => {
                    setFormBreak(e.target.value);
                    clearShiftError('break_minutes');
                  }}
                  className="min-h-[46px] text-body-md bg-surface max-w-[200px]"
                />
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <SelectDropdown
                  id="shift-label"
                  label={t.teamPlanning.labelField}
                  placeholder={t.teamPlanning.labelPlaceholder}
                  options={labelOptions}
                  value={formLabel}
                  onChange={(val) => setFormLabel(val)}
                />
                <SelectDropdown
                  id="shift-position"
                  label={t.teamPlanning.positionField}
                  placeholder={t.teamPlanning.positionPlaceholder}
                  options={positionOptions}
                  value={formPosition}
                  onChange={(val) => setFormPosition(val)}
                />
              </div>

              <FormField
                id="shift-notes"
                label={t.teamPlanning.notesLabel}
                placeholder={t.teamPlanning.notesPlaceholder}
                pill={false}
                value={formNotes}
                error={shiftErrors.notes}
                onChange={(e) => {
                  setFormNotes(e.target.value);
                  clearShiftError('notes');
                }}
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

      {/* Shift Templates Modal */}
      {templatesModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[600px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="headline-sm" as="h2">
                {t.teamPlanning.templatesModalTitle}
              </Typography>
              <button
                type="button"
                onClick={() => setTemplatesModalOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveTemplate}
              noValidate
              className="flex flex-col gap-gutter-sm p-gutter-md rounded-[12px] border border-outline-variant bg-surface-container/40"
            >
              <FormField
                id="tpl-name"
                label={t.teamPlanning.templateNameLabel}
                placeholder={t.teamPlanning.templateNamePlaceholder}
                required
                pill={false}
                value={tplName}
                error={tplErrors.name}
                onChange={(e) => {
                  setTplName(e.target.value);
                  clearTplError('name');
                }}
                className="min-h-[42px] text-body-md bg-surface"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <FormField
                  id="tpl-start"
                  type="time"
                  label={t.teamPlanning.startTimeLabel}
                  required
                  pill={false}
                  value={tplStart}
                  error={tplErrors.start_time}
                  onChange={(e) => {
                    setTplStart(e.target.value);
                    clearTplError('start_time');
                  }}
                  className="min-h-[42px] text-body-md bg-surface"
                />
                <FormField
                  id="tpl-end"
                  type="time"
                  label={t.teamPlanning.endTimeLabel}
                  required
                  pill={false}
                  value={tplEnd}
                  error={tplErrors.end_time}
                  onChange={(e) => {
                    setTplEnd(e.target.value);
                    clearTplError('end_time');
                  }}
                  className="min-h-[42px] text-body-md bg-surface"
                />
                <SelectDropdown
                  id="tpl-break"
                  label={t.teamPlanning.breakLabel}
                  options={breakOptions}
                  value={tplBreakMode}
                  error={tplBreakMode !== 'custom' ? tplErrors.break_minutes : undefined}
                  onChange={(val) => {
                    clearTplError('break_minutes');
                    if (val === '0' || val === '5' || val === '30') {
                      setTplBreakMode(val);
                      setTplBreak(val);
                    } else {
                      setTplBreakMode('custom');
                    }
                  }}
                />
              </div>

              {tplBreakMode === 'custom' ? (
                <FormField
                  id="tpl-break-custom"
                  type="number"
                  min="0"
                  max="480"
                  label={t.teamPlanning.breakCustomLabel}
                  pill={false}
                  value={tplBreak}
                  error={tplErrors.break_minutes}
                  onChange={(e) => {
                    setTplBreak(e.target.value);
                    clearTplError('break_minutes');
                  }}
                  className="min-h-[42px] text-body-md bg-surface max-w-[180px]"
                />
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <SelectDropdown
                  id="tpl-label"
                  label={t.teamPlanning.labelField}
                  placeholder={t.teamPlanning.labelPlaceholder}
                  options={labelOptions}
                  value={tplLabel}
                  onChange={setTplLabel}
                />
                <SelectDropdown
                  id="tpl-position"
                  label={t.teamPlanning.positionField}
                  placeholder={t.teamPlanning.positionPlaceholder}
                  options={positionOptions}
                  value={tplPosition}
                  onChange={setTplPosition}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                {editingTemplate ? (
                  <Button
                    type="button"
                    variant="tertiary"
                    pill={false}
                    onClick={resetTemplateForm}
                  >
                    {t.teamPlanning.cancelButton}
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  pill={false}
                  disabled={savingTpl}
                >
                  {savingTpl
                    ? t.teamPlanning.savingButton
                    : editingTemplate
                      ? t.teamPlanning.templateSaveButton
                      : t.teamPlanning.templateCreateButton}
                </Button>
              </div>
            </form>

            {templates.length === 0 ? (
              <Typography variant="body-sm" className="text-center py-4">
                {t.teamPlanning.templatesEmpty}
              </Typography>
            ) : (
              <div className="flex flex-col gap-2">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-[14px] border border-outline-variant bg-surface"
                  >
                    <div className="min-w-0">
                      <div className="text-label-md font-semibold text-on-surface truncate">
                        {tpl.name}
                      </div>
                      <div className="text-body-sm text-on-surface-variant tabular-nums">
                        {tpl.start_time}–{tpl.end_time}
                        {` • ${tpl.break_minutes}m`}
                        {tpl.position ? ` • ${tpl.position}` : ''}
                        {tpl.label ? ` • ${tpl.label}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => startEditTemplate(tpl)}
                          aria-label={t.teamPlanning.templateSaveButton}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant hover:bg-surface-container cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteTemplate(tpl)}
                          aria-label={t.teamPlanning.deleteButton}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-outline-variant text-error hover:bg-error-container cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* Centralized Confirm Modals */}
      <ConfirmModal
        open={Boolean(pendingDeleteTemplate)}
        title={t.teamPlanning.templateDeleteConfirmTitle}
        description={`${t.teamPlanning.templateDeleteConfirmDesc} ${pendingDeleteTemplate?.name ?? ''}`}
        confirmLabel={deletingTpl ? t.users.deletingButton : t.teamPlanning.deleteButton}
        cancelLabel={t.teamPlanning.cancelButton}
        loading={deletingTpl}
        tone="danger"
        onConfirm={confirmDeleteTemplate}
        onCancel={() => setPendingDeleteTemplate(null)}
      />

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

      {/* Copy Week Modal (Source Week Picker + Employee / Open Shifts Filter) */}
      {confirmCopyOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[460px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="headline-sm" as="h2">
                {t.teamPlanning.confirmCopyTitle}
              </Typography>
              <button
                type="button"
                onClick={() => setConfirmCopyOpen(false)}
                aria-label={t.teamPlanning.cancelButton}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-[12px] bg-surface-container px-3.5 py-2.5 text-body-sm text-on-surface-variant">
              {t.teamPlanning.copyTargetHint}{' '}
              <strong className="text-on-surface">
                {weekNumberLabel} ({weekRangeLabel})
              </strong>
            </div>

            <SelectDropdown
              id="copy-source-week"
              label={t.teamPlanning.copySourceWeekLabel}
              options={copySourceWeekOptions}
              value={copySourceWeek}
              onChange={(val) => setCopySourceWeek(val)}
            />

            <SelectDropdown
              id="copy-scope"
              label={t.teamPlanning.copyScopeLabel}
              options={copyScopeOptions}
              value={copyScope}
              onChange={(val) => setCopyScope(val)}
            />

            <Typography variant="body-sm" className="text-on-surface-variant">
              {t.teamPlanning.confirmCopyDesc}
            </Typography>

            <div className="flex items-center justify-end gap-gutter-sm pt-1">
              <Button
                type="button"
                variant="tertiary"
                pill={false}
                onClick={() => setConfirmCopyOpen(false)}
              >
                {t.teamPlanning.cancelButton}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                pill={false}
                disabled={copying || !copySourceWeek}
                onClick={confirmCopyWeek}
              >
                {copying ? t.teamPlanning.savingButton : t.teamPlanning.confirmCopyButton}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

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
