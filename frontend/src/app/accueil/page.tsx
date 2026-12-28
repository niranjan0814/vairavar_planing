'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertBanner, Badge, Card, Typography } from '@/components/atoms';
import { StatCard, type ShiftItem } from '@/components/molecules';
import {
  ActiveClockCard,
  NextClockCard,
  TodayShiftsSection,
} from '@/components/organisms';
import { StaffShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  authApi,
  shiftsApi,
  timeEntriesApi,
  type AuthUser,
  type MyHoursResponse,
  type MyShiftsResponse,
} from '@/lib/api';
import { formatMinutes, formatTimeInTz } from '@/lib/time';

function formatTodayDate(locale: 'fr' | 'en', timeZone: string): string {
  const formatted = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date());

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export default function AccueilPage() {
  const { locale, setLocale, t } = useI18n();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shiftsData, setShiftsData] = React.useState<MyShiftsResponse | null>(null);
  const [hoursData, setHoursData] = React.useState<MyHoursResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;

    Promise.all([authApi.me(), shiftsApi.my(), timeEntriesApi.my()])
      .then(([meRes, shiftRes, hoursRes]) => {
        if (!active) return;
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        setShiftsData(shiftRes);
        setHoursData(hoursRes);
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
  }, [router, setLocale]);

  const timeZone = shiftsData?.timezone ?? user?.shop?.timezone ?? 'Europe/Paris';
  const firstName = user?.name.split(/\s+/)[0] ?? '';
  const shopName = user?.shop?.name ?? t.auth.allShopsLabel;
  const activeEntry = hoursData?.active_entry ?? null;

  const todayShifts: ShiftItem[] = (shiftsData?.today_shifts ?? []).map(
    (shift, idx) => ({
      id: String(shift.id),
      title: shift.label || t.planning.shiftFallbackTitle,
      startTime: formatTimeInTz(shift.start_at, timeZone),
      endTime: formatTimeInTz(shift.end_at, timeZone),
      position: shift.position || t.planning.positionFallback,
      duration: formatMinutes(shift.duration_minutes),
      isNext: idx === 0,
    })
  );

  const nextShift = shiftsData?.today_shifts?.[0] ?? null;

  return (
    <StaffShell
      shopName={loading ? '…' : shopName}
      userName={user?.name ?? ''}
      user={user}
      onAvatarClick={() => router.push('/profil')}
    >
      {loading ? (
        <Typography variant="body-md" className="text-center py-gutter-xl">
          {t.auth.loadingSession}
        </Typography>
      ) : user ? (
        <>
          <section className="flex flex-col gap-1">
            <Typography variant="label-md" as="p" className="text-on-surface-variant">
              {formatTodayDate(locale, timeZone)}
            </Typography>
            <div className="flex items-center justify-between gap-gutter-sm">
              <Typography variant="headline-lg" as="h1" className="truncate">
                {t.staff.greetingPrefix} {firstName}
              </Typography>
              <Badge variant={activeEntry ? 'success' : 'neutral'}>
                {activeEntry ? t.staff.onDuty : t.staff.offDuty}
              </Badge>
            </div>
          </section>

          {user.must_change_password ? (
            <AlertBanner variant="warning" message={t.auth.tempPasswordWarning} />
          ) : null}

          {activeEntry ? (
            <ActiveClockCard
              clockInAt={activeEntry.clock_in_at}
              timeZone={timeZone}
              subtitle={
                activeEntry.shift
                  ? [activeEntry.shift.label, activeEntry.shift.position]
                      .filter(Boolean)
                      .join(' • ')
                  : shopName
              }
              onClockOut={() => router.push('/scanner-qr')}
            />
          ) : nextShift ? (
            <NextClockCard
              timeRange={`${formatTimeInTz(nextShift.start_at, timeZone)} – ${formatTimeInTz(nextShift.end_at, timeZone)}`}
              subtitle={[
                nextShift.position || t.planning.positionFallback,
                nextShift.label || t.planning.shiftFallbackTitle,
              ].join(' • ')}
              onClockIn={() => router.push('/scanner-qr')}
            />
          ) : (
            <Card className="p-gutter-lg gap-1 rounded-[24px]">
              <Typography variant="title-md" as="h2">
                {t.planning.noShiftTodayTitle}
              </Typography>
              <Typography variant="body-sm">
                {t.planning.noShiftTodaySubtitle}
              </Typography>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-gutter-sm">
            <StatCard
              label={t.staff.hoursTodayLabel}
              value={formatMinutes(shiftsData?.today_minutes ?? 0)}
              subtitle={`${todayShifts.length} ${t.staff.plannedShiftsSuffix}`}
            />
            <StatCard
              label={t.staff.thisWeekLabel}
              value={formatMinutes(shiftsData?.total_minutes ?? 0)}
              subtitle={t.staff.validatedHours}
              subtitleTone="success"
            />
          </div>

          {todayShifts.length > 0 ? (
            <TodayShiftsSection shifts={todayShifts} />
          ) : null}
        </>
      ) : null}
    </StaffShell>
  );
}
