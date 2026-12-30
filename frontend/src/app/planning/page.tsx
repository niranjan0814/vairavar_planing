'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { Badge, Button, Card, Typography, useToast } from '@/components/atoms';
import {
  ConfirmModal,
  DayScheduleCard,
  WeekNavigator,
  type DayShiftRow,
} from '@/components/molecules';
import { StaffShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  shiftsApi,
  type AuthUser,
  type MyShiftsResponse,
  type ShiftRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import {
  formatDayHeading,
  formatMinutes,
  formatTimeInTz,
  formatWeekRange,
  getLocalDateKey,
  getTodayKey,
  getWeekDays,
  shiftIsoWeek,
} from '@/lib/time';

export default function PlanningPage() {
  const { locale, setLocale, t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [data, setData] = React.useState<MyShiftsResponse | null>(null);
  const [openShifts, setOpenShifts] = React.useState<ShiftRecord[]>([]);
  const [todayKey, setTodayKey] = React.useState<string>('');
  const [weekParam, setWeekParam] = React.useState<string | undefined>(undefined);
  const [loading, setLoading] = React.useState(true);
  const [pendingClaim, setPendingClaim] = React.useState<ShiftRecord | null>(null);
  const [claiming, setClaiming] = React.useState(false);

  const loadPlanning = React.useCallback(async (targetWeek?: string, canClaim?: boolean) => {
    const [shiftRes, openRes] = await Promise.all([
      shiftsApi.my(targetWeek),
      canClaim
        ? shiftsApi.open(targetWeek).catch(() => ({ timezone: 'Europe/Paris', data: [] }))
        : Promise.resolve({ timezone: 'Europe/Paris', data: [] }),
    ]);
    setData(shiftRes);
    setOpenShifts(openRes.data);
    return shiftRes;
  }, []);

  React.useEffect(() => {
    let active = true;

    Promise.all([authApi.me(), shiftsApi.my(weekParam)])
      .then(async ([meRes, shiftRes]) => {
        if (!active) return;
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        setData(shiftRes);
        if (hasPermission(meRes.user, 'open_shifts.claim')) {
          const openRes = await shiftsApi
            .open(weekParam)
            .catch(() => ({ timezone: 'Europe/Paris', data: [] }));
          if (!active) return;
          setOpenShifts(openRes.data);
        } else {
          setOpenShifts([]);
        }
        setTodayKey(getTodayKey(shiftRes.timezone || meRes.user.shop?.timezone || 'Europe/Paris'));
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          router.replace('/login');
        }
      });

    return () => {
      active = false;
    };
  }, [router, setLocale, weekParam]);

  async function confirmClaimShift() {
    if (!pendingClaim) return;
    setClaiming(true);
    try {
      const res = await shiftsApi.claim(pendingClaim.id);
      toast.success(t.teamPlanning.claimSuccess);
      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        for (const w of res.warnings) {
          toast.warning(w.message, 7000);
        }
      }
      setPendingClaim(null);
      await loadPlanning(weekParam, hasPermission(user, 'open_shifts.claim'));
    } catch (err) {
      setPendingClaim(null);
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
      await loadPlanning(weekParam, hasPermission(user, 'open_shifts.claim'));
    } finally {
      setClaiming(false);
    }
  }

  const timeZone = data?.timezone ?? user?.shop?.timezone ?? 'Europe/Paris';
  const shopName = user?.shop?.name ?? t.auth.allShopsLabel;

  const shiftsByDay = React.useMemo(() => {
    const map = new Map<string, { rows: DayShiftRow[]; minutes: number }>();
    for (const shift of data?.shifts ?? []) {
      const key = getLocalDateKey(shift.start_at, timeZone);
      const entry = map.get(key) ?? { rows: [], minutes: 0 };
      entry.rows.push({
        id: shift.id,
        timeRange: `${formatTimeInTz(shift.start_at, timeZone)} – ${formatTimeInTz(shift.end_at, timeZone)}`,
        position: shift.position || shift.label || t.planning.positionFallback,
      });
      entry.minutes += shift.duration_minutes;
      map.set(key, entry);
    }
    return map;
  }, [data?.shifts, timeZone, t.planning.positionFallback]);

  const weekDays = data?.week_start ? getWeekDays(data.week_start) : [];

  function handleChangeWeek(delta: number) {
    if (!data?.week) return;
    setLoading(true);
    setWeekParam(shiftIsoWeek(data.week, delta));
  }

  return (
    <StaffShell
      shopName={user ? shopName : '…'}
      userName={user?.name ?? ''}
      user={user}
      onAvatarClick={() => router.push('/profil')}
    >
      <div className="flex items-center justify-between gap-gutter-sm">
        <Typography variant="headline-lg" as="h1">
          {t.planning.title}
        </Typography>
        <Badge variant="neutral" className="tabular-nums">
          {formatMinutes(data?.total_minutes ?? 0)}
        </Badge>
      </div>

      {data?.week_start && data.week_end && data.week_number ? (
        <WeekNavigator
          rangeLabel={formatWeekRange(data.week_start, data.week_end, locale)}
          weekLabel={`${t.planning.weekPrefix} ${data.week_number}`}
          onPrev={() => handleChangeWeek(-1)}
          onNext={() => handleChangeWeek(1)}
        />
      ) : null}

      {loading ? (
        <Typography variant="body-md" className="text-center py-gutter-xl">
          {t.planning.loading}
        </Typography>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {openShifts.length > 0 ? (
            <Card className="p-gutter-md rounded-[14px] border border-dashed border-primary bg-primary/5 flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" aria-hidden="true" />
                  <Typography variant="label-lg" as="h2" className="font-semibold">
                    {t.teamPlanning.openShiftsStaffTitle}
                  </Typography>
                </div>
                <Badge variant="warning" className="tabular-nums">
                  {openShifts.length}
                </Badge>
              </div>

              <div className="flex flex-col gap-2">
                {openShifts.map((shift) => {
                  const dateKey = getLocalDateKey(shift.start_at, timeZone);
                  const range = `${formatTimeInTz(shift.start_at, timeZone)} – ${formatTimeInTz(shift.end_at, timeZone)}`;
                  return (
                    <div
                      key={shift.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-surface border border-outline-variant"
                    >
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-label-md font-semibold text-on-surface capitalize truncate">
                          {formatDayHeading(dateKey, locale)}
                        </span>
                        <span className="text-body-sm text-on-surface-variant tabular-nums">
                          {range} ({formatMinutes(shift.duration_minutes)})
                        </span>
                        {shift.position || shift.label ? (
                          <span className="text-body-sm text-on-surface-variant truncate">
                            {[shift.position, shift.label].filter(Boolean).join(' • ')}
                          </span>
                        ) : null}
                      </div>

                      {shift.has_conflict ? (
                        <Badge variant="error">{t.teamPlanning.conflictBadge}</Badge>
                      ) : (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          pill={false}
                          onClick={() => setPendingClaim(shift)}
                        >
                          {t.teamPlanning.claimButton}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}

          <div className="flex flex-col gap-gutter-sm">
            {weekDays.map((dayKey) => {
              const entry = shiftsByDay.get(dayKey);
              return (
                <DayScheduleCard
                  key={dayKey}
                  dayLabel={formatDayHeading(dayKey, locale)}
                  totalLabel={entry ? formatMinutes(entry.minutes) : undefined}
                  isToday={dayKey === todayKey}
                  todayBadgeLabel={t.planning.todayBadge}
                  restDayLabel={t.planning.restDay}
                  shifts={entry?.rows ?? []}
                />
              );
            })}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingClaim)}
        title={t.teamPlanning.claimConfirmTitle}
        description={
          pendingClaim
            ? `${t.teamPlanning.claimConfirmDesc} (${formatDayHeading(
                getLocalDateKey(pendingClaim.start_at, timeZone),
                locale
              )} · ${formatTimeInTz(pendingClaim.start_at, timeZone)} – ${formatTimeInTz(
                pendingClaim.end_at,
                timeZone
              )})`
            : t.teamPlanning.claimConfirmDesc
        }
        confirmLabel={claiming ? t.teamPlanning.savingButton : t.teamPlanning.claimButton}
        cancelLabel={t.teamPlanning.cancelButton}
        loading={claiming}
        tone="warning"
        onConfirm={confirmClaimShift}
        onCancel={() => setPendingClaim(null)}
      />
    </StaffShell>
  );
}
