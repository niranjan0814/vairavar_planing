'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Grid3X3, Shield } from 'lucide-react';
import { Typography } from '@/components/atoms';
import {
  RoleManagementTab,
  RolePermissionMatrixTab,
} from '@/components/organisms';
import { AdminShell } from '@/components/templates';
import { useI18n } from '@/i18n';
import {
  authApi,
  rolesApi,
  type AuthUser,
  type PermissionRecord,
  type RoleRecord,
} from '@/lib/api';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';

type TabKey = 'roles' | 'matrix';

export default function AdminRolesPage() {
  const { setLocale, t } = useI18n();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [roles, setRoles] = React.useState<RoleRecord[]>([]);
  const [groupedPermissions, setGroupedPermissions] = React.useState<
    Record<string, PermissionRecord[]>
  >({});
  const [activeTab, setActiveTab] = React.useState<TabKey>('matrix');
  const [loading, setLoading] = React.useState(true);

  const loadData = React.useCallback(async () => {
    const [rolesRes, permsRes] = await Promise.all([
      rolesApi.list(),
      rolesApi.permissions(),
    ]);
    setRoles(rolesRes.data);
    setGroupedPermissions(permsRes.data);
  }, []);

  React.useEffect(() => {
    let active = true;

    authApi
      .me()
      .then(async (meRes) => {
        if (!active) return;
        if (!hasPermission(meRes.user, 'roles.view')) {
          router.replace('/accueil');
          return;
        }
        if (meRes.user.locale === 'fr' || meRes.user.locale === 'en') {
          setLocale(meRes.user.locale);
        }
        setUser(meRes.user);
        await loadData();
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) router.replace('/login');
      });

    return () => {
      active = false;
    };
  }, [router, setLocale, loadData]);

  const tabs: { key: TabKey; label: string; icon: typeof Shield }[] = [
    { key: 'roles', label: t.roles.tabRoles, icon: Shield },
    { key: 'matrix', label: t.roles.tabMatrix, icon: Grid3X3 },
  ];

  return (
    <AdminShell user={user}>
      <div className="flex flex-col gap-1">
        <Typography variant="headline-lg" as="h1">
          {t.roles.title}
        </Typography>
        <Typography variant="body-md">{t.roles.subtitle}</Typography>
      </div>

      {/* 2-Tab Switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-md bg-surface border border-outline-variant self-start">
        {tabs.map(({ key, label, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={cn(
                'inline-flex items-center gap-gutter-sm px-4 py-2.5 rounded-sm text-label-md transition-colors cursor-pointer',
                isActive
                  ? 'bg-secondary text-on-secondary'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
              )}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <Typography variant="body-md" className="text-center py-gutter-xl">
          {t.auth.loadingSession}
        </Typography>
      ) : activeTab === 'roles' ? (
        <RoleManagementTab roles={roles} onRefresh={loadData} />
      ) : (
        <RolePermissionMatrixTab
          roles={roles}
          groupedPermissions={groupedPermissions}
          onRefresh={loadData}
        />
      )}
    </AdminShell>
  );
}
