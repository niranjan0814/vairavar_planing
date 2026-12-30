import { BedDouble } from 'lucide-react';
import { Badge, Typography } from '@/components/atoms';
import { cn } from '@/lib/utils';

export interface DayShiftRow {
  id: number;
  timeRange: string;
  position: string;
}

interface DayScheduleCardProps {
  dayLabel: string;
  totalLabel?: string;
  isToday?: boolean;
  todayBadgeLabel: string;
  restDayLabel: string;
  shifts: DayShiftRow[];
}

export function DayScheduleCard({
  dayLabel,
  totalLabel,
  isToday = false,
  todayBadgeLabel,
  restDayLabel,
  shifts,
}: DayScheduleCardProps) {
  const isRestDay = shifts.length === 0;

  return (
    <section
      className={cn(
        'flex flex-col gap-gutter-sm p-gutter-md rounded-[14px] bg-surface border',
        isToday ? 'border-secondary' : 'border-outline-variant'
      )}
    >
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Typography variant="title-md" as="h2" className="truncate">
            {dayLabel}
          </Typography>
          {isToday ? <Badge variant="warning">{todayBadgeLabel}</Badge> : null}
        </div>

        {isRestDay ? (
          <Badge variant="neutral">
            <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{restDayLabel}</span>
          </Badge>
        ) : (
          <Typography
            variant="label-md"
            as="span"
            className="tabular-nums shrink-0"
          >
            {totalLabel}
          </Typography>
        )}
      </div>

      {!isRestDay ? (
        <div className="flex flex-col gap-gutter-xs">
          {shifts.map((shift) => (
            <div
              key={shift.id}
              className={cn(
                'flex items-center justify-between gap-gutter-sm px-3.5 py-2.5 rounded-[12px]',
                isToday ? 'bg-primary-container' : 'bg-surface-container'
              )}
            >
              <span className="text-label-md text-on-surface tabular-nums shrink-0">
                {shift.timeRange}
              </span>
              <span className="text-body-sm text-on-surface-variant truncate">
                {shift.position}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
