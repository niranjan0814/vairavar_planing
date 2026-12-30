'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, Power, Search, Trash2 } from 'lucide-react';
import { AlertBanner, Badge, Button, Card, Input, Typography, useToast } from '@/components/atoms';
import { ConfirmModal, FormField, PageHeader } from '@/components/molecules';
import { AdminShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  shopsApi,
  type AuthUser,
  type ShopRecord,
  type ShopsListResponse,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import { extractApiErrors, type FieldErrors } from '@/lib/validation';
import { cn } from '@/lib/utils';

type FilterStatus = 'all' | 'active' | 'suspended';

export default function AdminRestaurantsPage() {
  const { setLocale, t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [data, setData] = React.useState<ShopsListResponse | null>(null);
  const [filter, setFilter] = React.useState<FilterStatus>('all');
  const [search, setSearch] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);
  const [togglingId, setTogglingId] = React.useState<number | null>(null);

  // Edit state
  const [editingShop, setEditingShop] = React.useState<ShopRecord | null>(null);
  const [editName, setEditName] = React.useState('');
  const [editAddress, setEditAddress] = React.useState('');
  const [editErrors, setEditErrors] = React.useState<FieldErrors>({});
  const [savingEdit, setSavingEdit] = React.useState(false);

  // Delete state
  const [pendingDelete, setPendingDelete] = React.useState<ShopRecord | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const loadShops = React.useCallback(
    async (statusFilter: FilterStatus, searchQuery: string) => {
      try {
        const res = await shopsApi.list({
          status: statusFilter === 'all' ? undefined : statusFilter,
          search: searchQuery.trim() || undefined,
        });
        setData(res);
      } catch (err) {
        setFeedback({
          variant: 'error',
          message:
            err instanceof ApiError && err.status < 500
              ? err.message
              : t.auth.serverError,
        });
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
        if (!hasPermission(meRes.user, 'restaurant.view')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        await loadShops(filter, search);
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
    // Initial auth load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleFilterChange(next: FilterStatus) {
    setFilter(next);
    await loadShops(next, search);
  }

  async function handleSearchChange(val: string) {
    setSearch(val);
    await loadShops(filter, val);
  }

  async function handleToggleActive(shop: ShopRecord) {
    setTogglingId(shop.id);
    setFeedback(null);
    try {
      await shopsApi.updateStatus(shop.id, !shop.is_active);
      await loadShops(filter, search);
      toast.success(
        shop.is_active ? t.admin.statusSuspended : t.admin.statusActive
      );
    } catch (err) {
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      setFeedback({ variant: 'error', message: msg });
      toast.error(msg);
    } finally {
      setTogglingId(null);
    }
  }

  function openEdit(shop: ShopRecord) {
    setEditingShop(shop);
    setEditName(shop.name);
    setEditAddress(shop.address ?? '');
    setEditErrors({});
    setFeedback(null);
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingShop) return;

    const errs: FieldErrors = {};
    if (!editName.trim()) {
      errs.name = t.validation.required;
    } else if (editName.trim().length < 2) {
      errs.name = t.validation.minLength.replace('{min}', '2');
    } else if (editName.trim().length > 255) {
      errs.name = t.validation.maxLength.replace('{max}', '255');
    }
    if (editAddress.trim().length > 500) {
      errs.address = t.validation.maxLength.replace('{max}', '500');
    }
    if (Object.keys(errs).length > 0) {
      setEditErrors(errs);
      return;
    }
    setEditErrors({});

    setSavingEdit(true);
    setFeedback(null);
    try {
      await shopsApi.update(editingShop.id, {
        name: editName.trim(),
        address: editAddress.trim() || undefined,
      });
      setEditingShop(null);
      await loadShops(filter, search);
      setFeedback({ variant: 'success', message: t.admin.restaurantUpdated });
      toast.success(t.admin.restaurantUpdated);
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setEditErrors(apiErrs);
      }
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      setFeedback({ variant: 'error', message: msg });
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await shopsApi.remove(pendingDelete.id);
      setPendingDelete(null);
      await loadShops(filter, search);
      setFeedback({ variant: 'success', message: t.admin.restaurantDeleted });
      toast.success(t.admin.restaurantDeleted);
    } catch (err) {
      setPendingDelete(null);
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      setFeedback({ variant: 'error', message: msg });
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  }

  const stats = data?.stats ?? { total: 0, active: 0, suspended: 0 };
  const shops = data?.data ?? [];
  const canCreate = hasPermission(user, 'restaurant.create');
  const canEdit = hasPermission(user, 'restaurant.edit');
  const canToggleStatus = hasPermission(user, 'restaurant.status');
  const canDelete = hasPermission(user, 'restaurant.delete');

  return (
    <AdminShell user={user}>
      {/* Header Row */}
      <PageHeader
        title={t.admin.restaurantsTitle}
        subtitle={t.admin.restaurantsSubtitle}
        actions={
          canCreate ? (
            <Link
              href="/admin/restaurants/nouveau"
              className="inline-flex items-center justify-center gap-gutter-sm h-9 px-3.5 rounded-md bg-primary text-on-primary text-[13px] leading-[18px] font-medium hover:bg-primary-hover transition-colors shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.admin.createButton}</span>
            </Link>
          ) : null
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <div className="rounded-[14px] bg-secondary text-on-secondary p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-secondary/75">
            {t.admin.statTotal}
          </span>
          <span className="text-headline-lg tabular-nums">{stats.total}</span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            {t.admin.statActive}
          </span>
          <span className="text-headline-lg tabular-nums text-success">
            {stats.active}
          </span>
        </div>

        <div className="rounded-[14px] bg-surface border border-outline-variant p-gutter-lg flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            {t.admin.statSuspended}
          </span>
          <span className="text-headline-lg tabular-nums text-error">
            {stats.suspended}
          </span>
        </div>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      {/* Inline Edit Card */}
      {editingShop && canEdit ? (
        <Card className="p-gutter-lg rounded-[14px] gap-gutter-md">
          <Typography variant="headline-sm" as="h2">
            {t.admin.editRestaurantTitle}
          </Typography>
          <form onSubmit={handleSaveEdit} noValidate className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <FormField
                id="edit-shop-name"
                label={t.admin.shopNameLabel}
                required
                pill={false}
                value={editName}
                error={editErrors.name}
                onChange={(e) => {
                  setEditName(e.target.value);
                  setEditErrors((prev) => {
                    if (!prev.name) return prev;
                    const next = { ...prev };
                    delete next.name;
                    return next;
                  });
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />
              <FormField
                id="edit-shop-address"
                label={t.admin.addressLabel}
                pill={false}
                value={editAddress}
                error={editErrors.address}
                onChange={(e) => {
                  setEditAddress(e.target.value);
                  setEditErrors((prev) => {
                    if (!prev.address) return prev;
                    const next = { ...prev };
                    delete next.address;
                    return next;
                  });
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />
            </div>
            <div className="flex items-center justify-end gap-gutter-sm">
              <Button
                type="button"
                variant="tertiary"
                pill={false}
                onClick={() => setEditingShop(null)}
              >
                {t.admin.cancelButton}
              </Button>
              <Button
                type="submit"
                variant="primary"
                pill={false}
                disabled={savingEdit}
                className="min-h-[44px]"
              >
                {savingEdit ? t.roles.savingButton : t.roles.saveRoleButton}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Search & Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
        <div className="relative flex-1 max-w-[380px]">
          <Search
            className="w-4 h-4 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="search-shops"
            type="search"
            pill={false}
            hasLeadingIcon
            placeholder={t.admin.searchPlaceholder}
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="bg-surface min-h-[46px]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-md bg-surface border border-outline-variant self-start">
          {(
            [
              { key: 'all', label: `${t.admin.filterAll} (${stats.total})` },
              { key: 'active', label: `${t.admin.filterActive} (${stats.active})` },
              {
                key: 'suspended',
                label: `${t.admin.filterSuspended} (${stats.suspended})`,
              },
            ] as const
          ).map(({ key, label }) => {
            const isActive = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleFilterChange(key)}
                className={cn(
                  'px-3 py-1.5 rounded-sm text-label-sm transition-colors cursor-pointer',
                  isActive
                    ? 'bg-secondary text-on-secondary'
                    : 'text-on-surface-variant hover:text-on-surface'
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.auth.loadingSession}</Typography>
          </Card>
        ) : shops.length === 0 ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.admin.emptyList}</Typography>
          </Card>
        ) : (
          shops.map((shop) => (
            <div
              key={shop.id}
              className="rounded-[12px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <Typography variant="title-md" as="span" className="truncate">
                    {shop.name}
                  </Typography>
                  {shop.address ? (
                    <Typography variant="body-sm" as="span" className="truncate">
                      {shop.address}
                    </Typography>
                  ) : null}
                </div>
                <Badge
                  variant={shop.is_active ? 'success' : 'error'}
                  className={
                    shop.is_active
                      ? 'bg-success-container text-on-success-container shrink-0'
                      : 'bg-error-container text-on-error-container shrink-0'
                  }
                >
                  {shop.is_active ? t.admin.statusActive : t.admin.statusSuspended}
                </Badge>
              </div>

              <div className="flex items-center justify-between gap-2 text-body-sm">
                <span className="text-on-surface-variant truncate">
                  {shop.manager ? shop.manager.name : t.admin.noManager}
                </span>
                <span className="tabular-nums font-medium text-on-surface shrink-0">
                  {shop.staff_count} {t.admin.employeesSuffix}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-outline-variant">
                {canToggleStatus ? (
                  <button
                    type="button"
                    disabled={togglingId === shop.id}
                    onClick={() => handleToggleActive(shop)}
                    className="inline-flex items-center gap-1 px-2.5 h-9 rounded-md border border-outline-variant bg-surface text-label-sm text-on-surface hover:bg-surface-container transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {shop.is_active
                        ? t.admin.suspendAction
                        : t.admin.activateAction}
                    </span>
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    type="button"
                    aria-label={t.admin.editRestaurantTitle}
                    onClick={() => openEdit(shop)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-on-surface hover:bg-surface-container cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : null}
                {canDelete ? (
                  <button
                    type="button"
                    aria-label={t.roles.deleteButton}
                    onClick={() => setPendingDelete(shop)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-error hover:bg-error-container cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Restaurants Table (>= md) */}
      <div className="hidden md:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="px-gutter-lg py-gutter-md font-medium">
                {t.admin.colRestaurant}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.admin.colManager}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.admin.colTeam}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.admin.colStatus}
              </th>
              <th className="px-gutter-lg py-gutter-md font-medium text-right">
                {t.admin.colAction}
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.auth.loadingSession}</Typography>
                </td>
              </tr>
            ) : shops.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.admin.emptyList}</Typography>
                </td>
              </tr>
            ) : (
              shops.map((shop) => (
                <tr
                  key={shop.id}
                  className="border-b last:border-b-0 border-outline-variant"
                >
                  <td className="px-gutter-lg py-gutter-md">
                    <div className="flex flex-col">
                      <Typography variant="title-md" as="span">
                        {shop.name}
                      </Typography>
                      {shop.address ? (
                        <Typography variant="body-sm" as="span">
                          {shop.address}
                        </Typography>
                      ) : null}
                    </div>
                  </td>

                  <td className="px-gutter-md py-gutter-md">
                    {shop.manager ? (
                      <div className="flex flex-col">
                        <Typography variant="label-md" as="span">
                          {shop.manager.name}
                        </Typography>
                        <Typography variant="body-sm" as="span">
                          {shop.manager.email}
                        </Typography>
                      </div>
                    ) : (
                      <Typography variant="body-sm" as="span">
                        {t.admin.noManager}
                      </Typography>
                    )}
                  </td>

                  <td className="px-gutter-md py-gutter-md">
                    <Typography variant="body-md" as="span" className="tabular-nums">
                      {shop.staff_count} {t.admin.employeesSuffix}
                    </Typography>
                  </td>

                  <td className="px-gutter-md py-gutter-md">
                    <Badge
                      variant={shop.is_active ? 'success' : 'error'}
                      className={
                        shop.is_active
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-error-container text-on-error-container'
                      }
                    >
                      {shop.is_active
                        ? t.admin.statusActive
                        : t.admin.statusSuspended}
                    </Badge>
                  </td>

                  <td className="px-gutter-lg py-gutter-md text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {canToggleStatus ? (
                        <button
                          type="button"
                          disabled={togglingId === shop.id}
                          onClick={() => handleToggleActive(shop)}
                          className="inline-flex items-center gap-1 px-2.5 h-9 rounded-md border border-outline-variant bg-surface text-label-sm text-on-surface hover:bg-surface-container transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Power className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {shop.is_active
                              ? t.admin.suspendAction
                              : t.admin.activateAction}
                          </span>
                        </button>
                      ) : null}

                      {canEdit ? (
                        <button
                          type="button"
                          aria-label={t.admin.editRestaurantTitle}
                          onClick={() => openEdit(shop)}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-on-surface hover:bg-surface-container cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : null}

                      {canDelete ? (
                        <button
                          type="button"
                          aria-label={t.roles.deleteButton}
                          onClick={() => setPendingDelete(shop)}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-error hover:bg-error-container cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={t.admin.confirmDeleteShopTitle}
        description={`${t.admin.confirmDeleteShopDesc} ${pendingDelete?.name ?? ''}?`}
        confirmLabel={deleting ? t.users.deletingButton : t.users.confirmDeleteButton}
        cancelLabel={t.admin.cancelButton}
        loading={deleting}
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </AdminShell>
  );
}
