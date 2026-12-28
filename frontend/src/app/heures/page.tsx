'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Badge, Typography } from '@/components/atoms';
import { StaffShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  authApi,
  timeEntriesApi,
  type AuthUser,
  type MyHoursResponse,
  type TimeEntryRecord,
} from '@/lib/api';
import { formatDayHeading, formatMinutes, formatTimeInTz, getLocalDateKey } from '@/lib/time';

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr: string, locale: 'fr' | 'en'): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 15));
  const raw = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function HeuresPage() {
  const { locale, setLocale, t } = useI18n();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [data, setData] = React.useState<MyHoursResponse | null>(null);
  const [monthParam, setMonthParam] = React.useState<string | undefined>(undefined);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;

    Promise.all([authApi.me(), timeEntriesApi.my(monthParam)])
      .then(([meRes, hoursRes]) => {
        if (!active) return;
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        setData(hoursRes);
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
  }, [router, setLocale, monthParam]);

  const timeZone = data?.timezone ?? user?.shop?.timezone ?? 'Europe/Paris';
  const shopName = user?.shop?.name ?? t.auth.allShopsLabel;

  const groupedByDay = React.useMemo(() => {
    const map = new Map<
      string,
      { entries: TimeEntryRecord[]; totalMinutes: number; allApproved: boolean; hasPending: boolean }
    >();

    for (const entry of data?.entries ?? []) {
      const key = getLocalDateKey(entry.clock_in_at, timeZone);
      const group = map.get(key) ?? {
        entries: [],
        totalMinutes: 0,
        allApproved: true,
        hasPending: false,
      };
      group.entries.push(entry);
      group.totalMinutes += entry.duration_minutes;
      if (entry.status !== 'approved') group.allApproved = false;
      if (entry.status === 'pending' || !entry.clock_out_at) group.hasPending = true;
      map.set(key, group);
    }

    return Array.from(map.entries());
  }, [data?.entries, timeZone]);

  function handleChangeMonth(delta: number) {
    if (!data?.month) return;
    setLoading(true);
    setMonthParam(shiftMonth(data.month, delta));
  }

  return (
    <StaffShell
      shopName={user ? shopName : '…'}
      userName={user?.name ?? ''}
      user={user}
      onAvatarClick={() => router.push('/profil')}
    >
      <div className="flex flex-col gap-1">
        <Typography variant="headline-lg" as="h1">
          {t.hours.title}
        </Typography>
        <Typography variant="body-md">{t.hours.subtitle}</Typography>
      </div>

      {/* Dark Monthly Summary Card */}
      <section className="rounded-[24px] bg-secondary text-on-secondary p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleChangeMonth(-1)}
              aria-label="Mois précédent"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-on-secondary/10 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="text-label-md">
              {data?.month ? formatMonthLabel(data.month, locale) : '…'}
            </span>
            <button
              type="button"
              onClick={() => handleChangeMonth(1)}
              aria-label="Mois suivant"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-on-secondary/10 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <Badge variant="warning">{t.hours.monthlyTotalBadge}</Badge>
        </div>

        <div className="flex items-baseline justify-between gap-gutter-sm">
          <span className="text-headline-lg tabular-nums">
            {formatMinutes(data?.total_minutes ?? 0)}
          </span>
          <span className="text-body-sm text-on-secondary/75 tabular-nums">
            {data?.services_count ?? 0} {t.hours.servicesClockedSuffix}
          </span>
        </div>

        <div className="h-px bg-on-secondary/15" />

        <div className="grid grid-cols-2 gap-gutter-md">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-sm text-on-secondary/70">
              {t.hours.validatedLabel}
            </span>
            <span className="text-title-md tabular-nums">
              {formatMinutes(data?.validated_minutes ?? 0)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-body-sm text-on-secondary/70">
              {t.hours.pendingLabel}
            </span>
            <span className="text-title-md tabular-nums text-primary">
              {formatMinutes(data?.pending_minutes ?? 0)}
            </span>
          </div>
        </div>
      </section>

      {/* Daily Breakdown */}
      <section className="flex flex-col gap-gutter-sm">
        <Typography variant="headline-sm" as="h2">
          {t.hours.detailTitle}
        </Typography>

        {loading ? (
          <Typography variant="body-md" className="text-center py-gutter-lg">
            {t.hours.loading}
          </Typography>
        ) : groupedByDay.length === 0 ? (
          <div className="rounded-[20px] bg-surface border border-outline-variant p-gutter-lg text-center">
            <Typography variant="body-md">{t.hours.emptyMonth}</Typography>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {groupedByDay.map(([dayKey, group]) => {
              const ranges = group.entries
                .map((e) => {
                  const start = formatTimeInTz(e.clock_in_at, timeZone);
                  const end = e.clock_out_at
                    ? formatTimeInTz(e.clock_out_at, timeZone)
                    : t.hours.inProgressLabel;
                  return `${start} – ${end}`;
                })
                .join(' • ');

              return (
                <div
                  key={dayKey}
                  className="flex items-center justify-between gap-gutter-sm p-gutter-md rounded-[20px] bg-surface border border-outline-variant"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <Typography variant="title-md" as="span" className="truncate">
                      {formatDayHeading(dayKey, locale)}
                    </Typography>
                    <Typography
                      variant="body-sm"
                      as="span"
                      className="tabular-nums truncate"
                    >
                      {ranges}
                    </Typography>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <Typography
                      variant="label-md"
                      as="span"
                      className="tabular-nums"
                    >
                      {formatMinutes(group.totalMinutes)}
                    </Typography>
                    <Badge variant={group.allApproved ? 'success' : 'warning'}>
                      {group.allApproved
                        ? t.hours.statusApproved
                        : t.hours.statusPending}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </StaffShell>
  );
}
