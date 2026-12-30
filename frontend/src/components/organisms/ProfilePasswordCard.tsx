'use client';

import * as React from 'react';
import { Lock } from 'lucide-react';
import { AlertBanner, Button, Card, Typography } from '@/components/atoms';
import { PasswordField, PasswordRequirements } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { ApiError, authApi } from '@/lib/api';
import { checkPasswordStrength } from '@/lib/password';

interface ProfilePasswordCardProps {
  onPasswordChanged?: () => void;
}

export function ProfilePasswordCard({
  onPasswordChanged,
}: ProfilePasswordCardProps) {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (!currentPassword) {
      setFeedback({ variant: 'error', message: t.auth.passwordError });
      return;
    }

    if (!checkPasswordStrength(newPassword).isStrong) {
      setFeedback({ variant: 'error', message: t.auth.passwordWeakError });
      return;
    }

    if (newPassword !== confirmPassword) {
      setFeedback({ variant: 'error', message: t.auth.passwordMismatchError });
      return;
    }

    setLoading(true);
    try {
      await authApi.changePassword(currentPassword, newPassword, confirmPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ variant: 'success', message: t.auth.changePasswordSuccess });
      onPasswordChanged?.();
    } catch (error) {
      setFeedback({
        variant: 'error',
        message:
          error instanceof ApiError
            ? error.status >= 500
              ? t.auth.serverError
              : error.message
            : t.auth.networkError,
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="p-gutter-lg gap-gutter-md rounded-[14px]">
      <div className="flex items-center justify-between gap-gutter-sm">
        <Typography variant="headline-sm" as="h2">
          {t.profile.changePasswordTitle}
        </Typography>
        <Lock className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        <PasswordField
          id="profile-current-password"
          label={t.auth.currentPasswordLabel}
          placeholder="••••••••"
          autoComplete="current-password"
          value={currentPassword}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          onChange={(e) => {
            setCurrentPassword(e.target.value);
            if (feedback?.variant === 'error') setFeedback(null);
          }}
        />

        <PasswordField
          id="profile-new-password"
          label={t.auth.newPasswordLabel}
          placeholder={t.auth.newPasswordPlaceholder}
          autoComplete="new-password"
          value={newPassword}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          onChange={(e) => {
            setNewPassword(e.target.value);
            if (feedback?.variant === 'error') setFeedback(null);
          }}
        />

        <PasswordRequirements password={newPassword} />

        <PasswordField
          id="profile-confirm-password"
          label={t.auth.confirmPasswordLabel}
          placeholder={t.auth.confirmPasswordPlaceholder}
          autoComplete="new-password"
          value={confirmPassword}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (feedback?.variant === 'error') setFeedback(null);
          }}
        />

        <Button type="submit" variant="primary" fullWidth disabled={loading}>
          {loading ? t.profile.updatingButton : t.profile.updateButton}
        </Button>
      </form>
    </Card>
  );
}
