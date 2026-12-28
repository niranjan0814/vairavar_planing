import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

type AlertVariant = 'error' | 'success' | 'warning';

interface AlertBannerProps {
  variant: AlertVariant;
  message: string;
  className?: string;
}

const variantStyles: Record<AlertVariant, string> = {
  error: 'bg-error-container border-error text-on-error-container',
  success: 'bg-success-container border-success text-on-success-container',
  warning: 'bg-primary-container border-primary text-on-primary-container',
};

const variantIconStyles: Record<AlertVariant, string> = {
  error: 'text-error',
  success: 'text-success',
  warning: 'text-on-primary-container',
};

export function AlertBanner({ variant, message, className }: AlertBannerProps) {
  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'success'
        ? CheckCircle2
        : Info;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-center gap-gutter-sm px-3.5 py-2.5 rounded-lg border',
        variantStyles[variant],
        className
      )}
    >
      <Icon
        className={cn('w-4 h-4 shrink-0', variantIconStyles[variant])}
        aria-hidden="true"
      />
      <span className="text-body-sm font-medium">{message}</span>
    </div>
  );
}
