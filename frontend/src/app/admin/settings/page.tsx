'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Database, Download, Save } from 'lucide-react';
import {
  AlertBanner,
  Button,
  Card,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { FormField } from '@/components/molecules';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  backupApi,
  settingsApi,
  shopsApi,
  type AuthUser,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

function computePreviewTime(graceMinutes: number): string {
  const baseMinutes = 17 * 60; // 17:00
  const clamped = Math.max(0, Math.min(180, Number.isFinite(graceMinutes) ? graceMinutes : 30));
  const openMinutes = baseMinutes - clamped;
  const h = Math.floor(openMinutes / 60);
  const m = openMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const { setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [shopName, setShopName] = React.useState('');
  const [graceMinutes, setGraceMinutes] = React.useState('30');
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [downloadingKey, setDownloadingKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadSettings = React.useCallback(
    async (shopId?: number) => {
      try {
        const res = await settingsApi.get(shopId);
        setShopName(res.shop.name);
        setGraceMinutes(String(res.shop.clock_in_grace_minutes));
        setError(null);
      } catch (err) {
        setError(
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError
        );
      }
    },
    [t.auth.serverError]
  );

  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'settings.manage')) {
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
            await loadSettings(firstId);
          }
        } else {
          await loadSettings();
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

  async function handleShopChange(nextId: string) {
    setSelectedShopId(nextId);
    if (nextId) {
      await loadSettings(Number(nextId));
    }
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numeric = Number(graceMinutes);
    if (!Number.isInteger(numeric) || numeric < 0 || numeric > 180) {
      toast.error(t.settings.rangeError);
      return;
    }

    setSaving(true);
    try {
      const res = await settingsApi.update({
        shop_id:
          user?.role.name === 'super_admin' && selectedShopId
            ? Number(selectedShopId)
            : undefined,
        clock_in_grace_minutes: numeric,
      });
      setGraceMinutes(String(res.shop.clock_in_grace_minutes));
      toast.success(t.settings.savedSuccess);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setSaving(false);
    }
  }

  const isSuperAdmin = user?.role.name === 'super_admin';
  const canExport = hasPermission(user, 'reports.export');

  async function handleDbBackup() {
    setDownloadingKey('db');
    try {
      await backupApi.downloadDatabase();
      toast.success(t.settings.downloadSuccess);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setDownloadingKey(null);
    }
  }

  async function handleCsvExport(
    type: 'planning' | 'time_entries' | 'labor_cost' | 'audit_logs'
  ) {
    setDownloadingKey(type);
    try {
      await backupApi.exportCsv(type, {
        shop_id: isSuperAdmin && selectedShopId ? Number(selectedShopId) : undefined,
      });
      toast.success(t.settings.downloadSuccess);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setDownloadingKey(null);
    }
  }
  const shopOptions = React.useMemo(
    () =>
      shops.map((s) => ({
        value: String(s.id),
        label: s.name,
        description: s.address ?? undefined,
      })),
    [shops]
  );

  const previewTime = computePreviewTime(Number(graceMinutes));

  return (
    <AppShell user={user}>
      <div className="flex flex-col gap-1">
        <Typography variant="headline-lg" as="h1">
          {t.settings.title}
        </Typography>
        <Typography variant="body-md">
          {shopName ? `${shopName} — ${t.settings.subtitle}` : t.settings.subtitle}
        </Typography>
      </div>

      {isSuperAdmin && shopOptions.length > 0 ? (
        <div className="max-w-[380px]">
          <SelectDropdown
            id="settings-shop-select"
            label={t.settings.selectShopLabel}
            options={shopOptions}
            value={selectedShopId}
            onChange={handleShopChange}
          />
        </div>
      ) : null}

      {error ? <AlertBanner variant="error" message={error} /> : null}

      <Card className="p-gutter-lg rounded-[20px] gap-gutter-md max-w-[580px]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-md bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" aria-hidden="true" />
          </div>
          <Typography variant="headline-sm" as="h2">
            {t.settings.cardTitle}
          </Typography>
        </div>

        {loading ? (
          <Typography variant="body-md">{t.auth.loadingSession}</Typography>
        ) : (
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
            <FormField
              id="grace-minutes-input"
              type="number"
              min="0"
              max="180"
              step="1"
              required
              pill={false}
              label={t.settings.graceLabel}
              value={graceMinutes}
              onChange={(e) => setGraceMinutes(e.target.value)}
              className="min-h-[46px] text-body-md bg-surface max-w-[200px]"
            />

            <Typography variant="body-sm">{t.settings.graceHint}</Typography>

            <div className="rounded-[14px] bg-surface-container px-4 py-3 text-body-sm text-on-surface">
              {t.settings.examplePrefix}{' '}
              <span className="font-semibold tabular-nums text-primary">
                {previewTime}
              </span>
              .
            </div>

            <div className="flex items-center justify-end pt-1">
              <Button
                type="submit"
                variant="primary"
                size="md"
                pill={false}
                disabled={saving}
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>
                  {saving ? t.settings.savingButton : t.settings.saveButton}
                </span>
              </Button>
            </div>
          </form>
        )}
      </Card>

      {(isSuperAdmin || canExport) ? (
        <Card className="p-gutter-lg rounded-[20px] gap-gutter-md max-w-[580px]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-secondary text-on-secondary flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <Typography variant="headline-sm" as="h2">
                {t.settings.backupCardTitle}
              </Typography>
              <Typography variant="body-sm">
                {t.settings.backupCardSubtitle}
              </Typography>
            </div>
          </div>

          {isSuperAdmin ? (
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                pill={false}
                disabled={downloadingKey !== null}
                onClick={handleDbBackup}
                className="w-fit"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>
                  {downloadingKey === 'db'
                    ? t.settings.downloadingLabel
                    : t.settings.downloadDbButton}
                </span>
              </Button>
              <Typography variant="body-sm">{t.settings.dbBackupHint}</Typography>
            </div>
          ) : null}

          {canExport ? (
            <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
              <span className="text-label-md font-medium text-on-surface">
                {t.settings.exportSectionLabel}
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: 'planning', label: t.settings.exportPlanning },
                    { key: 'time_entries', label: t.settings.exportTimeEntries },
                    { key: 'labor_cost', label: t.settings.exportLaborCost },
                    { key: 'audit_logs', label: t.settings.exportAuditLogs },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.key}
                    type="button"
                    variant="outline"
                    size="sm"
                    pill={false}
                    disabled={downloadingKey !== null}
                    onClick={() => handleCsvExport(item.key)}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {downloadingKey === item.key
                        ? t.settings.downloadingLabel
                        : item.label}
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}
    </AppShell>
  );
}
