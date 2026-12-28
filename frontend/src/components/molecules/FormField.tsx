import * as React from 'react';
import { AlertCircle, type LucideIcon } from 'lucide-react';
import { Input, type InputProps, Label } from '@/components/atoms';
import { cn } from '@/lib/utils';

export interface FormFieldProps extends Omit<InputProps, 'hasError' | 'hasLeadingIcon'> {
  id: string;
  label: string;
  error?: string;
  icon?: LucideIcon;
  containerClassName?: string;
}

export const FormField = React.forwardRef<HTMLInputElement, FormFieldProps>(
  ({ id, label, error, icon: Icon, containerClassName, ...inputProps }, ref) => {
    const errorId = `${id}-error`;

    return (
      <div className={cn('flex flex-col gap-gutter-xs w-full', containerClassName)}>
        <Label htmlFor={id}>{label}</Label>
        <div className="relative flex items-center">
          {Icon ? (
            <Icon
              className="w-5 h-5 text-on-surface-variant absolute left-gutter-md pointer-events-none"
              aria-hidden="true"
            />
          ) : null}
          <Input
            ref={ref}
            id={id}
            hasError={Boolean(error)}
            hasLeadingIcon={Boolean(Icon)}
            aria-describedby={error ? errorId : undefined}
            {...inputProps}
          />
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

FormField.displayName = 'FormField';
