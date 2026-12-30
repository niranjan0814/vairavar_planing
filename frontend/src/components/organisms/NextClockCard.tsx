'use client';

import { QrCode, Utensils } from 'lucide-react';
import { Button } from '@/components/atoms';
import { useI18n } from '@/i18n';

interface NextClockCardProps {
  timeRange: string;
  subtitle: string;
  onClockIn?: () => void;
}

export function NextClockCard({
  timeRange,
  subtitle,
  onClockIn,
}: NextClockCardProps) {
  const { t } = useI18n();

  return (
    <section className="rounded-[14px] bg-secondary text-on-secondary p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex items-start justify-between gap-gutter-md">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-label-sm text-primary">
            {t.staff.nextClockLabel}
          </span>
          <p className="text-headline-md text-on-secondary tabular-nums">
            {timeRange}
          </p>
          <span className="text-body-sm text-on-secondary/75 truncate">
            {subtitle}
          </span>
        </div>

        <div className="w-[46px] h-[46px] rounded-full bg-on-secondary/10 flex items-center justify-center shrink-0">
          <Utensils className="w-5 h-5 text-primary" aria-hidden="true" />
        </div>
      </div>

      <Button type="button" variant="primary" fullWidth onClick={onClockIn}>
        <QrCode className="w-5 h-5" aria-hidden="true" />
        <span>{t.staff.clockInButton}</span>
      </Button>
    </section>
  );
}
