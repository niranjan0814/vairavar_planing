'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { Maximize2, Minimize2, Pause, Play, RefreshCw } from 'lucide-react';
import {
  AlertBanner,
  Button,
  Card,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  qrApi,
  shopsApi,
  type AuthUser,
  type QrTokenResponse,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

export default function BorneQrPage() {
  const router = useRouter();
  const { setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [qrData, setQrData] = React.useState<QrTokenResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [secondsLeft, setSecondsLeft] = React.useState(0);
  const [clockText, setClockText] = React.useState('');
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const kioskRef = React.useRef<HTMLDivElement | null>(null);

  const fetchToken = React.useCallback(
    async (shopId?: number, silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await qrApi.current(shopId);
        setQrData(res);
        setError(null);
        const diff = Math.max(
          0,
          Math.ceil((new Date(res.expires_at).getTime() - Date.now()) / 1000)
        );
        setSecondsLeft(diff);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        if (!silent) toast.error(msg);
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [t.auth.serverError, toast]
  );

  // Initial auth & shop load
  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'qr.display')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        try {
          if (window.localStorage.getItem('bw_qr_paused') === '1') {
            setPaused(true);
          }
        } catch {
          // ignore storage errors
        }

        if (meRes.user.role.name === 'super_admin') {
          const shopRes = await shopsApi.list({ status: 'active' });
          if (!active) return;
          setShops(shopRes.data);
          if (shopRes.data.length > 0) {
            const firstId = shopRes.data[0].id;
            setSelectedShopId(String(firstId));
            await fetchToken(firstId, true);
          } else {
            setError(t.qr.noShopError);
          }
        } else if (meRes.user.shop) {
          setSelectedShopId(String(meRes.user.shop.id));
          await fetchToken(undefined, true);
        } else {
          setError(t.qr.noShopError);
        }

        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
    // Initial mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown + auto-rotation + local clock
  React.useEffect(() => {
    if (!qrData) return;

    const tick = () => {
      const tz = qrData.shop.timezone || 'Europe/Paris';
      setClockText(
        new Intl.DateTimeFormat('fr-FR', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(new Date())
      );

      if (paused) return;

      const remaining = Math.max(
        0,
        Math.ceil((new Date(qrData.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);

      if (remaining <= 0) {
        const shopIdParam =
          user?.role.name === 'super_admin' && selectedShopId
            ? Number(selectedShopId)
            : undefined;
        void fetchToken(shopIdParam, true);
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [qrData, paused, user, selectedShopId, fetchToken]);

  // Track fullscreen changes
  React.useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function handleShopChange(nextShopId: string) {
    setSelectedShopId(nextShopId);
    if (nextShopId) {
      await fetchToken(Number(nextShopId));
    }
  }

  function handleTogglePause() {
    setPaused((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bw_qr_paused', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  async function handleManualRefresh() {
    const shopIdParam =
      user?.role.name === 'super_admin' && selectedShopId
        ? Number(selectedShopId)
        : undefined;
    await fetchToken(shopIdParam);
  }

  async function toggleFullscreen() {
    if (!kioskRef.current) return;
    if (!document.fullscreenElement) {
      await kioskRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }

  const isSuperAdmin = user?.role.name === 'super_admin';
  const rotationSeconds = qrData?.rotation_seconds ?? 30;
  const progressPct = Math.min(
    100,
    Math.max(0, (secondsLeft / Math.max(1, rotationSeconds)) * 100)
  );

  const shopOptions = React.useMemo(
    () =>
      shops.map((s) => ({
        value: String(s.id),
        label: s.name,
        description: s.address ?? undefined,
      })),
    [shops]
  );

  return (
    <AppShell user={user}>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <Typography variant="headline-lg" as="h1">
            {t.qr.title}
          </Typography>
          <Typography variant="body-md">{t.qr.subtitle}</Typography>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Button
            type="button"
            variant="outline"
            size="md"
            pill={false}
            onClick={handleTogglePause}
          >
            {paused ? (
              <Play className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Pause className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{paused ? t.qr.resumeButton : t.qr.pauseButton}</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="md"
            pill={false}
            onClick={handleManualRefresh}
            disabled={refreshing || (!selectedShopId && isSuperAdmin)}
          >
            <RefreshCw
              className={refreshing ? 'w-4 h-4 animate-spin' : 'w-4 h-4'}
              aria-hidden="true"
            />
            <span>{t.qr.refreshNow}</span>
          </Button>

          <Button
            type="button"
            variant="primary"
            size="md"
            pill={false}
            onClick={toggleFullscreen}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? t.qr.exitFullscreenButton : t.qr.fullscreenButton}
            </span>
          </Button>
        </div>
      </div>

      {/* Super Admin Shop Selector */}
      {isSuperAdmin && shopOptions.length > 0 ? (
        <div className="max-w-[380px]">
          <SelectDropdown
            id="qr-shop-select"
            label={t.qr.selectShopLabel}
            placeholder={t.qr.selectShopPlaceholder}
            options={shopOptions}
            value={selectedShopId}
            onChange={handleShopChange}
          />
        </div>
      ) : null}

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* Kiosk QR Card */}
      <div
        ref={kioskRef}
        className="w-full rounded-[28px] bg-secondary text-on-secondary p-gutter-lg sm:p-10 flex flex-col items-center justify-center gap-gutter-lg shadow-lg"
      >
        <div className="w-full flex items-center justify-between gap-gutter-md">
          <div className="flex flex-col">
            <span className="text-label-sm uppercase tracking-wider text-primary">
              Black &amp; White Burger
            </span>
            <span className="text-headline-sm text-on-secondary">
              {qrData?.shop.name ?? user?.shop?.name ?? '—'}
            </span>
          </div>

          <span className="text-headline-md tabular-nums text-on-secondary font-semibold">
            {clockText || '--:--:--'}
          </span>
        </div>

        {/* QR Frame */}
        <Card className="p-6 sm:p-8 rounded-[24px] bg-surface text-secondary border-none items-center justify-center shadow-sm">
          {loading || !qrData ? (
            <div className="w-[240px] h-[240px] sm:w-[280px] sm:h-[280px] flex items-center justify-center text-body-md text-on-surface-variant">
              {t.qr.loadingQr}
            </div>
          ) : (
            <QRCodeSVG
              value={qrData.token}
              size={280}
              level="M"
              fgColor="currentColor"
              bgColor="transparent"
              className="w-[240px] h-[240px] sm:w-[280px] sm:h-[280px]"
            />
          )}
        </Card>

        {/* Countdown Progress Bar */}
        <div className="w-full max-w-[340px] flex flex-col gap-2">
          <div className="flex items-center justify-between text-body-sm">
            <span className="text-on-secondary/75">
              {paused ? t.qr.pausedLabel : t.qr.expiresIn}
            </span>
            <span className="text-primary font-semibold tabular-nums">
              {paused ? '—' : `${secondsLeft}${t.qr.secondsSuffix}`}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-on-secondary/15 overflow-hidden">
            <div
              className="h-full bg-primary transition-[width] duration-700 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <p className="text-body-md text-on-secondary/80 text-center max-w-[420px]">
          {t.qr.scanInstruction}
        </p>

        {/* Manual code fallback */}
        {qrData ? (
          <div className="flex flex-col items-center gap-1 pt-gutter-sm border-t border-on-secondary/15 w-full max-w-[420px]">
            <span className="text-label-sm text-on-secondary/60 uppercase tracking-wider">
              {t.qr.manualCodeLabel}
            </span>
            <code className="text-body-sm text-on-secondary/90 font-mono break-all text-center select-all">
              {qrData.token}
            </code>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
