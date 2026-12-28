import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  hasLeadingIcon?: boolean;
  hasTrailingAction?: boolean;
  pill?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      hasError = false,
      hasLeadingIcon = false,
      hasTrailingAction = false,
      pill = true,
      ...props
    },
    ref
  ) => {
    return (
      <input
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          'w-full min-h-[54px] py-gutter-sm border text-body-lg text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface focus:border-secondary focus:ring-2 focus:ring-secondary/15 transition-colors duration-state-change ease-state-change',
          pill ? 'rounded-full' : 'rounded-md',
          hasError
            ? 'border-error bg-error-container'
            : 'border-outline-variant bg-surface-container',
          hasLeadingIcon ? 'pl-[48px]' : 'pl-gutter-lg',
          hasTrailingAction ? 'pr-[54px]' : 'pr-gutter-lg',
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = 'Input';
