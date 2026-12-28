'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import { AlertBanner, Button, Typography } from '@/components/atoms';
import { PasswordField, PasswordRequirements } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { ApiError, authApi } from '@/lib/api';
import { checkPasswordStrength } from '@/lib/password';

export function ResetPasswordForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [passwordError, setPasswordError] = React.useState('');
  const [confirmError, setConfirmError] = React.useState('');
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const isStrong = checkPasswordStrength(password).isStrong;
    const isMatch = password === confirmPassword;

    setPasswordError(isStrong ? '' : t.auth.passwordWeakError);
    setConfirmError(isMatch ? '' : t.auth.passwordMismatchError);

    if (!isStrong || !isMatch) {
      return;
    }

    const email = window.sessionStorage.getItem('bw_reset_email') ?? '';
    const resetToken = window.sessionStorage.getItem('bw_reset_token') ?? '';

    if (!email || !resetToken) {
      setFeedback({ variant: 'error', message: t.auth.missingSessionError });
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword(email, resetToken, password, confirmPassword);
      window.sessionStorage.removeItem('bw_reset_email');
      window.sessionStorage.removeItem('bw_reset_token');
      setFeedback({ variant: 'success', message: t.auth.resetSuccess });
      window.setTimeout(() => router.push('/login'), 1500);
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
    <section className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <Typography variant="headline-lg" as="h1">
          {t.auth.resetTitle}
        </Typography>
        <Typography variant="body-md" className="text-pretty">
          {t.auth.resetSubtitle}
        </Typography>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        <PasswordField
          id="new-password-input"
          name="password"
          autoComplete="new-password"
          required
          label={t.auth.newPasswordLabel}
          placeholder={t.auth.newPasswordPlaceholder}
          value={password}
          error={passwordError}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          onChange={(e) => {
            setPassword(e.target.value);
            if (passwordError) setPasswordError('');
          }}
        />

        <PasswordRequirements password={password} />

        <PasswordField
          id="confirm-password-input"
          name="password_confirmation"
          autoComplete="new-password"
          required
          label={t.auth.confirmPasswordLabel}
          placeholder={t.auth.confirmPasswordPlaceholder}
          icon={RotateCcw}
          value={confirmPassword}
          error={confirmError}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (confirmError) setConfirmError('');
          }}
        />

        <div className="pt-gutter-sm flex flex-col gap-gutter-sm">
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            <span>{loading ? t.auth.savingPassword : t.auth.savePasswordButton}</span>
            <Check className="w-5 h-5" aria-hidden="true" />
          </Button>

          <Link
            href="/login"
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-md py-gutter-sm rounded-full text-on-surface text-label-md hover:bg-surface-container transition-colors duration-state-change ease-state-change"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t.auth.backToLogin}</span>
          </Link>
        </div>
      </form>
    </section>
  );
}
