'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Typography } from '@/components/atoms';
import { BrandHeader } from '@/components/molecules';
import { useI18n } from '@/i18n';

interface AuthLayoutProps {
  children: React.ReactNode;
  footerText?: string;
  headerLabel?: string;
  subtitle?: string;
  backHref?: string;
  showLanguageSwitcher?: boolean;
}

export function AuthLayout({
  children,
  footerText,
  headerLabel,
  subtitle,
  backHref,
  showLanguageSwitcher = false,
}: AuthLayoutProps) {
  const { t } = useI18n();

  return (
    <div className="min-h-dvh w-full bg-surface lg:bg-secondary lg:p-gutter-lg flex items-stretch lg:items-center lg:justify-center">
      {/* Desktop Split-Screen: 5-col portrait burger hero + 7-col spacious form card (no wasted side gaps) */}
      <div className="w-full h-dvh lg:h-[calc(100dvh-48px)] lg:max-w-[1520px] flex flex-col lg:grid lg:grid-cols-12 lg:gap-gutter-lg lg:items-stretch">
        {/* Desktop Left 3D Burger Showcase & Editorial Brand Card (5 cols keeps ideal portrait ratio) */}
        <aside className="hidden lg:flex lg:col-span-5 relative rounded-[14px] overflow-hidden bg-secondary text-on-secondary border border-surface/15 flex-col justify-between p-gutter-xl">
          {/* Full-bleed smoky studio burger spanning edge-to-edge above the headline */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[76%] pointer-events-none select-none overflow-hidden"
          >
            <Image
              src="/images/auth-burger.jpg"
              alt="Black & White Burger"
              fill
              priority
              sizes="(min-width: 1024px) 600px, 0vw"
              className="object-cover object-[center_46%] select-none"
            />
            {/* Seamless bottom & top gradient melt into bg-secondary */}
            <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-secondary via-secondary/85 to-transparent" />
            <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-secondary/50 to-transparent" />
          </div>

          {/* Top Logo (clean, no active restaurants badge) */}
          <div className="relative z-10 flex items-center justify-between">
            <Image
              src="/images/bw-logo.webp"
              alt="Black and White Burger"
              width={160}
              height={68}
              priority
              className="w-[120px] h-auto object-contain select-none"
            />
          </div>

          {/* Bottom Value Proposition (clean editorial copy, no stat cards) */}
          <div className="relative z-10 flex flex-col gap-2">
            <span className="text-[11px] leading-[16px] uppercase tracking-[0.14em] text-primary font-semibold">
              {t.auth.heroEyebrow}
            </span>
            <h2 className="text-headline-lg font-bold text-on-secondary text-balance max-w-[440px]">
              {t.auth.heroHeadline}
            </h2>
            <p className="text-body-sm text-on-secondary/75 text-pretty max-w-[420px]">
              {t.auth.heroSubtitle}
            </p>
          </div>
        </aside>

        {/* Right Form Panel (7 cols desktop rounded white card | Mobile full-screen with BrandHeader) */}
        <div className="h-full w-full lg:col-span-7 bg-surface flex flex-col justify-between overflow-hidden lg:rounded-[14px] lg:p-gutter-xl">
          {/* Mobile BrandHeader (< lg) */}
          <div className="lg:hidden shrink-0">
            <BrandHeader
              headerLabel={headerLabel}
              subtitle={subtitle}
              backHref={backHref}
              showLanguageSwitcher={showLanguageSwitcher}
            />
          </div>

          {/* Desktop Minimal Top Bar (>= lg) */}
          <div className="hidden lg:flex shrink-0 items-center justify-between">
            {backHref ? (
              <Link
                href={backHref}
                className="inline-flex items-center gap-1.5 text-label-sm text-on-surface-variant hover:text-on-surface transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{t.common.back}</span>
              </Link>
            ) : (
              <span className="text-body-sm text-on-surface-variant font-medium">
                {headerLabel ?? t.auth.heroSpaceLabel}
              </span>
            )}
          </div>

          {/* Form Content (centered on desktop, natural scroll on mobile) */}
          <main className="flex-1 overflow-y-auto overscroll-y-contain w-full px-page-margin pt-gutter-sm pb-gutter-md lg:px-6 lg:py-4 lg:flex lg:flex-col lg:justify-center">
            <div className="w-full max-w-[420px] mx-auto">{children}</div>
          </main>

          {/* Footer (inset border line matching reference) */}
          <footer className="shrink-0 px-page-margin pt-gutter-sm pb-[max(24px,env(safe-area-inset-bottom))] lg:px-0 lg:pt-4 lg:pb-0 lg:border-t lg:border-outline-variant/80 flex items-center justify-center lg:justify-between bg-surface">
            <Typography variant="body-sm" className="text-center lg:text-left">
              {footerText ?? t.auth.footerHelp}
            </Typography>
            <span className="hidden lg:inline text-body-sm text-on-surface-variant/75 shrink-0 ml-4">
              Black &amp; White Burger
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}
