'use client';

import * as React from 'react';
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
    <div className="h-dvh w-full bg-surface md:bg-surface-container flex items-center justify-center overflow-hidden md:py-gutter-xl">
      <div className="h-full md:h-auto md:min-h-[760px] md:max-h-full w-full max-w-[440px] bg-surface flex flex-col justify-between overflow-hidden md:rounded-[28px] md:border md:border-outline-variant md:shadow-sm">
        <div className="shrink-0">
          <BrandHeader
            headerLabel={headerLabel}
            subtitle={subtitle}
            backHref={backHref}
            showLanguageSwitcher={showLanguageSwitcher}
          />
        </div>

        <main className="flex-1 overflow-y-auto overscroll-y-contain w-full px-page-margin pt-gutter-sm pb-gutter-md">
          {children}
        </main>

        <footer className="shrink-0 px-page-margin pt-gutter-sm pb-[max(24px,env(safe-area-inset-bottom))] text-center bg-surface">
          <Typography variant="body-sm">{footerText ?? t.auth.footerHelp}</Typography>
        </footer>
      </div>
    </div>
  );
}
