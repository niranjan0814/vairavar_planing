'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Globe, IdCard, Mail, Phone, Shield } from 'lucide-react';
import { AlertBanner, Badge, Card, Typography } from '@/components/atoms';
import { InfoRow, ProfileAvatarPicker } from '@/components/molecules';
import { ProfilePasswordCard } from '@/components/organisms';
import { AdminShell } from '@/components/templates';
import { useI18n, type Locale } from '@/i18n';
import { ApiError, authApi, type AuthUser } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function AdminProfilePage() {
  const { locale, setLocale, t } = useI18n();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(true);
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
        if (!active) return;
        if (res.user.role.name !== 'super_admin') {
          router.replace('/accueil');
          return;
        }
        if (res.user.locale === 'fr' || res.user.locale === 'en') {
          setLocale(res.user.locale);
        }
        setUser(res.user);
        setLoading(false);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
  }, [router, setLocale]);

  async function handleLanguageChange(nextLocale: Locale) {
    if (nextLocale === locale || savingLang) return;
    setSavingLang(true);
    setLangFeedback(null);
    const prev = locale;
    setLocale(nextLocale);

    try {
      const res = await authApi.updatePreferences(nextLocale);
      setUser(res.user);
      setLangFeedback({
        variant: 'success',
        message: nextLocale === 'en' ? 'Language saved.' : 'Langue enregistrée.',
      });
    } catch (err) {
      setLocale(prev);
      setLangFeedback({
        variant: 'error',
        message:
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError,
      });
    } finally {
      setSavingLang(false);
    }
  }

  return (
    <AdminShell user={user}>
      <div className="flex flex-col gap-1">
        <Typography variant="headline-lg" as="h1">
          {t.profile.title}
        </Typography>
        <Typography variant="body-md">
          {t.admin.superAdminLabel}
        </Typography>
      </div>

      {loading ? (
        <Typography variant="body-md" className="py-gutter-xl text-center">
          {t.auth.loadingSession}
        </Typography>
      ) : user ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
          {/* Left Column: Identity + Info + Language */}
          <div className="flex flex-col gap-gutter-lg">
            <section className="rounded-[14px] bg-secondary text-on-secondary p-gutter-lg flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md min-w-0">
                <ProfileAvatarPicker user={user} onUpdated={setUser} />
                <div className="flex flex-col min-w-0 gap-0.5">
                  <span className="text-label-sm text-primary">
                    {user.role.label}
                  </span>
                  <Typography
                    variant="headline-md"
                    as="h2"
                    className="text-on-secondary truncate"
                  >
                    {user.name}
                  </Typography>
                  <span className="text-body-sm text-on-secondary/75 truncate">
                    {user.email}
                  </span>
                </div>
              </div>
              <Badge
                variant="success"
                className="bg-success-container text-on-success-container shrink-0"
              >
                {t.profile.activeStatus}
              </Badge>
            </section>

            <Card className="p-gutter-lg gap-gutter-sm rounded-[14px]">
              <div className="flex items-center justify-between gap-gutter-sm pb-1">
                <Typography variant="headline-sm" as="h2">
                  {t.profile.personalInfoTitle}
                </Typography>
                <IdCard className="w-5 h-5 text-on-surface-variant" aria-hidden="true" />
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
                icon={Shield}
                label={t.auth.roleLabel}
                value={user.role.label}
              />
            </Card>

            {/* Language Preference Card */}
            <Card className="p-gutter-lg gap-gutter-md rounded-[14px]">
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-0.5">
                  <Typography variant="headline-sm" as="h2">
                    {t.profile.languageTitle}
                  </Typography>
                  <Typography variant="body-sm">{t.profile.languageHint}</Typography>
                </div>
                <Globe className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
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
          </div>

          {/* Right Column: Change Password */}
          <div className="flex flex-col gap-gutter-lg">
            {user.must_change_password ? (
              <AlertBanner variant="warning" message={t.auth.tempPasswordWarning} />
            ) : null}

            <ProfilePasswordCard
              onPasswordChanged={() =>
                setUser((prev) =>
                  prev ? { ...prev, must_change_password: false } : prev
                )
              }
            />
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
