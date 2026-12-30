'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Download, Pencil, X } from 'lucide-react';
import {
  AlertBanner,
  Badge,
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
  laborCostApi,
  shopsApi,
  type AuthUser,
  type LaborCostDayRow,
  type LaborCostResponse,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import { formatMinutes } from '@/lib/time';
import { extractApiErrors, isValidDecimal, type FieldErrors } from '@/lib/validation';
import { cn } from '@/lib/utils';

function formatCurrency(value: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatMonthLabel(monthStr: string, locale: string): string {
  if (!monthStr) return '—';
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function ratioVariant(ratio: number | null): 'success' | 'warning' | 'error' | 'neutral' {
  if (ratio === null) return 'neutral';
  if (ratio <= 30) return 'success';
  if (ratio <= 35) return 'warning';
  return 'error';
}

export default function LaborCostPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = React.useState('');
  const [month, setMonth] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all_completed' | 'approved'>(
    'all_completed'
  );
  const [report, setReport] = React.useState<LaborCostResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Edit sale modal
  const [editingDay, setEditingDay] = React.useState<LaborCostDayRow | null>(null);
  const [revenueInput, setRevenueInput] = React.useState('');
  const [notesInput, setNotesInput] = React.useState('');
  const [saleErrors, setSaleErrors] = React.useState<FieldErrors>({});
  const [savingSale, setSavingSale] = React.useState(false);

  const loadReport = React.useCallback(
    async (
      shopIdVal: string,
      monthVal: string,
      statusVal: 'all_completed' | 'approved'
    ) => {
      try {
        const res = await laborCostApi.get({
          shop_id: shopIdVal ? Number(shopIdVal) : undefined,
          month: monthVal,
          status: statusVal,
        });
        setReport(res);
        setError(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        toast.error(msg);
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
        if (!hasPermission(meRes.user, 'reports.view')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        const currentMonth = getCurrentMonthKey();
        setMonth(currentMonth);

        if (meRes.user.role.name === 'super_admin') {
          const shopRes = await shopsApi.list({ status: 'active' });
          if (!active) return;
          setShops(shopRes.data);
          if (shopRes.data.length > 0) {
            const firstId = String(shopRes.data[0].id);
            setSelectedShopId(firstId);
            await loadReport(firstId, currentMonth, 'all_completed');
          }
        } else {
          const ownId = meRes.user.shop?.id ? String(meRes.user.shop.id) : '';
          setSelectedShopId(ownId);
          await loadReport(ownId, currentMonth, 'all_completed');
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
    // Initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isSuperAdmin = user?.role.name === 'super_admin';

  const shopOptions = React.useMemo(
    () => shops.map((s) => ({ value: String(s.id), label: s.name })),
    [shops]
  );

  const statusOptions = React.useMemo(
    () => [
      { value: 'all_completed', label: t.laborCost.statusAll },
      { value: 'approved', label: t.laborCost.statusApproved },
    ],
    [t.laborCost.statusAll, t.laborCost.statusApproved]
  );

  function openSaleModal(day: LaborCostDayRow) {
    setEditingDay(day);
    setRevenueInput(day.has_sale ? String(day.revenue) : '');
    setNotesInput(day.notes ?? '');
    setSaleErrors({});
  }

  async function handleSaveSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingDay) return;

    const errs: FieldErrors = {};
    if (!revenueInput.trim()) {
      errs.revenue = t.validation.required;
    } else if (!isValidDecimal(revenueInput, 0, 1000000, 2)) {
      errs.revenue = t.validation.maxTwoDecimals;
    }
    if (notesInput.trim().length > 500) {
      errs.notes = t.validation.maxLength.replace('{max}', '500');
    }
    if (Object.keys(errs).length > 0) {
      setSaleErrors(errs);
      return;
    }
    setSaleErrors({});
    const rev = Number(revenueInput);

    setSavingSale(true);
    try {
      await laborCostApi.upsertSale({
        shop_id: isSuperAdmin && selectedShopId ? Number(selectedShopId) : undefined,
        sale_date: editingDay.date,
        revenue: rev,
        notes: notesInput.trim() || null,
      });
      toast.success(t.laborCost.savedSuccess);
      setEditingDay(null);
      await loadReport(selectedShopId, month, statusFilter);
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setSaleErrors(apiErrs);
      }
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setSavingSale(false);
    }
  }

  const summary = report?.summary;
  const overallRatio = summary?.overall_ratio_percent ?? null;

  return (
    <AppShell user={user} maxWidthClass="max-w-[1280px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <Typography variant="headline-lg" as="h1">
            {t.laborCost.title}
          </Typography>
          <Typography variant="body-md">{t.laborCost.subtitle}</Typography>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Typography variant="body-sm" className="text-on-surface-variant">
            {t.laborCost.targetHint}
          </Typography>
          {hasPermission(user, 'reports.export') ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              pill={false}
              disabled={loading || !month}
              onClick={() => {
                backupApi
                  .exportCsv('labor_cost', {
                    shop_id: isSuperAdmin && selectedShopId ? Number(selectedShopId) : undefined,
                    month,
                    status: statusFilter,
                  })
                  .then(() => toast.success(t.settings.downloadSuccess))
                  .catch((err) =>
                    toast.error(
                      err instanceof ApiError && err.status < 500
                        ? err.message
                        : t.auth.serverError
                    )
                  );
              }}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.settings.exportCsvButton}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-end">
        <div className="flex items-center justify-between rounded-[14px] border border-outline-variant bg-surface px-2 min-h-[46px]">
          <button
            type="button"
            onClick={() => {
              if (!month) return;
              const next = shiftMonth(month, -1);
              setMonth(next);
              void loadReport(selectedShopId, next, statusFilter);
            }}
            aria-label={t.laborCost.prevMonth}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-label-lg font-semibold capitalize">
            {formatMonthLabel(month, locale)}
          </span>
          <button
            type="button"
            onClick={() => {
              if (!month) return;
              const next = shiftMonth(month, 1);
              setMonth(next);
              void loadReport(selectedShopId, next, statusFilter);
            }}
            aria-label={t.laborCost.nextMonth}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <SelectDropdown
          id="labor-status-filter"
          options={statusOptions}
          value={statusFilter}
          onChange={(val) => {
            const next = val === 'approved' ? 'approved' : 'all_completed';
            setStatusFilter(next);
            void loadReport(selectedShopId, month, next);
          }}
        />

        {isSuperAdmin && shopOptions.length > 0 ? (
          <SelectDropdown
            id="labor-shop-filter"
            label={t.laborCost.selectShopLabel}
            options={shopOptions}
            value={selectedShopId}
            onChange={(val) => {
              setSelectedShopId(val);
              void loadReport(val, month, statusFilter);
            }}
          />
        ) : null}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <div className="rounded-[14px] bg-secondary text-on-secondary p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-secondary/75">
            {t.laborCost.statRevenue}
          </span>
          <span className="text-headline-md tabular-nums">
            {formatCurrency(summary?.total_revenue ?? 0, locale)}
          </span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.laborCost.statCost}
          </span>
          <span className="text-headline-md tabular-nums">
            {formatCurrency(summary?.total_actual_cost ?? 0, locale)}
          </span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            {t.laborCost.statRatio}
          </span>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'text-headline-md tabular-nums',
                overallRatio === null
                  ? 'text-on-surface'
                  : overallRatio <= 30
                    ? 'text-success'
                    : overallRatio <= 35
                      ? 'text-primary'
                      : 'text-error'
              )}
            >
              {overallRatio !== null ? `${overallRatio.toFixed(1)}%` : '—'}
            </span>
            {overallRatio !== null ? (
              <Badge variant={ratioVariant(overallRatio)}>
                {overallRatio <= 30
                  ? t.laborCost.ratioOk
                  : overallRatio <= 35
                    ? t.laborCost.ratioWatch
                    : t.laborCost.ratioHigh}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-0.5">
          <span className="text-body-sm text-on-surface-variant">
            {t.laborCost.statHours}
          </span>
          <span className="text-headline-md tabular-nums">
            {formatMinutes(summary?.total_worked_minutes ?? 0)}
          </span>
        </div>
      </div>

      {summary && summary.missing_rate_users.length > 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-[12px] border border-primary/40 bg-primary/10 px-gutter-md py-3">
          <span className="text-body-sm text-on-surface">
            <strong>{t.laborCost.missingRateWarning}</strong>{' '}
            {summary.missing_rate_users.join(', ')}
          </span>
          <Link
            href="/admin/users"
            className="text-label-md font-semibold text-primary hover:underline shrink-0"
          >
            {t.laborCost.manageRatesLink}
          </Link>
        </div>
      ) : null}

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* Mobile Cards (< md) */}
      <div className="md:hidden flex flex-col gap-2.5">
        {loading ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.auth.loadingSession}</Typography>
          </Card>
        ) : (
          (report?.days ?? []).map((day) => {
            const barWidth =
              day.ratio_percent !== null
                ? Math.min(100, Math.round((day.ratio_percent / 50) * 100))
                : 0;
            return (
              <div
                key={day.date}
                className="rounded-[12px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-label-md font-semibold tabular-nums">
                    {day.date}
                  </span>
                  {day.ratio_percent !== null ? (
                    <Badge variant={ratioVariant(day.ratio_percent)}>
                      {day.ratio_percent.toFixed(1)}%
                    </Badge>
                  ) : (
                    <span className="text-body-sm text-on-surface-variant">—</span>
                  )}
                </div>

                {day.ratio_percent !== null ? (
                  <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        day.ratio_percent <= 30
                          ? 'bg-success'
                          : day.ratio_percent <= 35
                            ? 'bg-primary'
                            : 'bg-error'
                      )}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                ) : null}

                <div className="grid grid-cols-3 gap-2 rounded-[12px] bg-surface-container/60 px-3 py-2 text-body-sm tabular-nums">
                  <div className="flex flex-col">
                    <span className="text-on-surface-variant text-[11px]">
                      {t.laborCost.colSales}
                    </span>
                    <span className="font-medium text-on-surface">
                      {day.has_sale ? formatCurrency(day.revenue, locale) : '—'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-on-surface-variant text-[11px]">
                      {t.laborCost.colCost}
                    </span>
                    <span className="font-medium text-on-surface">
                      {day.actual_cost > 0 ? formatCurrency(day.actual_cost, locale) : '—'}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-on-surface-variant text-[11px]">
                      {t.laborCost.colHours}
                    </span>
                    <span className="font-medium text-on-surface">
                      {formatMinutes(day.worked_minutes)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                  <span className="text-body-sm text-on-surface-variant truncate">
                    {day.notes || '—'}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pill={false}
                    onClick={() => openSaleModal(day)}
                    className="shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.laborCost.editSaleButton}</span>
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Daily breakdown table (>= md) */}
      <div className="hidden md:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="px-gutter-md py-gutter-sm font-medium">{t.laborCost.colDate}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.laborCost.colSales}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.laborCost.colCost}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.laborCost.colRatio}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.laborCost.colHours}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.laborCost.colNotes}</th>
              <th className="px-gutter-md py-gutter-sm font-medium text-right">
                {t.laborCost.colAction}
              </th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.auth.loadingSession}</Typography>
                </td>
              </tr>
            ) : (
              (report?.days ?? []).map((day) => {
                const barWidth =
                  day.ratio_percent !== null
                    ? Math.min(100, Math.round((day.ratio_percent / 50) * 100))
                    : 0;
                return (
                  <tr
                    key={day.date}
                    className="border-b last:border-b-0 border-outline-variant"
                  >
                    <td className="px-gutter-md py-2.5 text-label-md tabular-nums whitespace-nowrap">
                      {day.date}
                    </td>
                    <td className="px-gutter-md py-2.5 text-body-md tabular-nums">
                      {day.has_sale ? formatCurrency(day.revenue, locale) : '—'}
                    </td>
                    <td className="px-gutter-md py-2.5 text-body-md tabular-nums">
                      {day.actual_cost > 0 ? formatCurrency(day.actual_cost, locale) : '—'}
                    </td>
                    <td className="px-gutter-md py-2.5 min-w-[140px]">
                      {day.ratio_percent !== null ? (
                        <div className="flex flex-col gap-1">
                          <Badge variant={ratioVariant(day.ratio_percent)}>
                            {day.ratio_percent.toFixed(1)}%
                          </Badge>
                          <div className="w-24 h-1.5 rounded-full bg-surface-container overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                day.ratio_percent <= 30
                                  ? 'bg-success'
                                  : day.ratio_percent <= 35
                                    ? 'bg-primary'
                                    : 'bg-error'
                              )}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-body-sm text-on-surface-variant">—</span>
                      )}
                    </td>
                    <td className="px-gutter-md py-2.5 text-body-sm tabular-nums whitespace-nowrap">
                      {formatMinutes(day.worked_minutes)}
                      <span className="text-on-surface-variant">
                        {' '}
                        / {formatMinutes(day.scheduled_minutes)}
                      </span>
                    </td>
                    <td className="px-gutter-md py-2.5 text-body-sm text-on-surface-variant max-w-[200px] truncate">
                      {day.notes || '—'}
                    </td>
                    <td className="px-gutter-md py-2.5 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        pill={false}
                        onClick={() => openSaleModal(day)}
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.laborCost.editSaleButton}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Daily Sales Modal */}
      {editingDay ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[440px] max-h-[90dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Typography variant="headline-sm" as="h2">
                  {t.laborCost.saleModalTitle}
                </Typography>
                <Typography variant="body-sm" className="tabular-nums">
                  {editingDay.date}
                </Typography>
              </div>
              <button
                type="button"
                onClick={() => setEditingDay(null)}
                aria-label={t.laborCost.cancelButton}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveSale} noValidate className="flex flex-col gap-gutter-md">
              <FormField
                id="sale-revenue"
                type="number"
                step="0.01"
                min="0"
                required
                pill={false}
                label={t.laborCost.revenueLabel}
                placeholder="2000.00"
                value={revenueInput}
                error={saleErrors.revenue}
                onChange={(e) => {
                  setRevenueInput(e.target.value);
                  setSaleErrors((prev) => {
                    if (!prev.revenue) return prev;
                    const next = { ...prev };
                    delete next.revenue;
                    return next;
                  });
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />

              <FormField
                id="sale-notes"
                pill={false}
                label={t.laborCost.notesLabel}
                placeholder={t.laborCost.notesPlaceholder}
                value={notesInput}
                error={saleErrors.notes}
                onChange={(e) => {
                  setNotesInput(e.target.value);
                  setSaleErrors((prev) => {
                    if (!prev.notes) return prev;
                    const next = { ...prev };
                    delete next.notes;
                    return next;
                  });
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />

              <div className="flex items-center justify-end gap-gutter-sm">
                <Button
                  type="button"
                  variant="tertiary"
                  pill={false}
                  onClick={() => setEditingDay(null)}
                >
                  {t.laborCost.cancelButton}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  pill={false}
                  disabled={savingSale}
                >
                  {savingSale ? t.laborCost.savingButton : t.laborCost.saveButton}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
