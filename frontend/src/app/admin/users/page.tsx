'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, Power, Search, Trash2 } from 'lucide-react';
import {
  AlertBanner,
  Avatar,
  Badge,
  Button,
  Card,
  Input,
  SelectDropdown,
  Typography,
  useToast,
} from '@/components/atoms';
import { ConfirmModal, FormField, PageHeader } from '@/components/molecules';
import { AdminShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  ApiError,
  authApi,
  rolesApi,
  shopsApi,
  usersApi,
  type AuthUser,
  type RoleRecord,
  type ShopRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import {
  extractApiErrors,
  isValidDecimal,
  isValidEmail,
  isValidPhone,
  isValidPin,
  type FieldErrors,
} from '@/lib/validation';

export default function AdminUsersPage() {
  const { setLocale, t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [me, setMe] = React.useState<AuthUser | null>(null);
  const [users, setUsers] = React.useState<AuthUser[]>([]);
  const [roles, setRoles] = React.useState<RoleRecord[]>([]);
  const [shops, setShops] = React.useState<ShopRecord[]>([]);
  const [loading, setLoading] = React.useState(true);

  // Filters
  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');
  const [shopFilter, setShopFilter] = React.useState('');

  // Form state
  const [showForm, setShowForm] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<AuthUser | null>(null);
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [roleId, setRoleId] = React.useState('');
  const [shopId, setShopId] = React.useState('');
  const [contractHours, setContractHours] = React.useState('');
  const [hourlyRate, setHourlyRate] = React.useState('');
  const [kioskPin, setKioskPin] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [saving, setSaving] = React.useState(false);

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }
  const [togglingId, setTogglingId] = React.useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<AuthUser | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);

  const loadAll = React.useCallback(async (currentUser: AuthUser) => {
    const canViewRoles = hasPermission(currentUser, 'roles.view');
    const canViewShops = hasPermission(currentUser, 'restaurant.view');

    const [uRes, rRes, sRes] = await Promise.all([
      usersApi.list(),
      canViewRoles ? rolesApi.list() : Promise.resolve(null),
      canViewShops ? shopsApi.list() : Promise.resolve(null),
    ]);

    setUsers(uRes.data);

    if (rRes) {
      setRoles(rRes.data);
    } else {
      // Derive visible roles from returned users so Managers without roles.view never hit 403
      const seen = new Map<number, RoleRecord>();
      for (const u of uRes.data) {
        if (!seen.has(u.role.id)) {
          seen.set(u.role.id, {
            id: u.role.id,
            name: u.role.name,
            label: u.role.label,
            description: null,
            is_system: true,
            users_count: 0,
            permissions: [],
          });
        }
      }
      setRoles(Array.from(seen.values()));
    }

    if (sRes) {
      setShops(sRes.data);
    } else if (currentUser.shop) {
      setShops([
        {
          id: currentUser.shop.id,
          name: currentUser.shop.name,
          slug: currentUser.shop.slug,
          address: null,
          timezone: currentUser.shop.timezone,
          max_weekly_hours: 48,
          max_weekly_days: 6,
          qr_rotation_seconds: 30,
          is_active: true,
          staff_count: 0,
          manager: null,
        },
      ]);
    }
  }, []);

  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then(async (res) => {
        if (!active) return;
        if (!hasPermission(res.user, 'users.view')) {
          router.replace('/accueil');
          return;
        }
        if (res.user.locale === 'fr' || res.user.locale === 'en') {
          setLocale(res.user.locale);
        }
        setMe(res.user);
        try {
          await loadAll(res.user);
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            router.replace('/login');
            return;
          }
          setFeedback({
            variant: 'error',
            message:
              err instanceof ApiError && err.status < 500
                ? err.message
                : t.auth.serverError,
          });
        }
        if (active) setLoading(false);
      })
      .catch((err) => {
        if (active && err instanceof ApiError && err.status === 401) {
          router.replace('/login');
        } else if (active) {
          router.replace('/login');
        }
      });

    return () => {
      active = false;
    };
  }, [router, setLocale, loadAll, t.auth.serverError]);

  const roleOptions = React.useMemo(
    () =>
      roles.map((r) => ({
        value: String(r.id),
        label: r.label,
        description: r.name,
      })),
    [roles]
  );

  // Only one Super Admin allowed — exclude super_admin from Create/Edit role dropdown
  const assignableRoleOptions = React.useMemo(
    () =>
      roles
        .filter((r) => r.name !== 'super_admin')
        .map((r) => ({
          value: String(r.id),
          label: r.label,
          description: r.name,
        })),
    [roles]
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

  const selectedRole = roles.find((r) => String(r.id) === roleId) ?? null;
  const requiresShop = selectedRole ? selectedRole.name !== 'super_admin' : true;

  const filteredUsers = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && String(u.role.id) !== roleFilter) return false;
      if (shopFilter && String(u.shop?.id ?? '') !== shopFilter) return false;
      if (needle) {
        return (
          u.name.toLowerCase().includes(needle) ||
          u.email.toLowerCase().includes(needle)
        );
      }
      return true;
    });
  }, [users, search, roleFilter, shopFilter]);

  function openCreate() {
    setEditingUser(null);
    setName('');
    setEmail('');
    setPhone('');
    const defaultRole = roles.find((r) => r.name === 'manager') ?? roles[0];
    setRoleId(defaultRole ? String(defaultRole.id) : '');
    setShopId(shops[0] ? String(shops[0].id) : '');
    setContractHours('');
    setHourlyRate('');
    setKioskPin('');
    setFieldErrors({});
    setFeedback(null);
    setShowForm(true);
  }

  function openEdit(target: AuthUser) {
    setEditingUser(target);
    setName(target.name);
    setEmail(target.email);
    setPhone(target.phone ?? '');
    setRoleId(String(target.role.id));
    setShopId(target.shop ? String(target.shop.id) : '');
    setContractHours(
      target.contract_hours !== null ? String(target.contract_hours) : ''
    );
    setHourlyRate(
      target.hourly_rate !== null && target.hourly_rate !== undefined
        ? String(target.hourly_rate)
        : ''
    );
    setKioskPin('');
    setFieldErrors({});
    setFeedback(null);
    setShowForm(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const errs: FieldErrors = {};
    if (!name.trim()) {
      errs.name = t.validation.required;
    } else if (name.trim().length < 2) {
      errs.name = t.validation.minLength.replace('{min}', '2');
    } else if (name.trim().length > 255) {
      errs.name = t.validation.maxLength.replace('{max}', '255');
    }

    if (!email.trim()) {
      errs.email = t.validation.required;
    } else if (!isValidEmail(email)) {
      errs.email = t.validation.invalidEmail;
    }

    if (phone.trim() && !isValidPhone(phone)) {
      errs.phone = t.validation.invalidPhone;
    }

    if (!roleId) {
      errs.role_id = t.validation.required;
    }

    if (requiresShop && !shopId) {
      errs.shop_id = t.validation.shopRequiredForRole;
    }

    if (contractHours.trim() && !isValidDecimal(contractHours, 0, 168, 2)) {
      errs.contract_hours = t.validation.invalidNumberRange
        .replace('{min}', '0')
        .replace('{max}', '168');
    }

    if (hourlyRate.trim() && !isValidDecimal(hourlyRate, 0, 500, 2)) {
      errs.hourly_rate = t.validation.invalidNumberRange
        .replace('{min}', '0')
        .replace('{max}', '500');
    }

    if (kioskPin.trim() && !isValidPin(kioskPin)) {
      errs.kiosk_pin = t.validation.invalidPin;
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        role_id: Number(roleId),
        shop_id: requiresShop ? Number(shopId) : null,
        contract_hours: contractHours.trim() ? Number(contractHours) : null,
        hourly_rate: hourlyRate.trim() ? Number(hourlyRate) : null,
        ...(kioskPin.trim() ? { kiosk_pin: kioskPin.trim() } : {}),
      };

      if (editingUser) {
        await usersApi.update(editingUser.id, payload);
        setFeedback({ variant: 'success', message: t.users.updatedSuccess });
        toast.success(t.users.updatedSuccess);
      } else {
        await usersApi.create(payload);
        setFeedback({ variant: 'success', message: t.users.createdSuccess });
        toast.success(t.users.createdSuccess);
      }

      setShowForm(false);
      setEditingUser(null);
      if (me) await loadAll(me);
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setFieldErrors(apiErrs);
      }
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      setFeedback({ variant: 'error', message: msg });
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(target: AuthUser) {
    setTogglingId(target.id);
    setFeedback(null);
    try {
      const res = await usersApi.updateStatus(target.id, !target.is_active);
      if (me) await loadAll(me);
      setFeedback({ variant: 'success', message: res.message });
      toast.success(res.message);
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

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await usersApi.remove(pendingDelete.id);
      setPendingDelete(null);
      if (me) await loadAll(me);
      setFeedback({ variant: 'success', message: t.users.deletedSuccess });
      toast.success(t.users.deletedSuccess);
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

  const canCreate = hasPermission(me, 'users.create');
  const canEdit = hasPermission(me, 'users.edit');
  const canToggleStatus = hasPermission(me, 'users.status');
  const canDelete = hasPermission(me, 'users.delete');

  return (
    <AdminShell user={me}>
      {/* Header Row */}
      <PageHeader
        title={t.users.title}
        subtitle={t.users.subtitle}
        actions={
          canCreate ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              pill={false}
              onClick={openCreate}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.users.createButton}</span>
            </Button>
          ) : null
        }
      />

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      {/* Create / Edit Form Card */}
      {showForm ? (
        <Card className="p-gutter-lg rounded-[14px] gap-gutter-md">
          <Typography variant="headline-sm" as="h2">
            {editingUser ? t.users.editTitle : t.users.createTitle}
          </Typography>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
              <FormField
                id="user-name"
                label={t.users.nameLabel}
                placeholder={t.users.namePlaceholder}
                required
                pill={false}
                value={name}
                error={fieldErrors.name}
                onChange={(e) => {
                  setName(e.target.value);
                  clearFieldError('name');
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />
              <FormField
                id="user-email"
                type="email"
                label={t.users.emailLabel}
                placeholder={t.users.emailPlaceholder}
                required
                pill={false}
                value={email}
                error={fieldErrors.email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError('email');
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />
              <FormField
                id="user-phone"
                label={t.users.phoneLabel}
                placeholder={t.users.phonePlaceholder}
                pill={false}
                value={phone}
                error={fieldErrors.phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  clearFieldError('phone');
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
              <SelectDropdown
                id="user-role"
                label={t.users.roleLabel}
                placeholder={t.users.rolePlaceholder}
                options={
                  editingUser?.role.name === 'super_admin'
                    ? roleOptions
                    : assignableRoleOptions
                }
                disabled={editingUser?.role.name === 'super_admin'}
                value={roleId}
                error={fieldErrors.role_id}
                onChange={(val) => {
                  setRoleId(val);
                  clearFieldError('role_id');
                }}
              />

              <SelectDropdown
                id="user-shop"
                label={t.users.shopLabel}
                placeholder={t.users.shopPlaceholder}
                options={shopOptions}
                value={requiresShop ? shopId : ''}
                disabled={!requiresShop}
                error={fieldErrors.shop_id}
                onChange={(val) => {
                  setShopId(val);
                  clearFieldError('shop_id');
                }}
              />

              <FormField
                id="user-contract"
                type="number"
                step="0.5"
                min="0"
                max="168"
                label={t.users.contractHoursLabel}
                placeholder="35"
                pill={false}
                value={contractHours}
                error={fieldErrors.contract_hours}
                onChange={(e) => {
                  setContractHours(e.target.value);
                  clearFieldError('contract_hours');
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />

              <FormField
                id="user-hourly-rate"
                type="number"
                step="0.01"
                min="0"
                max="500"
                label={t.users.hourlyRateLabel}
                placeholder="14.50"
                pill={false}
                value={hourlyRate}
                error={fieldErrors.hourly_rate}
                onChange={(e) => {
                  setHourlyRate(e.target.value);
                  clearFieldError('hourly_rate');
                }}
                className="min-h-[46px] text-body-md bg-surface"
              />

              {selectedRole?.name !== 'super_admin' ? (
                <FormField
                  id="user-kiosk-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  label={t.users.kioskPinLabel}
                  placeholder={
                    editingUser?.has_kiosk_pin
                      ? t.users.kioskPinSetPlaceholder
                      : t.users.kioskPinPlaceholder
                  }
                  pill={false}
                  value={kioskPin}
                  error={fieldErrors.kiosk_pin}
                  onChange={(e) => {
                    setKioskPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    clearFieldError('kiosk_pin');
                  }}
                  className="min-h-[46px] text-body-md bg-surface"
                />
              ) : null}
            </div>

            {!editingUser ? (
              <AlertBanner variant="warning" message={t.users.tempPasswordHint} />
            ) : null}

            <div className="flex items-center justify-end gap-gutter-sm">
              <Button
                type="button"
                variant="tertiary"
                pill={false}
                onClick={() => setShowForm(false)}
              >
                {t.users.cancel}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                pill={false}
                disabled={saving}
              >
                {saving
                  ? t.users.saving
                  : editingUser
                    ? t.users.saveButton
                    : t.users.createSubmit}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Filter Bar with Centralized Custom Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
        <div className="relative">
          <Search
            className="w-4 h-4 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="search-users"
            type="search"
            pill={false}
            hasLeadingIcon
            placeholder={t.users.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="bg-surface min-h-[46px]"
          />
        </div>

        <SelectDropdown
          id="filter-role"
          placeholder={t.users.allRoles}
          options={[{ value: '', label: t.users.allRoles }, ...roleOptions]}
          value={roleFilter}
          onChange={(val) => setRoleFilter(val)}
        />

        <SelectDropdown
          id="filter-shop"
          placeholder={t.users.allShops}
          options={[{ value: '', label: t.users.allShops }, ...shopOptions]}
          value={shopFilter}
          onChange={(val) => setShopFilter(val)}
        />
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden flex flex-col gap-3">
        {loading ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.auth.loadingSession}</Typography>
          </Card>
        ) : filteredUsers.length === 0 ? (
          <Card className="p-gutter-lg rounded-[12px] text-center">
            <Typography variant="body-md">{t.users.empty}</Typography>
          </Card>
        ) : (
          filteredUsers.map((u) => {
            const isSelf = me?.id === u.id;
            return (
              <div
                key={u.id}
                className="rounded-[12px] bg-surface border border-outline-variant p-gutter-md flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <Avatar
                      name={u.name}
                      src={u.avatar_url}
                      size="sm"
                      tone={u.role.name === 'super_admin' ? 'dark' : 'primary'}
                    />
                    <div className="flex flex-col min-w-0">
                      <Typography variant="label-md" as="span" className="truncate">
                        {u.name}
                      </Typography>
                      <Typography variant="body-sm" as="span" className="truncate">
                        {u.email}
                      </Typography>
                    </div>
                  </div>
                  <Badge
                    variant={u.is_active ? 'success' : 'error'}
                    className={
                      u.is_active
                        ? 'bg-success-container text-on-success-container shrink-0'
                        : 'bg-error-container text-on-error-container shrink-0'
                    }
                  >
                    {u.is_active ? t.users.statusActive : t.users.statusInactive}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-body-sm">
                  <Badge variant={u.role.name === 'super_admin' ? 'warning' : 'neutral'}>
                    {u.role.label}
                  </Badge>
                  <span className="text-on-surface-variant truncate">
                    {u.shop ? u.shop.name : t.auth.allShopsLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-outline-variant">
                  {canToggleStatus ? (
                    <button
                      type="button"
                      disabled={
                        isSelf ||
                        u.role.name === 'super_admin' ||
                        togglingId === u.id
                      }
                      aria-label={
                        u.is_active ? t.users.disableAction : t.users.enableAction
                      }
                      onClick={() => handleToggleStatus(u)}
                      className="inline-flex items-center gap-1 px-2.5 h-9 rounded-md border border-outline-variant bg-surface text-label-sm text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {u.is_active
                          ? t.users.disableAction
                          : t.users.enableAction}
                      </span>
                    </button>
                  ) : null}
                  {canEdit ? (
                    <button
                      type="button"
                      disabled={isSelf}
                      aria-label={t.users.editTitle}
                      onClick={() => openEdit(u)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : null}
                  {canDelete ? (
                    <button
                      type="button"
                      disabled={isSelf}
                      aria-label={t.roles.deleteButton}
                      onClick={() => setPendingDelete(u)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-error hover:bg-error-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Users Table (>= md) */}
      <div className="hidden md:block rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-outline-variant text-body-sm text-on-surface-variant">
              <th className="px-gutter-lg py-gutter-md font-medium">
                {t.users.colUser}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.users.colRole}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.users.colShop}
              </th>
              <th className="px-gutter-md py-gutter-md font-medium">
                {t.users.colStatus}
              </th>
              <th className="px-gutter-lg py-gutter-md font-medium text-right">
                {t.users.colAction}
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
            ) : filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-gutter-lg py-gutter-xl text-center">
                  <Typography variant="body-md">{t.users.empty}</Typography>
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const isSelf = me?.id === u.id;
                return (
                  <tr
                    key={u.id}
                    className="border-b last:border-b-0 border-outline-variant"
                  >
                    <td className="px-gutter-lg py-gutter-md">
                      <div className="flex items-center gap-gutter-sm">
                        <Avatar
                          name={u.name}
                          size="sm"
                          tone={u.role.name === 'super_admin' ? 'dark' : 'primary'}
                        />
                        <div className="flex flex-col min-w-0">
                          <Typography variant="label-md" as="span" className="truncate">
                            {u.name}
                          </Typography>
                          <Typography variant="body-sm" as="span" className="truncate">
                            {u.email}
                          </Typography>
                        </div>
                      </div>
                    </td>

                    <td className="px-gutter-md py-gutter-md">
                      <Badge
                        variant={
                          u.role.name === 'super_admin'
                            ? 'warning'
                            : u.role.name === 'manager'
                              ? 'neutral'
                              : 'neutral'
                        }
                      >
                        {u.role.label}
                      </Badge>
                    </td>

                    <td className="px-gutter-md py-gutter-md">
                      <Typography variant="body-md" as="span">
                        {u.shop ? u.shop.name : t.auth.allShopsLabel}
                      </Typography>
                    </td>

                    <td className="px-gutter-md py-gutter-md">
                      <Badge
                        variant={u.is_active ? 'success' : 'error'}
                        className={
                          u.is_active
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-error-container text-on-error-container'
                        }
                      >
                        {u.is_active ? t.users.statusActive : t.users.statusInactive}
                      </Badge>
                    </td>

                    <td className="px-gutter-lg py-gutter-md text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canToggleStatus ? (
                          <button
                            type="button"
                            disabled={
                              isSelf ||
                              u.role.name === 'super_admin' ||
                              togglingId === u.id
                            }
                            aria-label={
                              u.is_active ? t.users.disableAction : t.users.enableAction
                            }
                            onClick={() => handleToggleStatus(u)}
                            className="inline-flex items-center gap-1 px-2.5 h-9 rounded-md border border-outline-variant bg-surface text-label-sm text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Power className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {u.is_active
                                ? t.users.disableAction
                                : t.users.enableAction}
                            </span>
                          </button>
                        ) : null}
                        {canEdit ? (
                          <button
                            type="button"
                            disabled={isSelf}
                            aria-label={t.users.editTitle}
                            onClick={() => openEdit(u)}
                            className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                        ) : null}
                        {canDelete ? (
                          <button
                            type="button"
                            disabled={isSelf}
                            aria-label={t.roles.deleteButton}
                            onClick={() => setPendingDelete(u)}
                            className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-error hover:bg-error-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={t.users.confirmDeleteTitle}
        description={`${t.users.confirmDeleteDesc} ${pendingDelete?.name ?? ''} (${pendingDelete?.email ?? ''})?`}
        confirmLabel={deleting ? t.users.deletingButton : t.users.confirmDeleteButton}
        cancelLabel={t.users.cancel}
        loading={deleting}
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </AdminShell>
  );
}
