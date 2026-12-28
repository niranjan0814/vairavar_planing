'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Flashlight, Keyboard, QrCode } from 'lucide-react';
import { AlertBanner, Button, Input, Typography } from '@/components/atoms';
import { useI18n } from '@/i18n';
import { ApiError, timeEntriesApi } from '@/lib/api';

export default function ScannerQrPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [error, setError] = React.useState('');
  const [cameraFailed, setCameraFailed] = React.useState(false);
  const [showManual, setShowManual] = React.useState(false);
  const [manualToken, setManualToken] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const handledRef = React.useRef(false);

  const submitToken = React.useCallback(
    async (rawToken: string) => {
      const token = rawToken.trim();
      if (!token || handledRef.current) return;
      handledRef.current = true;
      setSubmitting(true);
      setError('');

      try {
        const res = await timeEntriesApi.clock(token);
        window.sessionStorage.setItem('bw_last_clock', JSON.stringify(res));
        router.replace('/confirmation-pointage');
      } catch (err) {
        handledRef.current = false;
        setSubmitting(false);
        setError(
          err instanceof ApiError
            ? err.status >= 500
              ? t.auth.serverError
              : err.message
            : t.auth.networkError
        );
      }
    },
    [router, t.auth.networkError, t.auth.serverError]
  );

  React.useEffect(() => {
    let active = true;
    let scannerInstance: { stop: () => Promise<void>; clear: () => void } | null =
      null;

    async function startScanner() {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;

        const scanner = new Html5Qrcode('qr-reader');
        scannerInstance = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 },
          (decodedText: string) => {
            void submitToken(decodedText);
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
      } catch {
        if (active) {
          setCameraFailed(true);
          setShowManual(true);
        }
      }
    }

    void startScanner();

    return () => {
      active = false;
      if (scannerInstance) {
        scannerInstance
          .stop()
          .then(() => scannerInstance?.clear())
          .catch(() => {});
      }
    };
  }, [submitToken]);

  async function handleManualSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manualToken.trim()) return;
    await submitToken(manualToken);
  }

  return (
    <div className="h-dvh w-full bg-secondary text-on-secondary flex justify-center overflow-hidden">
      <div className="h-full w-full max-w-[440px] flex flex-col justify-between px-page-margin pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]">
        {/* Top Bar */}
        <header className="shrink-0 flex items-center justify-between gap-gutter-sm py-gutter-sm">
          <Link
            href="/accueil"
            aria-label={t.common.back}
            className="inline-flex items-center justify-center w-[42px] h-[42px] rounded-full bg-on-secondary/10 border border-on-secondary/15 text-on-secondary hover:bg-on-secondary/20 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>

          <Typography
            variant="title-md"
            as="h1"
            className="text-on-secondary"
          >
            {t.scanner.title}
          </Typography>

          <div
            aria-hidden="true"
            className="inline-flex items-center justify-center w-[42px] h-[42px] rounded-full bg-on-secondary/10 border border-on-secondary/15 text-on-secondary/60"
          >
            <Flashlight className="w-5 h-5" />
          </div>
        </header>

        {/* Center Viewfinder + Instructions */}
        <main className="flex-1 overflow-y-auto flex flex-col items-center justify-center gap-gutter-lg py-gutter-md">
          <div className="relative w-[260px] h-[260px] rounded-[24px] bg-on-secondary/5 overflow-hidden flex items-center justify-center">
            <div id="qr-reader" className="w-full h-full object-cover" />

            {/* Amber Corner Brackets */}
            <span className="pointer-events-none absolute top-0 left-0 w-10 h-10 border-t-4 border-l-4 border-primary rounded-tl-[24px]" />
            <span className="pointer-events-none absolute top-0 right-0 w-10 h-10 border-t-4 border-r-4 border-primary rounded-tr-[24px]" />
            <span className="pointer-events-none absolute bottom-0 left-0 w-10 h-10 border-b-4 border-l-4 border-primary rounded-bl-[24px]" />
            <span className="pointer-events-none absolute bottom-0 right-0 w-10 h-10 border-b-4 border-r-4 border-primary rounded-br-[24px]" />

            {/* Center placeholder icon when camera unavailable */}
            {cameraFailed ? (
              <QrCode
                className="pointer-events-none absolute w-14 h-14 text-on-secondary/35"
                aria-hidden="true"
              />
            ) : (
              <span className="pointer-events-none absolute inset-x-5 h-[2px] rounded-full bg-primary shadow-[0_0_14px_var(--color-primary)] animate-qr-scan" />
            )}
          </div>

          <div className="flex flex-col items-center text-center gap-2 max-w-[320px]">
            <Typography variant="title-md" as="h2" className="text-on-secondary">
              {t.scanner.aimTitle}
            </Typography>
            <p className="text-body-sm text-on-secondary/75">
              {cameraFailed ? t.scanner.cameraUnavailable : t.scanner.aimSubtitle}
            </p>
          </div>

          {error ? (
            <div className="w-full">
              <AlertBanner variant="error" message={error} />
            </div>
          ) : null}

          {showManual ? (
            <form
              onSubmit={handleManualSubmit}
              className="w-full flex flex-col gap-gutter-sm"
            >
              <Input
                id="manual-qr-token"
                type="text"
                value={manualToken}
                placeholder={t.scanner.manualPlaceholder}
                onChange={(e) => setManualToken(e.target.value)}
                className="bg-surface text-on-surface"
              />
              <Button type="submit" variant="primary" fullWidth disabled={submitting}>
                {submitting ? t.scanner.submitting : t.scanner.manualSubmit}
              </Button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowManual(true)}
              className="inline-flex items-center gap-2 text-label-sm text-on-secondary/80 hover:text-on-secondary underline underline-offset-4 cursor-pointer"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span>{t.scanner.manualToggle}</span>
            </button>
          )}
        </main>

        {/* Bottom Cancel Button */}
        <footer className="shrink-0 pt-gutter-sm">
          <Link
            href="/accueil"
            className="w-full min-h-[56px] inline-flex items-center justify-center rounded-full bg-primary text-on-primary text-label-lg hover:bg-primary-hover transition-colors"
          >
            {t.scanner.cancelButton}
          </Link>
        </footer>
      </div>
    </div>
  );
}
