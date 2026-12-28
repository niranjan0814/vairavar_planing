'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Typography } from '@/components/atoms';
import {
  DayScheduleCard,
  WeekNavigator,
  type DayShiftRow,
} from '@/components/molecules';
import { StaffShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  authApi,
  shiftsApi,
  type AuthUser,
  type MyShiftsResponse,
} from '@/lib/api';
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
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [data, setData] = React.useState<MyShiftsResponse | null>(null);
  const [todayKey, setTodayKey] = React.useState<string>('');
  const [weekParam, setWeekParam] = React.useState<string | undefined>(undefined);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;

    Promise.all([authApi.me(), shiftsApi.my(weekParam)])
      .then(([meRes, shiftRes]) => {
        if (!active) return;
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        setData(shiftRes);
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
      )}
    </StaffShell>
  );
}
