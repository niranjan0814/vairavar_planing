'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Typography } from '@/components/atoms';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  backHref,
  backLabel,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md',
        className
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        {backHref && backLabel ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-label-sm text-on-surface-variant hover:text-on-surface self-start mb-1 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        ) : null}

        <Typography
          variant="headline-lg"
          as="h1"
          className="tracking-tight text-on-surface truncate"
        >
          {title}
        </Typography>

        {subtitle ? (
          <Typography
            variant="body-sm"
            as="p"
            className="text-on-surface-variant leading-5"
          >
            {subtitle}
          </Typography>
        ) : null}
      </div>

      {actions ? (
        <div className="flex flex-wrap items-center gap-gutter-sm self-start sm:self-auto shrink-0">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
