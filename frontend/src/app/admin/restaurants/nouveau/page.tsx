'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Store } from 'lucide-react';
import { AlertBanner, Button, Card, Typography } from '@/components/atoms';
import { FormField } from '@/components/molecules';
import { AdminShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import { ApiError, authApi, shopsApi, type AuthUser } from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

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
  const [submitting, setSubmitting] = React.useState(false);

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

    if (!name.trim()) {
      setFeedback({ variant: 'error', message: t.auth.validationError });
      return;
    }

    const fullAddress = [
      address.trim(),
      [postalCode.trim(), city.trim()].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', ');

    setSubmitting(true);
    try {
      await shopsApi.create({
        name: name.trim(),
        address: fullAddress || undefined,
      });

      setFeedback({ variant: 'success', message: t.admin.createRestaurantSuccess });
      window.setTimeout(() => router.push('/admin/restaurants'), 900);
    } catch (err) {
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
      <div className="flex flex-col gap-gutter-xs">
        <Link
          href="/admin/restaurants"
          className="inline-flex items-center gap-1.5 text-label-sm text-on-surface-variant hover:text-on-surface self-start mb-1"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t.admin.backToRestaurants}</span>
        </Link>
        <Typography variant="headline-lg" as="h1">
          {t.admin.createTitle}
        </Typography>
        <Typography variant="body-md">{t.admin.createSubtitle}</Typography>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg max-w-[640px]">
        <Card className="p-gutter-lg rounded-[20px] gap-gutter-md">
          <div className="flex items-center gap-gutter-sm pb-1 border-b border-outline-variant">
            <Store className="w-5 h-5 text-on-surface-variant" aria-hidden="true" />
            <Typography variant="headline-sm" as="h2">
              {t.admin.shopInfoSection}
            </Typography>
          </div>

          <FormField
            id="shop-name"
            label={t.admin.shopNameLabel}
            placeholder={t.admin.shopNamePlaceholder}
            required
            pill={false}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[46px] text-body-md bg-surface"
          />

          <FormField
            id="shop-address"
            label={t.admin.addressLabel}
            placeholder={t.admin.addressPlaceholder}
            pill={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="min-h-[46px] text-body-md bg-surface"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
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
        </Card>

        <div className="flex items-center justify-end gap-gutter-sm">
          <Link
            href="/admin/restaurants"
            className="inline-flex items-center justify-center min-h-[48px] px-gutter-lg rounded-md border border-outline-variant bg-surface text-label-md text-on-surface hover:bg-surface-container transition-colors"
          >
            {t.admin.cancelButton}
          </Link>

          <Button
            type="submit"
            variant="primary"
            pill={false}
            disabled={submitting}
            className="min-h-[48px]"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>
              {submitting ? t.admin.creatingButton : t.admin.createRestaurantOnlyButton}
            </span>
          </Button>
        </div>
      </form>
    </AdminShell>
  );
}
