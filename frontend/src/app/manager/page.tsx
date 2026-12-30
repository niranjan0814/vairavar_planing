'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarRange,
  ClipboardCheck,
  Clock,
  QrCode,
  RefreshCw,
  Store,
  Users,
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
import { PageHeader } from '@/components/molecules';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  dashboardApi,
  shopsApi,
  type AuthUser,
  type DashboardTodayResponse,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

function formatHours(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}`;
}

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

export default function ManagerDashboardPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [data, setData] = React.useState<DashboardTodayResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadDashboard = React.useCallback(
    async (shopId?: number, showSpinner = false) => {
      if (showSpinner) setRefreshing(true);
      try {
        const res = await dashboardApi.today(shopId);
        setData(res);
        setError(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        if (showSpinner) toast.error(msg);
      } finally {
        if (showSpinner) setRefreshing(false);
      }
    },
    [t.auth.serverError, toast]
  );

  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'time_entries.view')) {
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
            await loadDashboard(firstId);
          }
        } else {
          await loadDashboard();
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

  async function handleShopChange(nextShopId: string) {
    setSelectedShopId(nextShopId);
    if (nextShopId) {
      await loadDashboard(Number(nextShopId), true);
    }
  }

  async function handleRefresh() {
    const shopIdParam =
      user?.role.name === 'super_admin' && selectedShopId
        ? Number(selectedShopId)
        : undefined;
    await loadDashboard(shopIdParam, true);
  }

  const isSuperAdmin = user?.role.name === 'super_admin';
  const tz = data?.shop.timezone || user?.shop?.timezone || 'Europe/Paris';
  const stats = data?.stats ?? {
    on_duty_count: 0,
    scheduled_today_count: 0,
    pending_approvals_count: 0,
    week_scheduled_minutes: 0,
  };

  const dateStr = data?.date ?? '';
  const formattedDate = (() => {
    if (!dateStr) return '';
    try {
      return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date(`${dateStr}T12:00:00Z`));
    } catch {
      return dateStr;
    }
  })();

  const shopOptions = React.useMemo(
    () =>
      shops.map((s) => ({
        value: String(s.id),
        label: s.name,
        description: s.address ?? undefined,
      })),
    [shops]
  );

  const canViewShifts = hasPermission(user, 'shifts.view');
  const canDisplayQr = hasPermission(user, 'qr.display');
  const canViewUsers = hasPermission(user, 'users.view');
  const canViewShops = hasPermission(user, 'restaurant.view');

  return (
    <AppShell user={user}>
      {/* Header Row */}
      <PageHeader
        title={t.dashboard.title}
        subtitle={
          data
            ? `${data.shop.name}${formattedDate ? ` • ${formattedDate}` : ''}`
            : t.dashboard.subtitle
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="md"
            pill={false}
            onClick={handleRefresh}
            disabled={refreshing || loading}
          >
            <RefreshCw
              className={refreshing ? 'w-4 h-4 animate-spin' : 'w-4 h-4'}
              aria-hidden="true"
            />
            <span>{t.dashboard.refreshButton}</span>
          </Button>
        }
      />

      {/* Super Admin Shop Switcher */}
      {isSuperAdmin && shopOptions.length > 0 ? (
        <div className="max-w-[380px]">
          <SelectDropdown
            id="dashboard-shop-select"
            label={t.dashboard.selectShopLabel}
            placeholder={t.dashboard.selectShopPlaceholder}
            options={shopOptions}
            value={selectedShopId}
            onChange={handleShopChange}
          />
        </div>
      ) : null}

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="rounded-[14px] bg-secondary text-on-secondary p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-secondary/75">
            {t.dashboard.statOnDuty}
          </span>
          <span className="text-headline-lg tabular-nums">
            {stats.on_duty_count}
          </span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            {t.dashboard.statScheduled}
          </span>
          <span className="text-headline-lg tabular-nums">
            {stats.scheduled_today_count}
          </span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            {t.dashboard.statPending}
          </span>
          <span
            className={
              stats.pending_approvals_count > 0
                ? 'text-headline-lg tabular-nums text-primary'
                : 'text-headline-lg tabular-nums'
            }
          >
            {stats.pending_approvals_count}
          </span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            {t.dashboard.statWeekHours}
          </span>
          <span className="text-headline-lg tabular-nums">
            {formatHours(stats.week_scheduled_minutes)}
          </span>
        </div>
      </div>

      {/* Currently On Duty */}
      <Card className="p-gutter-lg rounded-[14px] gap-gutter-md">
        <div className="flex items-center justify-between gap-2">
          <Typography variant="headline-sm" as="h2">
            {t.dashboard.onDutyTitle}
          </Typography>
          <Badge variant={stats.on_duty_count > 0 ? 'success' : 'neutral'}>
            {stats.on_duty_count}
          </Badge>
        </div>

        {loading ? (
          <Typography variant="body-md">{t.auth.loadingSession}</Typography>
        ) : !data || data.on_duty.length === 0 ? (
          <Typography variant="body-md">{t.dashboard.onDutyEmpty}</Typography>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
            {data.on_duty.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-gutter-sm p-gutter-sm rounded-[14px] bg-success-container/40 border border-success/25"
              >
                <Avatar name={item.user?.name ?? '?'} size="sm" tone="primary" />
                <div className="flex flex-col min-w-0 flex-1">
                  <Typography variant="label-md" as="span" className="truncate">
                    {item.user?.name ?? '—'}
                  </Typography>
                  <span className="text-body-sm text-on-surface-variant flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {t.dashboard.clockedInAt} {formatLocalTime(item.clock_in_at, tz)}
                    </span>
                  </span>
                </div>
                {item.position ? (
                  <Badge variant="neutral">{item.position}</Badge>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Today's Schedule */}
      <div className="flex flex-col gap-gutter-sm">
        <Typography variant="headline-sm" as="h2">
          {t.dashboard.scheduledTitle}
        </Typography>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden flex flex-col gap-2.5">
          {loading ? (
            <Card className="p-gutter-lg rounded-[12px] text-center">
              <Typography variant="body-md">{t.auth.loadingSession}</Typography>
            </Card>
          ) : !data || data.scheduled_today.length === 0 ? (
            <Card className="p-gutter-lg rounded-[12px] text-center">
              <Typography variant="body-md">{t.dashboard.scheduledEmpty}</Typography>
            </Card>
          ) : (
            data.scheduled_today.map((row) => {
              const statusConfig =
                row.attendance_status === 'working'
                  ? {
                      label: t.dashboard.statusWorking,
                      className: 'bg-success-container text-on-success-container',
                      variant: 'success' as const,
                    }
                  : row.attendance_status === 'done'
                    ? {
                        label: t.dashboard.statusDone,
                        className: '',
                        variant: 'neutral' as const,
                      }
                    : {
                        label: t.dashboard.statusNotArrived,
                        className: '',
                        variant: 'warning' as const,
                      };

              return (
                <div
                  key={row.shift_id}
                  className="rounded-[12px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <Avatar name={row.user?.name ?? '?'} size="sm" tone="primary" />
                      <div className="flex flex-col min-w-0">
                        <Typography variant="label-md" as="span" className="truncate">
                          {row.user?.name ?? '—'}
                        </Typography>
                        <Typography variant="body-sm" as="span" className="truncate">
                          {row.label || t.dashboard.defaultShiftLabel}
                          {row.position ? ` • ${row.position}` : ''}
                        </Typography>
                      </div>
                    </div>
                    <Badge
                      variant={statusConfig.variant}
                      className={statusConfig.className}
                    >
                      {statusConfig.label}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-body-sm text-on-surface-variant pt-2 border-t border-outline-variant">
                    <span className="truncate">{row.user?.email ?? ''}</span>
                    <span className="tabular-nums font-medium text-on-surface shrink-0">
                      {formatLocalTime(row.start_at, tz)} – {formatLocalTime(row.end_at, tz)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop & Tablet Table (>= md) */}
        <div className="hidden md:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
                <th className="px-gutter-lg py-gutter-md font-medium">
                  {t.dashboard.colEmployee}
                </th>
                <th className="px-gutter-md py-gutter-md font-medium">
                  {t.dashboard.colShift}
                </th>
                <th className="px-gutter-md py-gutter-md font-medium">
                  {t.dashboard.colSchedule}
                </th>
                <th className="px-gutter-lg py-gutter-md font-medium text-right">
                  {t.dashboard.colStatus}
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-gutter-lg py-gutter-xl text-center">
                    <Typography variant="body-md">{t.auth.loadingSession}</Typography>
                  </td>
                </tr>
              ) : !data || data.scheduled_today.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-gutter-lg py-gutter-xl text-center">
                    <Typography variant="body-md">
                      {t.dashboard.scheduledEmpty}
                    </Typography>
                  </td>
                </tr>
              ) : (
                data.scheduled_today.map((row) => {
                  const statusConfig =
                    row.attendance_status === 'working'
                      ? {
                          label: t.dashboard.statusWorking,
                          className: 'bg-success-container text-on-success-container',
                          variant: 'success' as const,
                        }
                      : row.attendance_status === 'done'
                        ? {
                            label: t.dashboard.statusDone,
                            className: '',
                            variant: 'neutral' as const,
                          }
                        : {
                            label: t.dashboard.statusNotArrived,
                            className: '',
                            variant: 'warning' as const,
                          };

                  return (
                    <tr
                      key={row.shift_id}
                      className="border-b last:border-b-0 border-outline-variant"
                    >
                      <td className="px-gutter-lg py-gutter-md">
                        <div className="flex items-center gap-gutter-sm">
                          <Avatar name={row.user?.name ?? '?'} size="sm" tone="primary" />
                          <div className="flex flex-col min-w-0">
                            <Typography variant="label-md" as="span" className="truncate">
                              {row.user?.name ?? '—'}
                            </Typography>
                            <Typography variant="body-sm" as="span" className="truncate">
                              {row.user?.email ?? ''}
                            </Typography>
                          </div>
                        </div>
                      </td>

                      <td className="px-gutter-md py-gutter-md">
                        <div className="flex flex-col">
                          <Typography variant="label-md" as="span">
                            {row.label || t.dashboard.defaultShiftLabel}
                          </Typography>
                          {row.position ? (
                            <Typography variant="body-sm" as="span">
                              {row.position}
                            </Typography>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-gutter-md py-gutter-md">
                        <Typography variant="body-md" as="span" className="tabular-nums">
                          {formatLocalTime(row.start_at, tz)} –{' '}
                          {formatLocalTime(row.end_at, tz)}
                        </Typography>
                      </td>

                      <td className="px-gutter-lg py-gutter-md text-right">
                        <Badge
                          variant={statusConfig.variant}
                          className={statusConfig.className}
                        >
                          {statusConfig.label}
                        </Badge>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Actions */}
      {canViewShifts || canDisplayQr || canViewUsers || canViewShops ? (
        <div className="flex flex-col gap-gutter-sm">
          <Typography variant="headline-sm" as="h2">
            {t.dashboard.quickActionsTitle}
          </Typography>
          <div className="flex flex-wrap gap-gutter-sm">
            {canViewShifts ? (
              <Link
                href="/manager/planning"
                className="inline-flex items-center gap-gutter-sm h-9 px-3.5 rounded-md bg-primary text-on-primary text-[13px] leading-[18px] font-medium hover:bg-primary-hover transition-colors whitespace-nowrap"
              >
                <CalendarRange className="w-4 h-4" aria-hidden="true" />
                <span>{t.teamPlanning.actionPlanning}</span>
              </Link>
            ) : null}
            <Link
              href="/manager/pointages"
              className="inline-flex items-center gap-gutter-sm h-9 px-3.5 rounded-md border border-outline-variant bg-surface text-on-surface text-[13px] leading-[18px] font-medium hover:bg-surface-container transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              <span>{t.timeEntries.actionReview}</span>
            </Link>
            {canDisplayQr ? (
              <Link
                href="/borne-qr"
                className="inline-flex items-center gap-gutter-sm h-9 px-3.5 rounded-md bg-secondary text-on-secondary text-[13px] leading-[18px] font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 text-primary" aria-hidden="true" />
                <span>{t.dashboard.actionQr}</span>
              </Link>
            ) : null}
            {canViewUsers ? (
              <Link
                href="/admin/users"
                className="inline-flex items-center gap-gutter-sm h-9 px-3.5 rounded-md border border-outline-variant bg-surface text-on-surface text-[13px] leading-[18px] font-medium hover:bg-surface-container transition-colors whitespace-nowrap"
              >
                <Users className="w-4 h-4" aria-hidden="true" />
                <span>{t.dashboard.actionUsers}</span>
              </Link>
            ) : null}
            {canViewShops ? (
              <Link
                href="/admin/restaurants"
                className="inline-flex items-center gap-gutter-sm h-9 px-3.5 rounded-md border border-outline-variant bg-surface text-on-surface text-[13px] leading-[18px] font-medium hover:bg-surface-container transition-colors whitespace-nowrap"
              >
                <Store className="w-4 h-4" aria-hidden="true" />
                <span>{t.dashboard.actionRestaurants}</span>
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
