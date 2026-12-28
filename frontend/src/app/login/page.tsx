import type { Metadata } from 'next';
import { LoginForm } from '@/components/organisms';
import { AuthLayout } from '@/components/templates';

export const metadata: Metadata = {
  title: 'Connexion — Black & White Burger',
};

export default function LoginPage() {
  return (
    <AuthLayout>
      <LoginForm />
    </AuthLayout>
  );
}
