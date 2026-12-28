'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, RotateCw } from 'lucide-react';
import { AlertBanner, Button, Typography } from '@/components/atoms';
import { OtpInput } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { ApiError, authApi } from '@/lib/api';

const RESEND_SECONDS = 45;

const emptySubscribe = () => () => {};

export function VerifyOtpForm() {
  const { t } = useI18n();
  const router = useRouter();
  const email = React.useSyncExternalStore(
    emptySubscribe,
    () => window.sessionStorage.getItem('bw_reset_email') ?? '',
    () => ''
  );
  const [otp, setOtp] = React.useState('');
  const [otpError, setOtpError] = React.useState('');
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [secondsLeft, setSecondsLeft] = React.useState(RESEND_SECONDS);

  React.useEffect(() => {
    if (!window.sessionStorage.getItem('bw_reset_email')) {
      router.replace('/forgot-password');
    }
  }, [router]);

  React.useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (otp.length !== 6) {
      setOtpError(t.auth.otpIncompleteError);
      return;
    }

    if (!email) {
      setFeedback({ variant: 'error', message: t.auth.missingSessionError });
      return;
    }

    setOtpError('');
    setLoading(true);
    try {
      const response = await authApi.verifyResetOtp(email, otp);
      window.sessionStorage.setItem('bw_reset_token', response.reset_token);
      router.push('/reset-password');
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

  async function handleResend() {
    if (secondsLeft > 0 || !email) return;
    setFeedback(null);
    try {
      await authApi.sendResetOtp(email);
      setSecondsLeft(RESEND_SECONDS);
      setFeedback({ variant: 'success', message: t.auth.resendSuccess });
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
    }
  }

  return (
    <section className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <Typography variant="headline-lg" as="h1">
          {t.auth.otpTitle}
        </Typography>
        <Typography variant="body-md" className="text-pretty">
          {t.auth.otpSubtitlePrefix}{' '}
          <strong className="font-semibold text-on-surface">
            {email || '…'}
          </strong>
          .
        </Typography>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-lg">
        <OtpInput
          id="otp-input"
          label={t.auth.otpLabel}
          value={otp}
          error={otpError}
          onChange={(val) => {
            setOtp(val);
            if (otpError) setOtpError('');
            if (feedback?.variant === 'error') setFeedback(null);
          }}
        />

        <div className="flex flex-col gap-gutter-sm">
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            <span>{loading ? t.auth.verifyingCode : t.auth.verifyCodeButton}</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="tertiary"
            fullWidth
            disabled={secondsLeft > 0}
            onClick={handleResend}
          >
            <RotateCw className="w-4 h-4" aria-hidden="true" />
            <span className="tabular-nums">
              {secondsLeft > 0
                ? `${t.auth.resendCode} (${secondsLeft} s)`
                : t.auth.resendCode}
            </span>
          </Button>
        </div>
      </form>
    </section>
  );
}
