'use client';

import { useI18n, type Locale } from '@/i18n';
import { cn } from '@/lib/utils';

const LOCALES: { code: Locale; label: string }[] = [
  { code: 'fr', label: 'FR' },
  { code: 'en', label: 'EN' },
];

interface LanguageSwitcherProps {
  className?: string;
  tone?: 'light' | 'dark';
}

export function LanguageSwitcher({
  className,
  tone = 'light',
}: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t.common.languageLabel}
      className={cn(
        'inline-flex items-center p-1 rounded-full border',
        tone === 'dark'
          ? 'bg-on-secondary/10 border-on-secondary/15 backdrop-blur-xs'
          : 'bg-surface border-outline-variant',
        className
      )}
    >
      {LOCALES.map(({ code, label }) => {
        const isActive = locale === code;
        return (
          <button
            key={code}
            type="button"
            aria-pressed={isActive}
            onClick={() => setLocale(code)}
            className={cn(
              'min-h-[30px] px-3 rounded-full text-label-sm transition-colors duration-state-change ease-state-change cursor-pointer focus-visible:outline-none focus-visible:ring-2',
              tone === 'dark'
                ? isActive
                  ? 'bg-primary text-on-primary focus-visible:ring-primary'
                  : 'text-on-secondary/75 hover:text-on-secondary focus-visible:ring-on-secondary'
                : isActive
                  ? 'bg-secondary text-on-secondary focus-visible:ring-secondary'
                  : 'text-on-surface-variant hover:text-on-surface focus-visible:ring-secondary'
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
