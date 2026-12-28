'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { LanguageSwitcher, LogoMark } from '@/components/atoms';
import { useI18n } from '@/i18n';

interface BrandHeaderProps {
  subtitle?: string;
  headerLabel?: string;
  backHref?: string;
  showLanguageSwitcher?: boolean;
}

export function BrandHeader({
  subtitle,
  headerLabel,
  backHref,
  showLanguageSwitcher = false,
}: BrandHeaderProps) {
  const { t } = useI18n();

  return (
    <header className="relative bg-secondary text-on-secondary overflow-hidden pt-[max(12px,env(safe-area-inset-top))]">
      {/* Subtle decorative curves & rings matching brand hero */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox="0 0 440 260"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M-20 75 Q 140 50, 260 65 T 470 40"
          stroke="var(--color-on-secondary)"
          strokeOpacity="0.08"
          strokeWidth="1.5"
        />
        <path
          d="M-20 140 Q 170 110, 320 145 T 470 125"
          stroke="var(--color-on-secondary)"
          strokeOpacity="0.06"
          strokeWidth="1.2"
        />
        <circle
          cx="45"
          cy="185"
          r="95"
          stroke="var(--color-primary)"
          strokeOpacity="0.18"
          strokeWidth="1.5"
        />
        <circle
          cx="395"
          cy="35"
          r="120"
          stroke="var(--color-on-secondary)"
          strokeOpacity="0.07"
          strokeWidth="1.2"
        />
      </svg>

      {/* Top Navigation Row: Optional Back Button + Optional Label + Language Switcher */}
      <div className="relative z-10 flex items-center justify-between px-page-margin pb-gutter-sm min-h-[44px]">
        <div className="w-[44px] flex items-center justify-start">
          {backHref ? (
            <Link
              href={backHref}
              aria-label={t.common.back}
              className="inline-flex items-center justify-center w-[40px] h-[40px] rounded-full bg-on-secondary/10 border border-on-secondary/15 text-on-secondary hover:bg-on-secondary/20 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        <div className="flex-1 text-center px-2">
          {headerLabel ? (
            <span className="text-label-sm text-on-secondary/85">{headerLabel}</span>
          ) : null}
        </div>

        <div className="min-w-[44px] flex items-center justify-end">
          {showLanguageSwitcher ? <LanguageSwitcher tone="dark" /> : null}
        </div>
      </div>

      {/* Centered Logo & Optional Subtitle Pill */}
      <div
        className={`relative z-10 flex flex-col items-center text-center px-page-margin gap-gutter-sm ${
          subtitle !== undefined || !headerLabel ? 'pb-[24px]' : 'pb-[18px]'
        }`}
      >
        <LogoMark className={headerLabel ? 'w-[190px]' : 'w-[210px]'} />
        {!headerLabel || subtitle ? (
          <span className="inline-flex items-center px-gutter-md py-1.5 rounded-full bg-on-secondary/12 text-on-secondary text-label-sm">
            {subtitle ?? t.brand.subtitle}
          </span>
        ) : null}
      </div>

      {/* Curved Amber Accent + White Wave Transition */}
      <svg
        className="relative z-10 block w-full h-[36px] -mb-px"
        viewBox="0 0 440 40"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M0 16 C 110 42, 310 -8, 440 16 L 440 40 L 0 40 Z"
          style={{ fill: 'var(--color-primary)' }}
        />
        <path
          d="M0 24 C 110 50, 310 0, 440 24 L 440 40 L 0 40 Z"
          style={{ fill: 'var(--color-surface)' }}
        />
      </svg>
    </header>
  );
}
