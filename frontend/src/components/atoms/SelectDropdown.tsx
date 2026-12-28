'use client';

import * as React from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Label } from './Label';
import { cn } from '@/lib/utils';

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
}

interface SelectDropdownProps {
  id: string;
  label?: string;
  placeholder?: string;
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  className?: string;
}

export function SelectDropdown({
  id,
  label,
  placeholder = 'Select…',
  options,
  value,
  onChange,
  disabled = false,
  error,
  className,
}: SelectDropdownProps) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const selected = options.find((opt) => opt.value === value) ?? null;

  React.useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  return (
    <div ref={containerRef} className={cn('relative flex flex-col gap-gutter-xs w-full', className)}>
      {label ? <Label htmlFor={id}>{label}</Label> : null}

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'w-full min-h-[46px] px-gutter-md py-2 rounded-md border flex items-center justify-between gap-2 text-left text-body-md transition-colors duration-state-change ease-state-change cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/20',
          error
            ? 'border-error bg-error-container text-on-surface'
            : open
              ? 'border-secondary bg-surface text-on-surface'
              : 'border-outline-variant bg-surface text-on-surface hover:border-outline'
        )}
      >
        <span className={cn('truncate', !selected && 'text-outline')}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            'w-4 h-4 text-on-surface-variant shrink-0 transition-transform duration-state-change',
            open && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <ul
          role="listbox"
          aria-labelledby={label ? id : undefined}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-[240px] overflow-y-auto rounded-[14px] bg-surface border border-outline-variant shadow-lg p-1.5 flex flex-col gap-0.5"
        >
          {options.length === 0 ? (
            <li className="px-3 py-2 text-body-sm text-on-surface-variant text-center">
              —
            </li>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-primary-container text-on-primary-container'
                        : 'text-on-surface hover:bg-surface-container'
                    )}
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-body-md font-medium truncate">
                        {opt.label}
                      </span>
                      {opt.description ? (
                        <span className="text-body-sm text-on-surface-variant truncate">
                          {opt.description}
                        </span>
                      ) : null}
                    </div>
                    {isSelected ? (
                      <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      ) : null}

      {error ? (
        <span role="alert" className="text-body-sm text-error">
          {error}
        </span>
      ) : null}
    </div>
  );
}
