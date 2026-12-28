'use client';

import * as React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button, Typography } from '@/components/atoms';
import { cn } from '@/lib/utils';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  loading?: boolean;
  tone?: 'danger' | 'warning';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  loading = false,
  tone = 'danger',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  React.useEffect(() => {
    if (!open) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !loading) {
        onCancel();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-description"
      className="fixed inset-0 z-50 flex items-center justify-center p-page-margin"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-secondary/45 backdrop-blur-[2px]"
        onClick={() => {
          if (!loading) onCancel();
        }}
        aria-hidden="true"
      />

      {/* Dialog Card */}
      <div className="relative z-10 w-full max-w-[420px] rounded-[24px] bg-surface border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-start justify-between gap-gutter-sm">
          <div
            className={cn(
              'w-11 h-11 rounded-full flex items-center justify-center shrink-0',
              tone === 'danger'
                ? 'bg-error-container text-error'
                : 'bg-primary-container text-on-primary-container'
            )}
          >
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label={cancelLabel}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <Typography id="confirm-modal-title" variant="headline-sm" as="h2">
            {title}
          </Typography>
          <Typography id="confirm-modal-description" variant="body-md">
            {description}
          </Typography>
        </div>

        <div className="flex items-center justify-end gap-gutter-sm pt-1">
          <Button
            type="button"
            variant="tertiary"
            pill={false}
            disabled={loading}
            onClick={onCancel}
            className="border border-outline-variant bg-surface min-h-[44px]"
          >
            {cancelLabel}
          </Button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={cn(
              'inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded-md text-label-md transition-colors cursor-pointer disabled:opacity-50',
              tone === 'danger'
                ? 'bg-error text-on-error hover:opacity-90'
                : 'bg-primary text-on-primary hover:bg-primary-hover'
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
