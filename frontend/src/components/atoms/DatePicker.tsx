'use client';

import * as React from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  id?: string;
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  locale?: 'fr' | 'en';
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
}

function parseDateKey(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function DatePicker({
  id,
  label,
  value,
  onChange,
  locale = 'fr',
  placeholder,
  disabled = false,
  required = false,
  error,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [viewYear, setViewYear] = React.useState<number>(() => {
    const parsed = parseDateKey(value);
    return parsed ? parsed.getUTCFullYear() : 2026;
  });
  const [viewMonth, setViewMonth] = React.useState<number>(() => {
    const parsed = parseDateKey(value);
    return parsed ? parsed.getUTCMonth() : 0;
  });
  const [todayKey, setTodayKey] = React.useState('');
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  // Close on outside click or Escape
  React.useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleToggle() {
    if (disabled) return;
    if (!open) {
      const now = new Date();
      const computedToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      setTodayKey(computedToday);
      const target = parseDateKey(value) ?? parseDateKey(computedToday);
      if (target) {
        setViewYear(target.getUTCFullYear());
        setViewMonth(target.getUTCMonth());
      }
    }
    setOpen((prev) => !prev);
  }

  function changeMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  }

  function selectDate(dateKey: string) {
    onChange(dateKey);
    setOpen(false);
  }

  const localeTag = locale === 'fr' ? 'fr-FR' : 'en-GB';

  const displayLabel = (() => {
    const parsed = parseDateKey(value);
    if (!parsed) return placeholder ?? (locale === 'fr' ? 'Sélectionner une date' : 'Select date');
    return new Intl.DateTimeFormat(localeTag, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  })();

  const monthHeader = new Intl.DateTimeFormat(localeTag, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(viewYear, viewMonth, 1)));

  // Monday-first weekday labels
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const ref = new Date(Date.UTC(2024, 0, 1 + i)); // 2024-01-01 is a Monday
    return new Intl.DateTimeFormat(localeTag, {
      weekday: 'short',
      timeZone: 'UTC',
    })
      .format(ref)
      .slice(0, 2);
  });

  // Build 42-cell grid (6 rows × 7 days, Monday-first)
  const cells = (() => {
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    const startWeekday = (firstOfMonth.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const gridStart = new Date(Date.UTC(viewYear, viewMonth, 1 - startWeekday));

    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(gridStart.getTime());
      date.setUTCDate(gridStart.getUTCDate() + i);
      return {
        key: toDateKey(date),
        day: date.getUTCDate(),
        inCurrentMonth: date.getUTCMonth() === viewMonth,
      };
    });
  })();

  return (
    <div ref={containerRef} className={cn('relative flex flex-col gap-1.5 w-full', className)}>
      {label ? (
        <label htmlFor={id} className="text-label-md text-on-surface">
          {label}
          {required ? <span className="text-error ml-0.5">*</span> : null}
        </label>
      ) : null}

      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'w-full min-h-[46px] px-3.5 rounded-md border text-left flex items-center justify-between gap-2 text-body-md transition-colors cursor-pointer',
          error
            ? 'border-error bg-error-container text-on-surface'
            : 'border-outline-variant bg-surface hover:border-outline',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary',
          disabled && 'opacity-50 cursor-not-allowed hover:border-outline-variant',
          !value && 'text-on-surface-variant'
        )}
      >
        <span className="truncate">{displayLabel}</span>
        <CalendarDays className="w-4 h-4 text-on-surface-variant shrink-0" aria-hidden="true" />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={monthHeader}
          className="absolute left-0 top-full mt-2 z-50 w-[296px] max-w-[calc(100vw-32px)] rounded-[14px] bg-surface border border-outline-variant shadow-xl p-3.5 flex flex-col gap-3"
        >
          {/* Month Header */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label={locale === 'fr' ? 'Mois précédent' : 'Previous month'}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="text-title-md capitalize text-on-surface select-none">
              {monthHeader}
            </span>
            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label={locale === 'fr' ? 'Mois suivant' : 'Next month'}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdays.map((wd, idx) => (
              <span
                key={idx}
                className="text-label-sm uppercase text-on-surface-variant py-1 select-none"
              >
                {wd}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const isSelected = cell.key === value;
              const isToday = cell.key === todayKey;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => selectDate(cell.key)}
                  className={cn(
                    'h-9 w-full rounded-[10px] text-body-sm tabular-nums inline-flex items-center justify-center transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-secondary text-on-secondary font-semibold'
                      : cell.inCurrentMonth
                        ? 'text-on-surface hover:bg-surface-container'
                        : 'text-on-surface-variant/45 hover:bg-surface-container/60',
                    !isSelected && isToday && 'ring-1 ring-primary text-primary font-semibold'
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer: Today shortcut */}
          {todayKey ? (
            <div className="pt-2 border-t border-outline-variant flex items-center justify-between">
              <button
                type="button"
                onClick={() => selectDate(todayKey)}
                className="text-label-sm text-primary hover:underline cursor-pointer"
              >
                {locale === 'fr' ? "Aujourd'hui" : 'Today'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-label-sm text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                {locale === 'fr' ? 'Fermer' : 'Close'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <span role="alert" className="text-body-sm text-error">
          {error}
        </span>
      ) : null}
    </div>
  );
}
