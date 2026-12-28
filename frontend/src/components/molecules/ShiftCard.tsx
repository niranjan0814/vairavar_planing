import { Typography } from '@/components/atoms';
import { cn } from '@/lib/utils';

export interface ShiftItem {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  position: string;
  duration: string;
  isNext?: boolean;
}

export function ShiftCard({
  shift,
  isLast = false,
}: {
  shift: ShiftItem;
  isLast?: boolean;
}) {
  return (
    <div className="flex items-stretch gap-3">
      {/* Left time column */}
      <div className="w-[46px] shrink-0 flex flex-col justify-between py-2 text-right tabular-nums">
        <span className="text-label-md text-on-surface">{shift.startTime}</span>
        <span className="text-body-sm text-on-surface-variant">{shift.endTime}</span>
      </div>

      {/* Timeline dot + connector */}
      <div className="flex flex-col items-center shrink-0 pt-3">
        <span
          className={cn(
            'w-3 h-3 rounded-full shrink-0',
            shift.isNext ? 'bg-primary' : 'bg-outline'
          )}
        />
        {!isLast ? (
          <span className="w-[1.5px] flex-1 bg-outline-variant my-1.5" />
        ) : null}
      </div>

      {/* Right shift card */}
      <div className="flex-1 flex items-center justify-between gap-gutter-sm px-gutter-md py-4 rounded-[20px] bg-surface border border-outline-variant mb-gutter-sm">
        <div className="flex flex-col gap-0.5 min-w-0">
          <Typography variant="title-md" as="span" className="truncate">
            {shift.title}
          </Typography>
          <Typography variant="body-sm" as="span" className="truncate">
            {shift.position}
          </Typography>
        </div>

        <span
          className={cn(
            'inline-flex items-center px-3 py-1 rounded-full text-label-sm tabular-nums shrink-0',
            shift.isNext
              ? 'bg-primary-container text-on-primary-container font-semibold'
              : 'bg-surface-container text-on-surface-variant font-medium'
          )}
        >
          {shift.duration}
        </span>
      </div>
    </div>
  );
}
