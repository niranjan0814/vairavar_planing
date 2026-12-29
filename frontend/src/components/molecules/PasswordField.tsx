'use client';

import * as React from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import { Button, Input, type InputProps, Label } from '@/components/atoms';
import { cn } from '@/lib/utils';

export interface PasswordFieldProps
  extends Omit<InputProps, 'type' | 'hasError' | 'hasLeadingIcon' | 'hasTrailingAction'> {
  id: string;
  label?: string;
  error?: string;
  showLabel?: string;
  hideLabel?: string;
  icon?: LucideIcon;
  containerClassName?: string;
}

export const PasswordField = React.forwardRef<HTMLInputElement, PasswordFieldProps>(
  (
    {
      id,
      label,
      error,
      showLabel = 'Show password',
      hideLabel = 'Hide password',
      icon: Icon = Lock,
      containerClassName,
      ...inputProps
    },
    ref
  ) => {
    const [visible, setVisible] = React.useState(false);
    const errorId = `${id}-error`;

    return (
      <div className={cn('flex flex-col gap-gutter-xs w-full', containerClassName)}>
        {label ? <Label htmlFor={id}>{label}</Label> : null}
        <div className="relative flex items-center">
          <Icon
            className="w-5 h-5 text-on-surface-variant absolute left-gutter-md pointer-events-none"
            aria-hidden="true"
          />
          <Input
            ref={ref}
            id={id}
            type={visible ? 'text' : 'password'}
            hasError={Boolean(error)}
            hasLeadingIcon
            hasTrailingAction
            aria-describedby={error ? errorId : undefined}
            {...inputProps}
          />
          <Button
            variant="icon"
            aria-label={visible ? hideLabel : showLabel}
            aria-pressed={visible}
            onClick={() => setVisible((prev) => !prev)}
            className="absolute right-gutter-xs"
          >
            {visible ? (
              <EyeOff className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Eye className="w-5 h-5" aria-hidden="true" />
            )}
          </Button>
        </div>
        {error ? (
          <span
            id={errorId}
            role="alert"
            className="flex items-center gap-gutter-xs text-body-sm text-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
        ) : null}
      </div>
    );
  }
);

PasswordField.displayName = 'PasswordField';
