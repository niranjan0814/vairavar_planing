'use client';

import { VerifyOtpForm } from '@/components/organisms';
import { AuthLayout } from '@/components/templates';
import { useI18n } from '@/i18n';

export default function VerifyOtpPage() {
  const { t } = useI18n();

  return (
    <AuthLayout
      backHref="/forgot-password"
      headerLabel={t.auth.otpHeaderLabel}
      footerText={t.auth.otpFooter}
      showLanguageSwitcher={false}
    >
      <VerifyOtpForm />
    </AuthLayout>
  );
}
