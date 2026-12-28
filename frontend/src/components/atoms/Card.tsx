import * as React from 'react';
import { cn } from '@/lib/utils';

export type CardProps = React.HTMLAttributes<HTMLElement>;

export function Card({ className, ...props }: CardProps) {
  return (
    <section
      className={cn(
        'bg-surface border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-lg',
        className
      )}
      {...props}
    />
  );
}
