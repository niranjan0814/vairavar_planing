'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Globe, IdCard, LogOut, Mail, Phone, Store } from 'lucide-react';
import { AlertBanner, Badge, Card, Typography } from '@/components/atoms';
import { InfoRow, ProfileAvatarPicker, StatCard } from '@/components/molecules';
import { ProfilePasswordCard } from '@/components/organisms';
import { StaffShell } from '@/components/templates';
import { useI18n, type Locale } from '@/i18n';
import { ApiError, authApi, type AuthUser } from '@/lib/api';
import { cn } from '@/lib/utils';

function formatTenure(
  createdAt: string | undefined,
  locale: 'fr' | 'en',
  lessThanMonth: string,
  sincePrefix: string
) {
  if (!createdAt) {
    return { value: '—', subtitle: '—' };
  }

  const start = new Date(createdAt);
  const now = new Date();
  let months =
    (now.getFullYear() - start.getFullYear()) * 12 +
    (now.getMonth() - start.getMonth());
  if (months < 0) months = 0;

  let value = lessThanMonth;
  if (months >= 12) {
    const years = Math.floor(months / 12);
    const rem = months % 12;
    if (locale === 'fr') {
      value =
        rem > 0
          ? `${years} an${years > 1 ? 's' : ''} ${rem} mois`
          : `${years} an${years > 1 ? 's' : ''}`;
    } else {
      value = rem > 0 ? `${years}y ${rem}m` : `${years}y`;
    }
  } else if (months >= 1) {
    value = locale === 'fr' ? `${months} mois` : `${months} mo`;
  }

  const monthYear = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    month: 'short',
    year: 'numeric',
  }).format(start);

  return { value, subtitle: `${sincePrefix} ${monthYear}` };
}

