'use client';

import * as React from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/atoms';
import { useI18n } from '@/i18n';
import { formatTimeInTz } from '@/lib/time';

interface ActiveClockCardProps {
  clockInAt: string;
  timeZone: string;
  subtitle: string;
  onClockOut: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function ActiveClockCard({
  clockInAt,
  timeZone,
  subtitle,
  onClockOut,
}: ActiveClockCardProps) {
  const { t } = useI18n();
  const [elapsed, setElapsed] = React.useState('00:00:00');

  React.useEffect(() => {
    const startMs = new Date(clockInAt).getTime();
    const tick = () => setElapsed(formatElapsed(Date.now() - startMs));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [clockInAt]);

  return (
    <section className="rounded-[24px] bg-surface border-2 border-success p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">{subtitle}</span>
          <span className="text-label-sm text-on-surface-variant">
            {t.hours.elapsedLabel}
          </span>
          <span className="text-headline-lg tabular-nums text-on-surface">
            {elapsed}
          </span>
        </div>

        <div className="flex flex-col items-end gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.hours.startedAtLabel}
          </span>
          <span className="text-title-md tabular-nums text-success">
            {formatTimeInTz(clockInAt, timeZone)}
          </span>
        </div>
      </div>

      <Button type="button" variant="secondary" fullWidth onClick={onClockOut}>
        <LogOut className="w-5 h-5" aria-hidden="true" />
        <span>{t.hours.clockOutButton}</span>
      </Button>
    </section>
  );
}
