import * as React from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'tertiary'
  | 'danger'
  | 'icon';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  pill?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-on-primary hover:bg-primary-hover active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2',
  secondary:
    'bg-secondary text-on-secondary hover:opacity-90 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2',
  outline:
    'bg-surface border border-outline-variant text-on-surface hover:bg-surface-container active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-secondary',
  tertiary:
    'bg-transparent text-on-surface hover:bg-surface-container focus-visible:ring-2 focus-visible:ring-secondary',
  danger:
    'bg-error-container text-on-error-container border border-error/25 hover:opacity-90 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-error',
  icon:
    'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-secondary',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-label-sm',
  md: 'h-9 px-3.5 text-[13px] leading-[18px] font-medium',
  lg: 'h-12 px-5 text-[15px] leading-[20px] font-semibold',
};

const iconSizeStyles: Record<ButtonSize, string> = {
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size,
      fullWidth = false,
      pill = true,
      type = 'button',
      ...props
    },
    ref
  ) => {
    // Keep thumb-friendly lg default for mobile pill CTAs, uniform md for squared admin controls
    const resolvedSize: ButtonSize =
      size ?? (variant === 'icon' ? 'md' : pill ? 'lg' : 'md');

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-gutter-sm shrink-0 whitespace-nowrap focus-visible:outline-none transition-colors duration-state-change ease-state-change cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
          pill ? 'rounded-full' : 'rounded-md',
          variantStyles[variant],
          variant === 'icon'
            ? iconSizeStyles[resolvedSize]
            : sizeStyles[resolvedSize],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = 'Button';
