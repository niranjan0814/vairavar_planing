'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CameraOff,
  Clock,
  Coffee,
  Delete,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  AlertBanner,
  Avatar,
  Badge,
  Button,
  Card,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { SignaturePad, SwipeAction } from '@/components/molecules';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  kioskApi,
  shopsApi,
  type AuthUser,
  type KioskRosterItem,
  type KioskRosterResponse,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

function formatLocalTime(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '--:--';
  }
}

export default function BornePointagePage() {
  const router = useRouter();
  const { setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [rosterData, setRosterData] = React.useState<KioskRosterResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [clockText, setClockText] = React.useState('');
  const [nowMs, setNowMs] = React.useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [kioskNotice, setKioskNotice] = React.useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  // Active clock-in/out or break modal
  const [selectedRow, setSelectedRow] = React.useState<KioskRosterItem | null>(null);
  const [modalMode, setModalMode] = React.useState<'clock' | 'break'>('clock');
  const [pinDigits, setPinDigits] = React.useState('');
  const [cameraReady, setCameraReady] = React.useState(false);
  const [cameraFailed, setCameraFailed] = React.useState(false);
  const [signatureData, setSignatureData] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const kioskRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const loadRoster = React.useCallback(
    async (shopId?: number, spinner = false) => {
      if (spinner) setRefreshing(true);
      try {
        const res = await kioskApi.roster(shopId);
        setRosterData(res);
        setError(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        if (spinner) toast.error(msg);
      } finally {
        if (spinner) setRefreshing(false);
      }
    },
    [t.auth.serverError, toast]
  );

  // Initial auth & roster load
  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'kiosk.access')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);

        if (meRes.user.role.name === 'super_admin') {
          const shopRes = await shopsApi.list({ status: 'active' });
          if (!active) return;
          setShops(shopRes.data);
          if (shopRes.data.length > 0) {
            const firstId = shopRes.data[0].id;
            setSelectedShopId(String(firstId));
            await loadRoster(firstId);
          }
        } else {
          const sId = meRes.user.shop?.id;
          if (sId) setSelectedShopId(String(sId));
          await loadRoster();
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

  // Live clock display + grace-period live unlock ticker
  React.useEffect(() => {
    const tz = rosterData?.shop.timezone || 'Europe/Paris';
    const updateClock = () => {
      const now = new Date();
      setNowMs(now.getTime());
      setClockText(
        new Intl.DateTimeFormat('fr-FR', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(now)
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, [rosterData?.shop.timezone]);

  // Fullscreen listener
  React.useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Front camera lifecycle when clock modal opens/closes
  React.useEffect(() => {
    if (!selectedRow || modalMode !== 'clock') {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          if (!cancelled) setCameraFailed(true);
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
        setCameraFailed(false);
      } catch {
        if (!cancelled) {
          setCameraReady(false);
          setCameraFailed(true);
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [selectedRow, modalMode]);

  function openModal(row: KioskRosterItem, mode: 'clock' | 'break' = 'clock') {
    setModalMode(mode);
    setPinDigits('');
    setCameraReady(false);
    setCameraFailed(false);
    setSignatureData(null);
    setKioskNotice(null);
    setSelectedRow(row);
  }

  function closeModal() {
    setSelectedRow(null);
    setPinDigits('');
    setSignatureData(null);
  }

  function captureSnapshot(): string | null {
    const video = videoRef.current;
    if (!video || !cameraReady || video.videoWidth === 0) return null;
    const canvas = document.createElement('canvas');
    const targetWidth = 420;
    const targetHeight = Math.round((video.videoHeight / video.videoWidth) * targetWidth);
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    return canvas.toDataURL('image/jpeg', 0.72);
  }

  async function handleBreakConfirm() {
    if (!selectedRow) return;
    if (selectedRow.user.has_kiosk_pin && pinDigits.length < 4) {
      toast.error(t.kiosk.pinRequiredError);
      return;
    }

    const shopIdParam =
      user?.role.name === 'super_admin' && selectedShopId
        ? Number(selectedShopId)
        : undefined;

    setSubmitting(true);
    try {
      const res = await kioskApi.toggleBreak({
        shop_id: shopIdParam,
        user_id: selectedRow.user.id,
        pin: selectedRow.user.has_kiosk_pin ? pinDigits : undefined,
      });
      const msg =
        res.action === 'break_start'
          ? t.kiosk.breakStartedSuccess
          : t.kiosk.breakEndedSuccess;
      toast.success(msg);
      if (isFullscreen) setKioskNotice({ variant: 'success', message: msg });
      closeModal();
      await loadRoster(shopIdParam);
    } catch (err) {
      setPinDigits('');
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      toast.error(msg);
      if (isFullscreen) setKioskNotice({ variant: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSwipeComplete() {
    if (!selectedRow) return;

    if (selectedRow.user.has_kiosk_pin && pinDigits.length < 4) {
      toast.error(t.kiosk.pinRequiredError);
      return;
    }

    if (!signatureData) {
      toast.error(t.kiosk.signatureRequiredError);
      return;
    }

    const photoBase64 = captureSnapshot();
    const shopIdParam =
      user?.role.name === 'super_admin' && selectedShopId
        ? Number(selectedShopId)
        : undefined;

    setSubmitting(true);
    try {
      const res = await kioskApi.clock({
        shop_id: shopIdParam,
        user_id: selectedRow.user.id,
        pin: selectedRow.user.has_kiosk_pin ? pinDigits : undefined,
        photo_base64: photoBase64,
        signature_base64: signatureData,
      });

      const msg =
        res.action === 'clock_in' ? t.kiosk.clockInSuccess : t.kiosk.clockOutSuccess;
      toast.success(msg);
      if (isFullscreen) setKioskNotice({ variant: 'success', message: msg });
      closeModal();
      await loadRoster(shopIdParam);
    } catch (err) {
      setPinDigits('');
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      toast.error(msg);
      if (isFullscreen) setKioskNotice({ variant: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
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
  const tz = rosterData?.shop.timezone || 'Europe/Paris';
  const roster = rosterData?.roster ?? [];

  // Only show shifts that are:
  // 1) Currently clocked in (active_entry !== null — always visible for break / clock-out)
  // 2) Within the active clock-in window: opens_at <= now < shift.end_at (and not completed)
  // Shifts before their grace period OR already ended are completely hidden.
  const visibleRoster = roster.filter((row) => {
    if (row.active_entry) return true;
    if (row.completed) return false;
    const opensAtMs = row.opens_at ? new Date(row.opens_at).getTime() : null;
    const shiftEndMs = row.shift ? new Date(row.shift.end_at).getTime() : null;
    if (nowMs !== null && opensAtMs !== null && shiftEndMs !== null) {
      return nowMs >= opensAtMs && nowMs < shiftEndMs;
    }
    return row.can_clock_in === true;
  });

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
            {t.kiosk.title}
          </Typography>
          <Typography variant="body-md">{t.kiosk.subtitle}</Typography>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {hasPermission(user, 'qr.display') ? (
            <Link
              href="/borne-qr"
              className="inline-flex items-center gap-gutter-sm h-9 px-3.5 rounded-md border border-outline-variant bg-surface text-on-surface text-[13px] leading-[18px] font-medium hover:bg-surface-container transition-colors whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span>{t.kiosk.qrModeButton}</span>
            </Link>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="md"
            pill={false}
            disabled={refreshing || loading}
            onClick={() =>
              loadRoster(
                isSuperAdmin && selectedShopId ? Number(selectedShopId) : undefined,
                true
              )
            }
          >
            <RefreshCw
              className={refreshing ? 'w-4 h-4 animate-spin' : 'w-4 h-4'}
              aria-hidden="true"
            />
            <span>{t.kiosk.refreshButton}</span>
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
            <span>
              {isFullscreen ? t.kiosk.exitFullscreenButton : t.kiosk.fullscreenButton}
            </span>
          </Button>
        </div>
      </div>

      {isSuperAdmin && shopOptions.length > 0 ? (
        <div className="max-w-[380px]">
          <SelectDropdown
            id="kiosk-shop-select"
            label={t.kiosk.selectShopLabel}
            options={shopOptions}
            value={selectedShopId}
            onChange={(val) => {
              setSelectedShopId(val);
              if (val) void loadRoster(Number(val), true);
            }}
          />
        </div>
      ) : null}

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* Kiosk Board */}
      <div
        ref={kioskRef}
        className="relative rounded-[14px] bg-surface border border-outline-variant p-gutter-lg flex flex-col gap-gutter-lg overflow-y-auto"
      >
        {/* Top Banner inside Kiosk */}
        <div className="rounded-[12px] bg-secondary text-on-secondary px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-label-sm uppercase tracking-wider text-primary">
              Black &amp; White Burger
            </span>
            <span className="text-headline-sm text-on-secondary">
              {rosterData?.shop.name ?? user?.shop?.name ?? '—'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-headline-md tabular-nums font-semibold">
              {clockText || '--:--:--'}
            </span>
            {isFullscreen ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                pill={false}
                onClick={toggleFullscreen}
              >
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.kiosk.exitFullscreenButton}</span>
              </Button>
            ) : null}
          </div>
        </div>

        {isFullscreen && kioskNotice ? (
          <AlertBanner
            variant={kioskNotice.variant}
            message={kioskNotice.message}
          />
        ) : null}

        {/* Staff List */}
        {loading ? (
          <Typography variant="body-md" className="text-center py-gutter-lg">
            {t.auth.loadingSession}
          </Typography>
        ) : visibleRoster.length === 0 ? (
          <Typography variant="body-md" className="text-center py-gutter-lg">
            {t.kiosk.emptyRoster}
          </Typography>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            {visibleRoster.map((row) => {
              const isWorking = Boolean(row.active_entry);
              return (
                <div
                  key={row.row_key}
                  className="rounded-[12px] border border-outline-variant bg-surface p-gutter-md flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={row.user.name} size="md" tone="primary" />
                    <div className="flex flex-col min-w-0 gap-0.5">
                      <Typography variant="title-md" as="span" className="truncate">
                        {row.user.name}
                      </Typography>
                      {row.shift ? (
                        <span className="text-body-sm text-on-surface-variant tabular-nums">
                          {formatLocalTime(row.shift.start_at, tz)} –{' '}
                          {formatLocalTime(row.shift.end_at, tz)}
                          {row.shift.position ? ` • ${row.shift.position}` : ''}
                        </span>
                      ) : null}
                      <div className="pt-0.5 flex flex-wrap items-center gap-1">
                        {isWorking && row.active_entry ? (
                          row.active_entry.is_on_break ? (
                            <Badge variant="warning">
                              <Coffee className="w-3 h-3 mr-1 inline" aria-hidden="true" />
                              {t.kiosk.statusOnBreak}
                            </Badge>
                          ) : (
                            <Badge
                              variant="success"
                              className="bg-success-container text-on-success-container"
                            >
                              <Clock className="w-3 h-3 mr-1 inline" aria-hidden="true" />
                              {t.kiosk.statusWorking}{' '}
                              {formatLocalTime(row.active_entry.clock_in_at, tz)}
                            </Badge>
                          )
                        ) : row.completed ? (
                          <Badge variant="neutral">{t.kiosk.statusCompleted}</Badge>
                        ) : (
                          <Badge variant="warning">{t.kiosk.statusScheduled}</Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isWorking && row.active_entry ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="md"
                          pill={false}
                          onClick={() => openModal(row, 'break')}
                        >
                          <Coffee className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {row.active_entry.is_on_break
                              ? t.kiosk.endBreakAction
                              : t.kiosk.startBreakAction}
                          </span>
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="md"
                          pill={false}
                          onClick={() => openModal(row, 'clock')}
                        >
                          {t.kiosk.clockOutAction}
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        pill={false}
                        onClick={() => openModal(row, 'clock')}
                      >
                        {t.kiosk.clockInAction}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {/* Swipe + Auto-Photo + Signature Modal (inside kioskRef so it renders in Fullscreen!) */}
        {selectedRow ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/60 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
          >
            <Card className="w-full max-w-[460px] max-h-[92dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={selectedRow.user.name} size="sm" tone="primary" />
                  <div className="flex flex-col min-w-0">
                    <Typography variant="title-md" as="h2" className="truncate">
                      {selectedRow.user.name}
                    </Typography>
                    {selectedRow.shift ? (
                      <span className="text-body-sm text-on-surface-variant tabular-nums">
                        {formatLocalTime(selectedRow.shift.start_at, tz)} –{' '}
                        {formatLocalTime(selectedRow.shift.end_at, tz)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {isFullscreen && kioskNotice?.variant === 'error' ? (
                <AlertBanner variant="error" message={kioskNotice.message} />
              ) : null}

            {/* Front Camera Preview (Auto-captures on swipe in clock mode) */}
            {modalMode === 'clock' ? (
              <div className="relative w-full aspect-[4/3] rounded-[12px] bg-secondary overflow-hidden flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={
                    cameraReady
                      ? 'w-full h-full object-cover scale-x-[-1]'
                      : 'hidden'
                  }
                />
                {!cameraReady ? (
                  <div className="flex flex-col items-center gap-2 px-4 text-center text-on-secondary/75">
                    {cameraFailed ? (
                      <CameraOff className="w-7 h-7" aria-hidden="true" />
                    ) : (
                      <Camera className="w-7 h-7 animate-pulse" aria-hidden="true" />
                    )}
                    <span className="text-body-sm">
                      {cameraFailed ? t.kiosk.cameraUnavailable : '…'}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 4-Digit Touch PIN Keypad when user has PIN configured */}
            {selectedRow.user.has_kiosk_pin ? (
              <div className="flex flex-col items-center gap-2.5">
                <span className="text-label-md text-on-surface">
                  {t.kiosk.pinPromptLabel}
                </span>
                <div className="flex items-center gap-3">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`w-10 h-10 rounded-[12px] border flex items-center justify-center text-headline-sm ${
                        idx < pinDigits.length
                          ? 'border-secondary bg-secondary text-on-secondary'
                          : 'border-outline-variant bg-surface-container'
                      }`}
                    >
                      {idx < pinDigits.length ? '•' : ''}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 w-full max-w-[240px]">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(
                    (key, idx) =>
                      key === '' ? (
                        <div key={idx} />
                      ) : key === 'del' ? (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPinDigits((p) => p.slice(0, -1))}
                          aria-label="Backspace"
                          className="h-11 rounded-[12px] border border-outline-variant bg-surface hover:bg-surface-container flex items-center justify-center cursor-pointer"
                        >
                          <Delete className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setPinDigits((p) => (p.length < 4 ? p + key : p))
                          }
                          className="h-11 rounded-[12px] border border-outline-variant bg-surface hover:bg-surface-container text-title-md tabular-nums cursor-pointer"
                        >
                          {key}
                        </button>
                      )
                  )}
                </div>
              </div>
            ) : null}

            {/* Signature Pad on both Clock-In and Clock-Out */}
            {modalMode === 'clock' ? (
              <SignaturePad
                label={t.kiosk.signatureLabel}
                hint={t.kiosk.signatureHint}
                clearLabel={t.kiosk.signatureClear}
                onChange={(val) => setSignatureData(val)}
              />
            ) : null}

            {/* Action Control */}
            {modalMode === 'break' ? (
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                disabled={
                  submitting ||
                  Boolean(selectedRow.user.has_kiosk_pin && pinDigits.length < 4)
                }
                onClick={handleBreakConfirm}
              >
                <Coffee className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? t.kiosk.savingLabel
                    : selectedRow.active_entry?.is_on_break
                      ? t.kiosk.confirmBreakEnd
                      : t.kiosk.confirmBreakStart}
                </span>
              </Button>
            ) : (
              <SwipeAction
                label={
                  submitting
                    ? t.kiosk.savingLabel
                    : selectedRow.active_entry
                      ? t.kiosk.swipeToClockOut
                      : t.kiosk.swipeToClockIn
                }
                tone={selectedRow.active_entry ? 'dark' : 'primary'}
                loading={submitting}
                disabled={
                  !signatureData ||
                  Boolean(selectedRow.user.has_kiosk_pin && pinDigits.length < 4)
                }
                onComplete={handleSwipeComplete}
              />
            )}
          </Card>
        </div>
      ) : null}
      </div>
    </AppShell>
  );
}
