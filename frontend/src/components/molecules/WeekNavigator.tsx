'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Typography } from '@/components/atoms';

interface WeekNavigatorProps {
  rangeLabel: string;
  weekLabel: string;
  onPrev: () => void;
  onNext: () => void;
}

export function WeekNavigator({
  rangeLabel,
  weekLabel,
  onPrev,
  onNext,
}: WeekNavigatorProps) {
  return (
    <div className="flex items-center justify-between gap-gutter-sm px-2 py-2.5 rounded-[14px] bg-surface border border-outline-variant">
      <button
        type="button"
        onClick={onPrev}
        aria-label="Semaine précédente"
        className="inline-flex items-center justify-center w-[40px] h-[40px] rounded-full text-on-surface hover:bg-surface-container transition-colors duration-state-change ease-state-change cursor-pointer"
      >
        <ChevronLeft className="w-5 h-5" aria-hidden="true" />
      </button>

      <div className="flex flex-col items-center text-center min-w-0">
        <Typography variant="title-md" as="span" className="truncate">
          {rangeLabel}
        </Typography>
        <Typography variant="body-sm" as="span">
          {weekLabel}
        </Typography>
      </div>

      <button
        type="button"
        onClick={onNext}
        aria-label="Semaine suivante"
        className="inline-flex items-center justify-center w-[40px] h-[40px] rounded-full text-on-surface hover:bg-surface-container transition-colors duration-state-change ease-state-change cursor-pointer"
      >
        <ChevronRight className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}
