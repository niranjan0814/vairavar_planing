'use client';

import Link from 'next/link';
import { Typography } from '@/components/atoms';
import { ShiftCard, type ShiftItem } from '@/components/molecules';
import { useI18n } from '@/i18n';

interface TodayShiftsSectionProps {
  shifts: ShiftItem[];
}

export function TodayShiftsSection({ shifts }: TodayShiftsSectionProps) {
  const { t } = useI18n();

  return (
    <section className="flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-gutter-sm">
        <Typography variant="headline-sm" as="h2">
          {t.staff.todayShiftsTitle}
        </Typography>
        <Link
          href="/planning"
          className="text-label-sm text-on-surface underline underline-offset-4"
        >
          {t.staff.viewWeekLink}
        </Link>
      </div>

      <div className="flex flex-col">
        {shifts.map((shift, index) => (
          <ShiftCard
            key={shift.id}
            shift={shift}
            isLast={index === shifts.length - 1}
          />
        ))}
      </div>
    </section>
  );
}
