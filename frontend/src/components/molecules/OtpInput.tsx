'use client';

import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { Label } from '@/components/atoms';
import { cn } from '@/lib/utils';

interface OtpInputProps {
  id: string;
  label: string;
  value: string;
  length?: number;
  error?: string;
  onChange: (value: string) => void;
}

export function OtpInput({
  id,
  label,
  value,
  length = 6,
  error,
  onChange,
}: OtpInputProps) {
  const inputsRef = React.useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? '');

  function handleChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    const next = [...digits];
    let cursor = index;
    for (const ch of cleaned) {
      if (cursor >= length) break;
      next[cursor] = ch;
      cursor++;
    }
    onChange(next.join(''));

    const focusIndex = Math.min(cursor, length - 1);
    inputsRef.current[focusIndex]?.focus();
  }

  function handleKeyDown(
    index: number,
    event: React.KeyboardEvent<HTMLInputElement>
  ) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
    if (event.key === 'ArrowRight' && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    const focusIndex = Math.min(pasted.length, length - 1);
    inputsRef.current[focusIndex]?.focus();
  }

  return (
    <div className="flex flex-col gap-gutter-sm w-full">
      <Label htmlFor={`${id}-0`}>{label}</Label>
      <div className="grid grid-cols-6 gap-gutter-sm">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            id={`${id}-${index}`}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={length}
            value={digit}
            placeholder="•"
            aria-label={`${label} ${index + 1}`}
            aria-invalid={Boolean(error) || undefined}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            className={cn(
              'h-[58px] w-full rounded-full border text-center text-headline-sm tabular-nums text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface focus:border-secondary focus:ring-2 focus:ring-secondary/15 transition-colors duration-state-change ease-state-change',
              error
                ? 'border-error bg-error-container'
                : 'border-outline-variant bg-surface-container'
            )}
          />
        ))}
      </div>
      {error ? (
        <span role="alert" className="flex items-center gap-gutter-xs text-body-sm text-error">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </span>
      ) : null}
    </div>
  );
}
