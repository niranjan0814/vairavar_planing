'use client';

import { ResetPasswordForm } from '@/components/organisms';
import { AuthLayout } from '@/components/templates';
import { useI18n } from '@/i18n';

export default function ResetPasswordPage() {
  const { t } = useI18n();

  return (
    <AuthLayout
      backHref="/verify-otp"
      headerLabel={t.auth.resetHeaderLabel}
      footerText={t.auth.resetFooter}
      showLanguageSwitcher={false}
    >
      <ResetPasswordForm />
    </AuthLayout>
  );
}
