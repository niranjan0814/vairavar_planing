'use client';

import * as React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SwipeActionProps {
  label: string;
  tone?: 'primary' | 'dark';
  disabled?: boolean;
  loading?: boolean;
  onComplete: () => void;
}

export function SwipeAction({
  label,
  tone = 'primary',
  disabled = false,
  loading = false,
  onComplete,
}: SwipeActionProps) {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [dragPct, setDragPct] = React.useState(0);
  const draggingRef = React.useRef(false);
  const startXRef = React.useRef(0);

  const isDisabled = disabled || loading;

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (isDisabled) return;
    draggingRef.current = true;
    startXRef.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current || !trackRef.current) return;
    const trackWidth = Math.max(1, trackRef.current.clientWidth - 56);
    const delta = Math.max(0, event.clientX - startXRef.current);
    const pct = Math.min(100, (delta / trackWidth) * 100);
    setDragPct(pct);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    if (dragPct >= 78) {
      setDragPct(0);
      onComplete();
    } else {
      setDragPct(0);
    }
  }

  const visualPct = loading ? 100 : dragPct;

  return (
    <div
      ref={trackRef}
      className={cn(
        'relative h-14 w-full rounded-full overflow-hidden select-none border transition-opacity',
        tone === 'primary'
          ? 'bg-primary/15 border-primary/40'
          : 'bg-secondary/10 border-secondary/30',
        isDisabled && 'opacity-50 pointer-events-none'
      )}
    >
      {/* Fill track */}
      <div
        className={cn(
          'absolute inset-y-0 left-0 transition-[width] duration-75',
          tone === 'primary' ? 'bg-primary/25' : 'bg-secondary/20'
        )}
        style={{ width: `calc(${visualPct}% + 56px)` }}
      />

      {/* Centered label */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-16">
        <span className="text-label-md text-on-surface truncate">{label}</span>
      </div>

      {/* Draggable thumb */}
      <div
        role="slider"
        tabIndex={isDisabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(visualPct)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isDisabled) {
            e.preventDefault();
            onComplete();
          }
        }}
        style={{
          left: `calc(${(visualPct / 100) * 100}% - ${(visualPct / 100) * 56}px + 4px)`,
        }}
        className={cn(
          'absolute top-1 w-12 h-12 rounded-full flex items-center justify-center shadow-md touch-none cursor-grab active:cursor-grabbing',
          tone === 'primary'
            ? 'bg-primary text-on-primary'
            : 'bg-secondary text-on-secondary'
        )}
      >
        <ChevronRight className="w-5 h-5" aria-hidden="true" />
      </div>
    </div>
  );
}