export default function ProfilPage() {
  const { locale, setLocale, t } = useI18n();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [savingLang, setSavingLang] = React.useState(false);
  const [langFeedback, setLangFeedback] = React.useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then((res) => {
        if (active) {
          if (res.user.locale === 'fr' || res.user.locale === 'en') {
            setLocale(res.user.locale);
          }
          setUser(res.user);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          router.replace('/login');
        }
      });

    return () => {
      active = false;
    };
  }, [router, setLocale]);

  async function handleLanguageChange(nextLocale: Locale) {
    if (nextLocale === locale || savingLang) return;
    setSavingLang(true);
    setLangFeedback(null);
    const previousLocale = locale;
    setLocale(nextLocale);

    try {
      const res = await authApi.updatePreferences(nextLocale);
      setUser(res.user);
      setLangFeedback({
        variant: 'success',
        message:
          nextLocale === 'en' ? 'Language saved.' : 'Langue enregistrée.',
      });
    } catch (error) {
      setLocale(previousLocale);
      setLangFeedback({
        variant: 'error',
        message:
          error instanceof ApiError && error.status < 500
            ? error.message
            : t.auth.serverError,
      });
    } finally {
      setSavingLang(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
    } finally {
      router.replace('/login');
    }
  }

  const shopName = user?.shop?.name ?? t.auth.allShopsLabel;
  const contractValue =
    user?.contract_hours !== null && user?.contract_hours !== undefined
      ? `${user.contract_hours}h ${t.profile.contractUnit}`
      : '—';
  const contractSubtitle =
    user?.contract_hours !== null && user?.contract_hours !== undefined
      ? user.contract_hours >= 35
        ? t.profile.fullTime
        : t.profile.partTime
      : t.profile.notSet;

  const tenure = formatTenure(
    user?.created_at,
    locale,
    t.profile.lessThanMonth,
    t.profile.sincePrefix
  );

  return (
    <StaffShell shopName={loading ? '…' : shopName} userName={user?.name ?? ''} user={user}>
      {loading ? (
        <Typography variant="body-md" className="text-center py-gutter-xl">
          {t.auth.loadingSession}
        </Typography>
      ) : user ? (
        <>
          <section className="flex flex-col gap-1">
            <Typography variant="label-md" as="p" className="text-on-surface-variant">
              {t.profile.eyebrow}
            </Typography>
            <div className="flex items-center justify-between gap-gutter-sm">
              <Typography variant="headline-lg" as="h1">
                {t.profile.title}
              </Typography>
              <Badge
                variant={user.is_active ? 'success' : 'error'}
                className={
                  user.is_active
                    ? 'bg-success-container text-on-success-container'
                    : ''
                }
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                <span>
                  {user.is_active ? t.profile.activeStatus : t.profile.inactiveStatus}
                </span>
              </Badge>
            </div>
          </section>

          {/* Dark Identity Card */}
          <section className="rounded-[14px] bg-secondary text-on-secondary p-gutter-lg flex items-center gap-gutter-md">
            <ProfileAvatarPicker user={user} onUpdated={setUser} />
            <div className="flex flex-col min-w-0 gap-0.5">
              <span className="text-label-sm text-primary">{user.role.label}</span>
              <Typography
                variant="headline-md"
                as="h2"
                className="text-on-secondary truncate"
              >
                {user.name}
              </Typography>
              <span className="text-body-sm text-on-secondary/75 truncate">
                {shopName}
              </span>
            </div>
          </section>

          {/* Contract & Tenure Bento Cards */}
          <div className="grid grid-cols-2 gap-gutter-sm">
            <StatCard
              label={t.profile.contractLabel}
              value={contractValue}
              subtitle={contractSubtitle}
            />
            <StatCard
              label={t.profile.tenureLabel}
              value={tenure.value}
              subtitle={tenure.subtitle}
              subtitleTone="success"
            />
          </div>

          {user.must_change_password ? (
            <AlertBanner variant="warning" message={t.auth.tempPasswordWarning} />
          ) : null}

          {/* Personal Info Card */}
          <Card className="p-gutter-lg gap-gutter-sm rounded-[14px]">
            <div className="flex items-center justify-between gap-gutter-sm pb-1">
              <Typography variant="headline-sm" as="h2">
                {t.profile.personalInfoTitle}
              </Typography>
              <IdCard
                className="w-5 h-5 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            </div>

            <InfoRow
              icon={Mail}
              label={t.profile.workEmailLabel}
              value={user.email}
            />
            <div className="h-px bg-outline-variant" />
            <InfoRow
              icon={Phone}
              label={t.profile.phoneLabel}
              value={user.phone ?? t.profile.phoneEmpty}
            />
            <div className="h-px bg-outline-variant" />
            <InfoRow
              icon={Store}
              label={t.profile.restaurantLabel}
              value={shopName}
            />
          </Card>

          {/* Language Preference Card (saved per user in DB) */}
          <Card className="p-gutter-lg gap-gutter-md rounded-[14px]">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-0.5">
                <Typography variant="headline-sm" as="h2">
                  {t.profile.languageTitle}
                </Typography>
                <Typography variant="body-sm">{t.profile.languageHint}</Typography>
              </div>
              <Globe
                className="w-5 h-5 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            </div>

            {langFeedback ? (
              <AlertBanner
                variant={langFeedback.variant}
                message={langFeedback.message}
              />
            ) : null}

            <div className="grid grid-cols-2 gap-gutter-sm">
              {(
                [
                  { code: 'fr', label: 'Français' },
                  { code: 'en', label: 'English' },
                ] as const
              ).map(({ code, label }) => {
                const isActive = locale === code;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={savingLang}
                    aria-pressed={isActive}
                    onClick={() => handleLanguageChange(code)}
                    className={cn(
                      'min-h-[48px] rounded-full border text-label-md transition-colors duration-state-change ease-state-change cursor-pointer disabled:opacity-60',
                      isActive
                        ? 'bg-secondary border-secondary text-on-secondary'
                        : 'bg-surface-container border-outline-variant text-on-surface hover:bg-surface-container-high'
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Change Password Card (real backend API) */}
          <ProfilePasswordCard
            onPasswordChanged={() =>
              setUser((prev) =>
                prev ? { ...prev, must_change_password: false } : prev
              )
            }
          />

          {/* Logout Button */}
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-gutter-sm px-gutter-lg rounded-full border border-error bg-surface text-error text-label-md hover:bg-error-container transition-colors duration-state-change ease-state-change cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-5 h-5" aria-hidden="true" />
            <span>{loggingOut ? t.auth.loggingOut : t.profile.logoutButton}</span>
          </button>
        </>
      ) : null}
    </StaffShell>
  );
}
