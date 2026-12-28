import * as React from 'react';
import { cn } from '@/lib/utils';

export type TypographyVariant =
  | 'headline-lg'
  | 'headline-md'
  | 'headline-sm'
  | 'title-lg'
  | 'title-md'
  | 'body-lg'
  | 'body-md'
  | 'body-sm'
  | 'label-lg'
  | 'label-md'
  | 'label-sm';

type TypographyElement = 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'span' | 'div';

interface TypographyProps extends React.HTMLAttributes<HTMLElement> {
  variant?: TypographyVariant;
  as?: TypographyElement;
}

const variantClasses: Record<TypographyVariant, string> = {
  'headline-lg': 'text-headline-lg text-on-surface',
  'headline-md': 'text-headline-md text-on-surface',
  'headline-sm': 'text-headline-sm text-on-surface',
  'title-lg': 'text-title-lg text-on-surface',
  'title-md': 'text-title-md text-on-surface',
  'body-lg': 'text-body-lg text-on-surface',
  'body-md': 'text-body-md text-on-surface-variant',
  'body-sm': 'text-body-sm text-on-surface-variant',
  'label-lg': 'text-label-lg text-on-surface',
  'label-md': 'text-label-md text-on-surface',
  'label-sm': 'text-label-sm text-on-surface-variant',
};

const defaultElement: Record<TypographyVariant, TypographyElement> = {
  'headline-lg': 'h1',
  'headline-md': 'h2',
  'headline-sm': 'h3',
  'title-lg': 'h3',
  'title-md': 'h4',
  'body-lg': 'p',
  'body-md': 'p',
  'body-sm': 'p',
  'label-lg': 'span',
  'label-md': 'span',
  'label-sm': 'span',
};

export function Typography({
  variant = 'body-md',
  as,
  className,
  ...props
}: TypographyProps) {
  const Component = as ?? defaultElement[variant];

  return (
    <Component className={cn(variantClasses[variant], className)} {...props} />
  );
}
