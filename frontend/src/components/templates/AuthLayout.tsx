'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Clock, QrCode, ShieldCheck } from 'lucide-react';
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

  const heroStats = [
    { icon: QrCode, value: t.auth.heroStat1Value, label: t.auth.heroStat1Label },
    { icon: Clock, value: t.auth.heroStat2Value, label: t.auth.heroStat2Label },
    { icon: ShieldCheck, value: t.auth.heroStat3Value, label: t.auth.heroStat3Label },
  ];

  return (
    <div className="h-dvh w-full bg-surface lg:bg-secondary flex items-stretch overflow-hidden lg:p-6">
      {/* Desktop Full-Viewport Split-Screen (>= lg) | Mobile App Layout (< lg) */}
      <div className="w-full h-full flex flex-col lg:grid lg:grid-cols-2 lg:gap-6">
        {/* Desktop Left Dark Burger Hero Panel (>= lg) */}
        <aside className="hidden lg:flex relative rounded-[24px] overflow-hidden bg-secondary text-on-secondary border border-on-secondary/10 flex-col justify-between p-9">
          <Image
            src="/images/auth-burger.jpg"
            alt="Black & White Burger"
            fill
            priority
            sizes="(min-width: 1024px) 50vw, 0vw"
            className="object-cover object-[center_42%] select-none"
          />

          {/* Moody gradient scrim keeping the burger bright & bottom text razor-sharp */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-secondary/75 via-transparent via-45% to-secondary/95"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-secondary via-secondary/85 to-transparent"
          />

          {/* Top Logo (clean, no active restaurants badge) */}
          <div className="relative z-10 flex items-center justify-between">
            <Image
              src="/images/bw-logo.webp"
              alt="Black and White Burger"
              width={160}
              height={68}
              priority
              className="w-[126px] h-auto object-contain select-none"
            />
          </div>

          {/* Bottom Value Proposition + 3 Glass Stat Cards */}
          <div className="relative z-10 flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-[11px] leading-[16px] uppercase tracking-[0.14em] text-primary font-semibold">
                {t.auth.heroEyebrow}
              </span>
              <h2 className="text-[28px] leading-[34px] tracking-[-0.4px] font-bold text-on-secondary text-balance max-w-[460px]">
                {t.auth.heroHeadline}
              </h2>
              <p className="text-body-sm text-on-secondary/75 text-pretty max-w-[430px]">
                {t.auth.heroSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {heroStats.map(({ icon: Icon, value, label }) => (
                <div
                  key={label}
                  className="rounded-[14px] bg-secondary/50 backdrop-blur-md border border-on-secondary/14 px-4 py-3.5 flex flex-col gap-1"
                >
                  <Icon className="w-4 h-4 text-primary" aria-hidden="true" />
                  <span className="text-[15px] leading-[20px] font-semibold text-on-secondary tabular-nums mt-0.5">
                    {value}
                  </span>
                  <span className="text-body-sm text-on-secondary/65 truncate">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Form Panel (Desktop rounded white card | Mobile full-screen with BrandHeader) */}
        <div className="h-full w-full bg-surface flex flex-col justify-between overflow-hidden lg:rounded-[24px] lg:shadow-xl">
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
          <div className="hidden lg:flex shrink-0 items-center justify-between px-10 pt-8 pb-2">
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
          <main className="flex-1 overflow-y-auto overscroll-y-contain w-full px-page-margin pt-gutter-sm pb-gutter-md lg:px-14 lg:py-6 lg:flex lg:flex-col lg:justify-center">
            <div className="w-full max-w-[420px] mx-auto">{children}</div>
          </main>

          {/* Footer (inset border line matching reference) */}
          <footer className="shrink-0 px-page-margin pt-gutter-sm pb-[max(24px,env(safe-area-inset-bottom))] lg:mx-10 lg:px-0 lg:py-5 lg:border-t lg:border-outline-variant/80 flex items-center justify-center lg:justify-between bg-surface">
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
