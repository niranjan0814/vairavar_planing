'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Store } from 'lucide-react';
import { AlertBanner, Button, Card, Typography } from '@/components/atoms';
import { FormField, PageHeader } from '@/components/molecules';
import { AdminShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import { ApiError, authApi, shopsApi, type AuthUser } from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import { extractApiErrors, type FieldErrors } from '@/lib/validation';

export default function CreateRestaurantPage() {
  const { setLocale, t } = useI18n();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [name, setName] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [postalCode, setPostalCode] = React.useState('');
  const [city, setCity] = React.useState('');
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [submitting, setSubmitting] = React.useState(false);

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then((meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'restaurant.create')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
  }, [router, setLocale]);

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

    const fullAddress = [
      address.trim(),
      [postalCode.trim(), city.trim()].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', ');

    if (fullAddress.length > 500) {
      errs.address = t.validation.maxLength.replace('{max}', '500');
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      await shopsApi.create({
        name: name.trim(),
        address: fullAddress || undefined,
      });

      setFeedback({ variant: 'success', message: t.admin.createRestaurantSuccess });
      window.setTimeout(() => router.push('/admin/restaurants'), 900);
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setFieldErrors(apiErrs);
      }
      setFeedback({
        variant: 'error',
        message:
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminShell user={user}>
      <PageHeader
        title={t.admin.createTitle}
        subtitle={t.admin.createSubtitle}
        backHref="/admin/restaurants"
        backLabel={t.admin.backToRestaurants}
      />

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-lg w-full">
        <Card className="p-gutter-lg sm:p-gutter-xl rounded-[14px] gap-gutter-lg w-full">
          <div className="flex items-center gap-3 pb-gutter-sm border-b border-outline-variant">
            <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" aria-hidden="true" />
            </div>
            <Typography variant="headline-sm" as="h2">
              {t.admin.shopInfoSection}
            </Typography>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <FormField
              id="shop-name"
              label={t.admin.shopNameLabel}
              placeholder={t.admin.shopNamePlaceholder}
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
              id="shop-address"
              label={t.admin.addressLabel}
              placeholder={t.admin.addressPlaceholder}
              pill={false}
              value={address}
              error={fieldErrors.address}
              onChange={(e) => {
                setAddress(e.target.value);
                clearFieldError('address');
              }}
              className="min-h-[46px] text-body-md bg-surface"
            />

            <FormField
              id="shop-postal"
              label={t.admin.postalCodeLabel}
              placeholder={t.admin.postalCodePlaceholder}
              pill={false}
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              className="min-h-[46px] text-body-md bg-surface"
            />
            <FormField
              id="shop-city"
              label={t.admin.cityLabel}
              placeholder={t.admin.cityPlaceholder}
              pill={false}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="min-h-[46px] text-body-md bg-surface"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-gutter-sm pt-gutter-md border-t border-outline-variant">
            <Link
              href="/admin/restaurants"
              className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded-md border border-outline-variant bg-surface text-label-md text-on-surface hover:bg-surface-container transition-colors"
            >
              {t.admin.cancelButton}
            </Link>

            <Button
              type="submit"
              variant="primary"
              pill={false}
              disabled={submitting}
              className="min-h-[44px]"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>
                {submitting ? t.admin.creatingButton : t.admin.createRestaurantOnlyButton}
              </span>
            </Button>
          </div>
        </Card>
      </form>
    </AdminShell>
  );
}
