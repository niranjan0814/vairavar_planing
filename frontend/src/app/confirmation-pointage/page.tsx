'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { BrandIcon, Card, Typography } from '@/components/atoms';
import { useI18n } from '@/i18n';
import type { ClockResponse } from '@/lib/api';
import { formatTimeInTz } from '@/lib/time';

const emptySubscribe = () => () => {};

export default function ConfirmationPointagePage() {
  const { locale, t } = useI18n();

  const raw = React.useSyncExternalStore(
    emptySubscribe,
    () => window.sessionStorage.getItem('bw_last_clock') ?? '',
    () => ''
  );

  const payload: ClockResponse | null = React.useMemo(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ClockResponse;
    } catch {
      return null;
    }
  }, [raw]);

  const isClockOut = payload?.action === 'clock_out';
  const recordedIso = isClockOut
    ? payload?.data.clock_out_at
    : payload?.data.clock_in_at;
  const tz = 'Europe/Paris';

  const recordedTime = recordedIso ? formatTimeInTz(recordedIso, tz) : '--:--';
  const recordedDate = recordedIso
    ? new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        timeZone: tz,
      }).format(new Date(recordedIso))
    : '';

  const shiftLabel = payload?.data.shift
    ? [payload.data.shift.label, payload.data.shift.position]
        .filter(Boolean)
        .join(' • ')
    : '';

  return (
    <div className="h-dvh w-full bg-surface-container flex items-center justify-center overflow-hidden px-page-margin">
      <div className="w-full max-w-[400px] flex flex-col items-center justify-between gap-gutter-xl py-gutter-xl">
        <div className="flex items-center gap-gutter-sm">
          <BrandIcon />
          <Typography variant="title-md" as="span">
            {t.brand.name}
          </Typography>
        </div>

        <Card className="w-full items-center text-center p-gutter-xl rounded-[28px] gap-gutter-lg">
          <div className="w-[72px] h-[72px] rounded-full bg-success text-on-success flex items-center justify-center">
            <Check className="w-9 h-9 stroke-[2.5]" aria-hidden="true" />
          </div>

          <div className="flex flex-col gap-1">
            <Typography variant="headline-lg" as="h1">
              {t.confirmation.title}
            </Typography>
            <Typography variant="body-md">
              {isClockOut
                ? t.confirmation.clockOutSubtitle
                : t.confirmation.clockInSubtitle}
            </Typography>
          </div>

          <div className="w-full rounded-[20px] bg-success-container border border-success p-gutter-md flex flex-col items-center gap-1">
            <span className="text-label-sm text-on-success-container">
              {isClockOut
                ? t.confirmation.clockOutTimeLabel
                : t.confirmation.clockInTimeLabel}
            </span>
            <span className="text-headline-lg tabular-nums text-on-success-container">
              {recordedTime}
            </span>
            <span className="text-body-sm text-on-success-container">
              {[recordedDate, shiftLabel].filter(Boolean).join(' • ')}
            </span>
          </div>

          <Link
            href="/accueil"
            className="w-full min-h-[56px] inline-flex items-center justify-center rounded-full bg-primary text-on-primary text-label-lg hover:bg-primary-hover transition-colors"
          >
            {t.confirmation.backHomeButton}
          </Link>
        </Card>

        <span className="text-body-sm text-on-surface-variant">
          {t.brand.name}
        </span>
      </div>
    </div>
  );
}
