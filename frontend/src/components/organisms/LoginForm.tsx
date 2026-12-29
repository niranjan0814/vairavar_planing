'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Mail } from 'lucide-react';
import { AlertBanner, Button, Typography } from '@/components/atoms';
import { FormField, PasswordField, PasswordRequirements } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { ApiError, authApi, type AuthUser } from '@/lib/api';
import { checkPasswordStrength } from '@/lib/password';
import { getLandingRoute } from '@/lib/permissions';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FeedbackState {
  variant: 'error' | 'success' | 'warning';
  message: string;
}

export function LoginForm() {
  const { t, setLocale } = useI18n();
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [emailError, setEmailError] = React.useState('');
  const [passwordError, setPasswordError] = React.useState('');
  const [feedback, setFeedback] = React.useState<FeedbackState | null>(null);
  const [loading, setLoading] = React.useState(false);

  // Post-login skippable default-password prompt state
  const [loggedInUser, setLoggedInUser] = React.useState<AuthUser | null>(null);
  const [showTempPrompt, setShowTempPrompt] = React.useState(false);
  const [showChangeForm, setShowChangeForm] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const trimmedEmail = email.trim();
    const isEmailValid = EMAIL_PATTERN.test(trimmedEmail);
    const isPasswordValid = password.length > 0;

    setEmailError(isEmailValid ? '' : t.auth.emailError);
    setPasswordError(isPasswordValid ? '' : t.auth.passwordError);

    if (!isEmailValid || !isPasswordValid) {
      setFeedback({
        variant: 'error',
        message: t.auth.validationError,
      });
      return;
    }

    setLoading(true);
    try {
      const response = await authApi.login(trimmedEmail, password);
      if (response.user.locale === 'fr' || response.user.locale === 'en') {
        setLocale(response.user.locale);
      }
      setLoggedInUser(response.user);
      if (response.must_change_password) {
        setCurrentPassword(password);
        setShowTempPrompt(true);
      } else {
        router.push(getLandingRoute(response.user));
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setFeedback({
          variant: 'error',
          message:
            error.status >= 500
              ? t.auth.serverError
              : error.status === 422
                ? t.auth.invalidCredentials
                : error.message,
        });
      } else {
        setFeedback({
          variant: 'error',
          message: t.auth.networkError,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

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
      router.push(getLandingRoute(loggedInUser));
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

  if (loggedInUser && showTempPrompt) {
    return (
      <section className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <Typography variant="headline-lg" as="h1">
            {t.auth.tempPasswordTitle}
          </Typography>
          <Typography variant="body-md" className="text-pretty">
            {t.auth.tempPasswordDesc}
          </Typography>
        </div>

        {feedback ? (
          <AlertBanner variant={feedback.variant} message={feedback.message} />
        ) : null}

        {showChangeForm ? (
          <form onSubmit={handleChangePassword} className="flex flex-col gap-gutter-md">
            <PasswordField
              id="current-password"
              label={t.auth.currentPasswordLabel}
              placeholder={t.auth.currentPasswordPlaceholder}
              value={currentPassword}
              showLabel={t.auth.showPassword}
              hideLabel={t.auth.hidePassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <PasswordField
              id="new-password"
              label={t.auth.newPasswordLabel}
              placeholder={t.auth.newPasswordPlaceholder}
              value={newPassword}
              showLabel={t.auth.showPassword}
              hideLabel={t.auth.hidePassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <PasswordRequirements password={newPassword} />
            <PasswordField
              id="confirm-password"
              label={t.auth.confirmPasswordLabel}
              placeholder={t.auth.confirmPasswordPlaceholder}
              value={confirmPassword}
              showLabel={t.auth.showPassword}
              hideLabel={t.auth.hidePassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <Button type="submit" variant="primary" fullWidth disabled={loading}>
              <span>{loading ? t.auth.savingPassword : t.auth.savePasswordButton}</span>
              <Check className="w-5 h-5" aria-hidden="true" />
            </Button>
          </form>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            <Button
              type="button"
              variant="primary"
              fullWidth
              onClick={() => setShowChangeForm(true)}
            >
              <span>{t.auth.changeNowButton}</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Button>
          </div>
        )}

        <Button
          type="button"
          variant="tertiary"
          fullWidth
          onClick={() => {
            router.push(getLandingRoute(loggedInUser));
          }}
        >
          <span className="underline underline-offset-4">{t.auth.skipButton}</span>
        </Button>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col gap-gutter-xs">
        <Typography variant="headline-lg" as="h1">
          {t.auth.loginTitle}
        </Typography>
        <Typography variant="body-md" className="text-pretty">
          {t.auth.loginSubtitle}
        </Typography>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        <FormField
          id="email-input"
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
          onChange={(event) => {
            setEmail(event.target.value);
            if (emailError) setEmailError('');
            if (feedback?.variant === 'error') setFeedback(null);
          }}
        />

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="password-input" className="text-label-md text-on-surface">
              {t.auth.passwordLabel}
              <span className="text-error ml-0.5">*</span>
            </label>
            <Link
              href="/forgot-password"
              className="hidden lg:inline text-body-sm text-on-surface-variant underline underline-offset-4 hover:text-on-surface transition-colors"
            >
              {t.auth.forgotPassword}
            </Link>
          </div>
          <PasswordField
            id="password-input"
            name="password"
            autoComplete="current-password"
            required
            placeholder={t.auth.passwordPlaceholder}
            value={password}
            error={passwordError}
            showLabel={t.auth.showPassword}
            hideLabel={t.auth.hidePassword}
            onChange={(event) => {
              setPassword(event.target.value);
              if (passwordError) setPasswordError('');
              if (feedback?.variant === 'error') setFeedback(null);
            }}
          />
        </div>

        <div className="pt-gutter-sm flex flex-col gap-gutter-sm">
          <Button type="submit" variant="primary" fullWidth disabled={loading}>
            <span>{loading ? t.auth.submitting : t.auth.submitButton}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          <Link
            href="/forgot-password"
            className="lg:hidden w-full inline-flex items-center justify-center min-h-[44px] px-gutter-md py-gutter-sm rounded-full bg-transparent text-on-surface text-label-md hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary transition-colors duration-state-change ease-state-change"
          >
            <span className="underline underline-offset-4">
              {t.auth.forgotPassword}
            </span>
          </Link>
        </div>
      </form>
    </section>
  );
}
