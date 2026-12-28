'use client';

import { ForgotPasswordForm } from '@/components/organisms';
import { AuthLayout } from '@/components/templates';
import { useI18n } from '@/i18n';

export default function ForgotPasswordPage() {
  const { t } = useI18n();

  return (
    <AuthLayout
      backHref="/login"
      headerLabel={t.auth.forgotHeaderLabel}
      footerText={t.auth.forgotFooter}
      showLanguageSwitcher={false}
    >
      <ForgotPasswordForm />
    </AuthLayout>
  );
}
