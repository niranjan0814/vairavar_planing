import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ToastProvider } from '@/components/atoms';
import { I18nProvider } from '@/i18n';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#111111',
};

export const metadata: Metadata = {
  title: 'Black & White Burger — Planning & Pointeuse',
  description: 'Staff scheduling and time clock application.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'B&W Burger',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={inter.variable}>
      <body className="min-h-dvh text-on-surface font-body antialiased">
        <I18nProvider defaultLocale="fr">
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
