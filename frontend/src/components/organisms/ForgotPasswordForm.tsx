'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Mail, Send } from 'lucide-react';
import { AlertBanner, Button, Typography } from '@/components/atoms';
import { FormField } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { ApiError, authApi } from '@/lib/api';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [emailError, setEmailError] = React.useState('');
  const [errorBanner, setErrorBanner] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorBanner('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError(t.auth.emailError);
      return;
    }

    setEmailError('');
    setLoading(true);
    try {
      await authApi.sendResetOtp(trimmedEmail);
      window.sessionStorage.setItem('bw_reset_email', trimmedEmail);
      router.push('/verify-otp');
    } catch (error) {
      setErrorBanner(
        error instanceof ApiError
          ? error.status >= 500
            ? t.auth.serverError
            : error.message
          : t.auth.networkError
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <Typography variant="headline-lg" as="h1">
          {t.auth.forgotTitle}
        </Typography>
        <Typography variant="body-md" className="text-pretty">
          {t.auth.forgotSubtitle}
        </Typography>
      </div>

      {errorBanner ? <AlertBanner variant="error" message={errorBanner} /> : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        <FormField
          id="forgot-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          label={t.auth.emailLabel}
          placeholder={t.auth.emailPlaceholder}
          icon={Mail}
          value={email}
          error={emailError}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError('');
            if (errorBanner) setErrorBanner('');
          }}
        />

        <div className="pt-gutter-sm flex flex-col gap-gutter-sm">
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            <span>{loading ? t.auth.sendingCode : t.auth.sendCodeButton}</span>
            <Send className="w-4 h-4" aria-hidden="true" />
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
