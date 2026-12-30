'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Download, Eye, RefreshCw, X } from 'lucide-react';
import {
  AlertBanner,
  Avatar,
  Badge,
  Button,
  Card,
  DatePicker,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { PageHeader } from '@/components/molecules';
import { AppShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  auditLogsApi,
  authApi,
  backupApi,
  shopsApi,
  type AuditLogRecord,
  type AuthUser,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

function actionBadgeVariant(action: string): 'success' | 'warning' | 'error' | 'neutral' {
  if (action === 'created' || action === 'approved' || action === 'claimed' || action === 'week_published') {
    return 'success';
  }
  if (action === 'deleted' || action === 'rejected') {
    return 'error';
  }
  if (action === 'updated' || action === 'week_copied') {
    return 'warning';
  }
  return 'neutral';
}

function formatDateTime(iso: string, tz: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      timeZone: tz,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function formatEntityLabel(entity: string, locale: string): string {
  const frMap: Record<string, string> = {
    shift: 'Shift',
    shift_template: 'Modèle de shift',
    time_entry: 'Pointage',
    user: 'Utilisateur',
    shop: 'Restaurant',
    role: 'Rôle',
    daily_sale: 'Vente du jour',
    backup: 'Sauvegarde',
    export: 'Export',
  };
  const enMap: Record<string, string> = {
    shift: 'Shift',
    shift_template: 'Shift Template',
    time_entry: 'Time Entry',
    user: 'User',
    shop: 'Restaurant',
    role: 'Role',
    daily_sale: 'Daily Sale',
    backup: 'Backup',
    export: 'Export',
  };
  return (locale === 'fr' ? frMap : enMap)[entity] ?? entity;
}

function formatActionLabel(action: string, locale: string): string {
  const frMap: Record<string, string> = {
    created: 'Créé',
    updated: 'Modifié',
    deleted: 'Supprimé',
    approved: 'Validé',
    rejected: 'Refusé',
    claimed: 'Pris',
    exported: 'Exporté',
    week_copied: 'Semaine copiée',
    week_published: 'Semaine publiée',
  };
  const enMap: Record<string, string> = {
    created: 'Created',
    updated: 'Updated',
    deleted: 'Deleted',
    approved: 'Approved',
    rejected: 'Rejected',
    claimed: 'Claimed',
    exported: 'Exported',
    week_copied: 'Week copied',
    week_published: 'Week published',
  };
  return (locale === 'fr' ? frMap : enMap)[action] ?? action;
}

export default function AuditLogsPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [shopFilter, setShopFilter] = React.useState('');
  const [entityFilter, setEntityFilter] = React.useState('');
  const [actionFilter, setActionFilter] = React.useState('');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [page, setPage] = React.useState(1);

  const [logs, setLogs] = React.useState<AuditLogRecord[]>([]);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalItems, setTotalItems] = React.useState(0);
  const [entityFacets, setEntityFacets] = React.useState<string[]>([]);
  const [actionFacets, setActionFacets] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedLog, setSelectedLog] = React.useState<AuditLogRecord | null>(null);

  const fetchLogs = React.useCallback(
    async (opts?: {
      shopId?: string;
      entityType?: string;
      action?: string;
      from?: string;
      to?: string;
      targetPage?: number;
      isRefresh?: boolean;
    }) => {
      if (opts?.isRefresh) setRefreshing(true);
      try {
        const res = await auditLogsApi.list({
          shop_id: opts?.shopId ? Number(opts.shopId) : undefined,
          entity_type: opts?.entityType || undefined,
          action: opts?.action || undefined,
          date_from: opts?.from || undefined,
          date_to: opts?.to || undefined,
          page: opts?.targetPage ?? 1,
          per_page: 25,
        });
        setLogs(res.data);
        setTotalPages(res.meta.last_page);
        setTotalItems(res.meta.total);
        setPage(res.meta.current_page);
        setEntityFacets(res.facets.entity_types);
        setActionFacets(res.facets.actions);
        setError(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError;
        setError(msg);
        toast.error(msg);
      } finally {
        setRefreshing(false);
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
        if (!hasPermission(meRes.user, 'audit_logs.view')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        if (meRes.user.role.name === 'super_admin') {
          const shopRes = await shopsApi.list();
          if (!active) return;
          setShops(shopRes.data);
        }
        await fetchLogs({ targetPage: 1 });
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
  const defaultTz = user?.shop?.timezone || 'Europe/Paris';

  const shopOptions = React.useMemo(
    () => [
      { value: '', label: t.auditLogs.allShops },
      ...shops.map((s) => ({ value: String(s.id), label: s.name })),
    ],
    [shops, t.auditLogs.allShops]
  );

  const entityOptions = React.useMemo(
    () => [
      { value: '', label: t.auditLogs.allEntities },
      ...entityFacets.map((e) => ({ value: e, label: formatEntityLabel(e, locale) })),
    ],
    [entityFacets, t.auditLogs.allEntities, locale]
  );

  const actionOptions = React.useMemo(
    () => [
      { value: '', label: t.auditLogs.allActions },
      ...actionFacets.map((a) => ({ value: a, label: formatActionLabel(a, locale) })),
    ],
    [actionFacets, t.auditLogs.allActions, locale]
  );

  function applyFilters(next: {
    shopId?: string;
    entityType?: string;
    action?: string;
    from?: string;
    to?: string;
    targetPage?: number;
  }) {
    const s = next.shopId ?? shopFilter;
    const e = next.entityType ?? entityFilter;
    const a = next.action ?? actionFilter;
    const f = next.from ?? dateFrom;
    const to = next.to ?? dateTo;
    const p = next.targetPage ?? 1;
    void fetchLogs({
      shopId: s,
      entityType: e,
      action: a,
      from: f,
      to: to,
      targetPage: p,
    });
  }

  return (
    <AppShell user={user} maxWidthClass="max-w-[1280px]">
      <PageHeader
        title={t.auditLogs.title}
        subtitle={t.auditLogs.subtitle}
        actions={
          <>
            {hasPermission(user, 'reports.export') ? (
              <Button
                type="button"
                variant="outline"
                size="md"
                pill={false}
                disabled={loading}
                onClick={() => {
                  backupApi
                    .exportCsv('audit_logs', {
                      shop_id: shopFilter ? Number(shopFilter) : undefined,
                      entity_type: entityFilter || undefined,
                      action: actionFilter || undefined,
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

            <Button
              type="button"
              variant="outline"
              size="md"
              pill={false}
              disabled={refreshing || loading}
              onClick={() =>
                void fetchLogs({
                  shopId: shopFilter,
                  entityType: entityFilter,
                  action: actionFilter,
                  from: dateFrom,
                  to: dateTo,
                  targetPage: page,
                  isRefresh: true,
                })
              }
            >
              <RefreshCw
                className={refreshing ? 'w-4 h-4 animate-spin' : 'w-4 h-4'}
                aria-hidden="true"
              />
              <span>{t.auditLogs.refreshButton}</span>
            </Button>
          </>
        }
      />

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm items-end">
        {isSuperAdmin ? (
          <SelectDropdown
            id="audit-shop-filter"
            label={t.auditLogs.selectShopLabel}
            options={shopOptions}
            value={shopFilter}
            onChange={(val) => {
              setShopFilter(val);
              applyFilters({ shopId: val, targetPage: 1 });
            }}
          />
        ) : null}

        <SelectDropdown
          id="audit-entity-filter"
          label={t.auditLogs.entityLabel}
          options={entityOptions}
          value={entityFilter}
          onChange={(val) => {
            setEntityFilter(val);
            applyFilters({ entityType: val, targetPage: 1 });
          }}
        />

        <SelectDropdown
          id="audit-action-filter"
          label={t.auditLogs.actionLabel}
          options={actionOptions}
          value={actionFilter}
          onChange={(val) => {
            setActionFilter(val);
            applyFilters({ action: val, targetPage: 1 });
          }}
        />

        <DatePicker
          id="audit-date-from"
          label={t.auditLogs.dateFromLabel}
          locale={locale}
          value={dateFrom}
          onChange={(val) => {
            setDateFrom(val);
            applyFilters({ from: val, targetPage: 1 });
          }}
        />

        <DatePicker
          id="audit-date-to"
          label={t.auditLogs.dateToLabel}
          locale={locale}
          value={dateTo}
          onChange={(val) => {
            setDateTo(val);
            applyFilters({ to: val, targetPage: 1 });
          }}
        />
      </div>

      {error ? <AlertBanner variant="error" message={error} /> : null}

      {/* Mobile Cards (< md) */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.auth.loadingSession}</Typography>
          </Card>
        ) : logs.length === 0 ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.auditLogs.emptyList}</Typography>
          </Card>
        ) : (
          logs.map((log) => (
            <div
              key={log.id}
              className="rounded-[12px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    name={log.user?.name ?? t.auditLogs.systemActor}
                    size="sm"
                    tone="primary"
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="text-label-md font-medium truncate">
                      {log.user?.name ?? t.auditLogs.systemActor}
                    </span>
                    <span className="text-body-sm text-on-surface-variant tabular-nums">
                      {formatDateTime(log.created_at, log.shop?.timezone || defaultTz, locale)}
                    </span>
                  </div>
                </div>
                <Badge variant={actionBadgeVariant(log.action)}>
                  {formatActionLabel(log.action, locale)}
                </Badge>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant text-body-sm">
                <span className="truncate">
                  <strong className="text-on-surface">
                    {formatEntityLabel(log.entity_type, locale)}
                  </strong>
                  {log.entity_id ? (
                    <span className="text-on-surface-variant"> #{log.entity_id}</span>
                  ) : null}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  pill={false}
                  onClick={() => setSelectedLog(log)}
                  className="shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.auditLogs.viewDiffButton}</span>
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Table (>= md) */}
      <div className="hidden md:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="px-gutter-md py-gutter-sm font-medium">{t.auditLogs.colDate}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.auditLogs.colActor}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.auditLogs.colAction}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.auditLogs.colEntity}</th>
              <th className="px-gutter-md py-gutter-sm font-medium">{t.auditLogs.colIp}</th>
              <th className="px-gutter-md py-gutter-sm font-medium text-right">
                {t.auditLogs.colDetails}
              </th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.auth.loadingSession}</Typography>
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.auditLogs.emptyList}</Typography>
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr
                  key={log.id}
                  className="border-b last:border-b-0 border-outline-variant"
                >
                  <td className="px-gutter-md py-3 text-body-sm tabular-nums whitespace-nowrap">
                    {formatDateTime(log.created_at, log.shop?.timezone || defaultTz, locale)}
                  </td>
                  <td className="px-gutter-md py-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar
                        name={log.user?.name ?? t.auditLogs.systemActor}
                        size="sm"
                        tone="primary"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-label-md font-medium truncate">
                          {log.user?.name ?? t.auditLogs.systemActor}
                        </span>
                        <span className="text-body-sm text-on-surface-variant truncate">
                          {log.user?.email ?? ''}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-gutter-md py-3">
                    <Badge variant={actionBadgeVariant(log.action)}>
                      {formatActionLabel(log.action, locale)}
                    </Badge>
                  </td>
                  <td className="px-gutter-md py-3 text-body-sm">
                    <span className="font-medium text-on-surface">
                      {formatEntityLabel(log.entity_type, locale)}
                    </span>
                    {log.entity_id ? (
                      <span className="text-on-surface-variant"> #{log.entity_id}</span>
                    ) : null}
                  </td>
                  <td className="px-gutter-md py-3 text-body-sm text-on-surface-variant tabular-nums">
                    {log.ip_address || t.auditLogs.emptyValue}
                  </td>
                  <td className="px-gutter-md py-3 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      pill={false}
                      onClick={() => setSelectedLog(log)}
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.auditLogs.viewDiffButton}</span>
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between gap-gutter-sm">
          <Typography variant="body-sm" className="tabular-nums">
            {t.auditLogs.pageLabel} {page} / {totalPages} ({totalItems})
          </Typography>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              pill={false}
              disabled={page <= 1 || loading}
              onClick={() => applyFilters({ targetPage: page - 1 })}
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t.auditLogs.prevPage}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              pill={false}
              disabled={page >= totalPages || loading}
              onClick={() => applyFilters({ targetPage: page + 1 })}
            >
              <span>{t.auditLogs.nextPage}</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* Diff Modal */}
      {selectedLog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-secondary/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-[680px] max-h-[85dvh] overflow-y-auto p-gutter-lg rounded-[14px] gap-gutter-md bg-surface shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Typography variant="headline-sm" as="h2">
                  {t.auditLogs.diffModalTitle}
                </Typography>
                <Badge variant={actionBadgeVariant(selectedLog.action)}>
                  {formatActionLabel(selectedLog.action, locale)}
                </Badge>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label={t.auditLogs.closeButton}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-surface-container cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="text-body-sm text-on-surface-variant flex flex-wrap gap-x-4 gap-y-1">
              <span>
                <strong className="text-on-surface">
                  {formatEntityLabel(selectedLog.entity_type, locale)}
                </strong>
                {selectedLog.entity_id ? ` #${selectedLog.entity_id}` : ''}
              </span>
              <span>{selectedLog.user?.name ?? t.auditLogs.systemActor}</span>
              <span>
                {formatDateTime(
                  selectedLog.created_at,
                  selectedLog.shop?.timezone || defaultTz,
                  locale
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <div className="rounded-[14px] border border-outline-variant bg-surface-container/40 p-3 flex flex-col gap-2">
                <span className="text-label-sm font-semibold text-on-surface-variant">
                  {t.auditLogs.oldValuesLabel}
                </span>
                <pre className="text-[12px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-words text-on-surface">
                  {selectedLog.old_values
                    ? JSON.stringify(selectedLog.old_values, null, 2)
                    : t.auditLogs.emptyValue}
                </pre>
              </div>

              <div className="rounded-[14px] border border-outline-variant bg-surface-container/40 p-3 flex flex-col gap-2">
                <span className="text-label-sm font-semibold text-on-surface-variant">
                  {t.auditLogs.newValuesLabel}
                </span>
                <pre className="text-[12px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-words text-on-surface">
                  {selectedLog.new_values
                    ? JSON.stringify(selectedLog.new_values, null, 2)
                    : t.auditLogs.emptyValue}
                </pre>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="md"
                pill={false}
                onClick={() => setSelectedLog(null)}
              >
                {t.auditLogs.closeButton}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
