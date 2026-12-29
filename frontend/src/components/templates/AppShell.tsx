'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Clock,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  QrCode,
  Settings,
  ShieldCheck,
  Store,
  Tablet,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { Avatar, Typography } from '@/components/atoms';
import { AppTopBar, BottomNav } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { authApi, type AuthUser } from '@/lib/api';
import { useCachedAuthUser } from '@/lib/authCache';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';

interface AppShellProps {
  user: AuthUser | null;
  shopName?: string;
  userName?: string;
  maxWidthClass?: string;
  onAvatarClick?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  user,
  shopName,
  userName,
  maxWidthClass = 'max-w-[1120px]',
  onAvatarClick,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);

  const cachedUser = useCachedAuthUser();
  const effectiveUser = user ?? cachedUser;

  const isSuperAdmin = effectiveUser?.role.name === 'super_admin';
  const bypassClockIn = hasPermission(effectiveUser, 'clockin.bypass');
  const hideStaffClockIn = isSuperAdmin || bypassClockIn;
  const displayName = effectiveUser?.name ?? userName ?? '';
  const displayShop = shopName ?? effectiveUser?.shop?.name ?? t.auth.allShopsLabel;
  const profileHref = isSuperAdmin ? '/admin/profil' : '/profil';

  // Core staff clock-in links shown only for roles that require clock-in
  const coreLinks = !hideStaffClockIn
    ? [
        { href: '/accueil', label: t.staff.navHome, icon: Home, matchPrefix: '/accueil' },
        {
          href: '/planning',
          label: t.staff.navPlanning,
          icon: CalendarDays,
          matchPrefix: '/planning',
        },
        {
          href: '/heures',
          label: t.staff.navHours,
          icon: Clock,
          matchPrefix: '/heures',
        },
        {
          href: profileHref,
          label: t.staff.navProfile,
          icon: User,
          matchPrefix: '/profil',
        },
      ]
    : [];

  // Dynamic management links controlled purely by DB Role × Permission Matrix
  const managementLinks = [
    {
      href: '/manager',
      label: t.dashboard.navLabel,
      icon: LayoutDashboard,
      matchPrefix: '/manager',
      permission: 'time_entries.view',
    },
    {
      href: '/manager/planning',
      label: t.teamPlanning.navLabel,
      icon: CalendarRange,
      matchPrefix: '/manager/planning',
      permission: 'shifts.view',
    },
    {
      href: '/manager/pointages',
      label: t.timeEntries.navLabel,
      icon: ClipboardCheck,
      matchPrefix: '/manager/pointages',
      permission: 'time_entries.view',
    },
    {
      href: '/borne-pointage',
      label: t.kiosk.navLabel,
      icon: Tablet,
      matchPrefix: '/borne-pointage',
      permission: 'qr.display',
    },
    {
      href: '/borne-qr',
      label: t.qr.navLabel,
      icon: QrCode,
      matchPrefix: '/borne-qr',
      permission: 'qr.display',
    },
    {
      href: '/admin/restaurants',
      label: t.admin.navRestaurants,
      icon: Store,
      matchPrefix: '/admin/restaurants',
      permission: 'restaurant.view',
    },
    {
      href: '/admin/users',
      label: t.admin.navUsers,
      icon: Users,
      matchPrefix: '/admin/users',
      permission: 'users.view',
    },
    {
      href: '/admin/roles',
      label: t.admin.navRoles,
      icon: ShieldCheck,
      matchPrefix: '/admin/roles',
      permission: 'roles.view',
    },
    {
      href: '/manager/labor-cost',
      label: t.laborCost.navLabel,
      icon: TrendingUp,
      matchPrefix: '/manager/labor-cost',
      permission: 'reports.view',
    },
    {
      href: '/admin/audit-logs',
      label: t.auditLogs.navLabel,
      icon: History,
      matchPrefix: '/admin/audit-logs',
      permission: 'audit_logs.view',
    },
    {
      href: '/admin/settings',
      label: t.settings.navLabel,
      icon: Settings,
      matchPrefix: '/admin/settings',
      permission: 'settings.manage',
    },
  ].filter((item) => hasPermission(effectiveUser, item.permission));

  const adminProfileLink = hideStaffClockIn
    ? [
        {
          href: profileHref,
          label: t.admin.navProfile,
          icon: User,
          matchPrefix: isSuperAdmin ? '/admin/profil' : '/profil',
        },
      ]
    : [];

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
    } finally {
      router.replace('/login');
    }
  }

  function renderNavLink(
    item: { href: string; label: string; icon: typeof Home; matchPrefix: string },
    onClick?: () => void
  ) {
    const isActive =
      item.matchPrefix === '/manager'
        ? pathname === '/manager'
        : pathname.startsWith(item.matchPrefix);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onClick}
        className={cn(
          'inline-flex items-center gap-gutter-sm px-gutter-md py-3 rounded-full text-label-md whitespace-nowrap transition-colors duration-state-change ease-state-change',
          isActive
            ? 'bg-secondary text-on-secondary'
            : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
        )}
      >
        <Icon
          className={cn('w-5 h-5 shrink-0', isActive && 'text-primary')}
          aria-hidden="true"
        />
        <span>{item.label}</span>
      </Link>
    );
  }

  return (
    <div className="h-dvh md:h-auto md:min-h-dvh w-full bg-surface md:bg-surface-container flex flex-col md:flex-row overflow-hidden md:overflow-visible">
      {/* Unified Desktop Sidebar (>= md) */}
      <aside className="hidden md:flex md:w-[260px] md:sticky md:top-0 md:h-dvh shrink-0 bg-surface border-r border-outline-variant flex-col justify-between p-gutter-md">
        <div className="flex flex-col gap-gutter-lg overflow-y-auto">
          {/* Brand Card with Role Badge */}
          <div className="flex items-center justify-between gap-2 px-4 py-3.5 rounded-[20px] bg-secondary text-on-secondary">
            <Image
              src="/images/bw-logo.webp"
              alt="Black and White Burger"
              width={140}
              height={59}
              priority
              className="w-[112px] h-auto object-contain select-none"
            />
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-on-secondary/12 text-primary text-label-sm shrink-0">
              {isSuperAdmin ? 'Admin' : (effectiveUser?.role.label ?? 'Staff')}
            </span>
          </div>

          {coreLinks.length > 0 ? (
            <nav className="flex flex-col gap-1.5">
              {coreLinks.map((item) => renderNavLink(item))}
            </nav>
          ) : null}

          {managementLinks.length > 0 ? (
            <div
              className={cn(
                'flex flex-col gap-1.5',
                coreLinks.length > 0 && 'pt-gutter-sm border-t border-outline-variant'
              )}
            >
              {coreLinks.length > 0 ? (
                <span className="px-gutter-md pb-1 text-label-sm uppercase tracking-wider text-on-surface-variant">
                  Management
                </span>
              ) : null}
              {managementLinks.map((item) => renderNavLink(item))}
              {adminProfileLink.map((item) => renderNavLink(item))}
            </div>
          ) : null}
        </div>

        {/* Unified Bottom User Card + Sign Out */}
        <div className="flex flex-col gap-gutter-sm pt-gutter-lg border-t border-outline-variant">
          {effectiveUser ? (
            <Link
              href={profileHref}
              className="flex items-center gap-gutter-sm px-1 py-1 rounded-md hover:bg-surface-container transition-colors"
            >
              <Avatar name={effectiveUser.name} tone="primary" size="sm" />
              <div className="flex flex-col min-w-0">
                <Typography variant="label-md" as="span" className="truncate">
                  {effectiveUser.name}
                </Typography>
                <Typography variant="body-sm" as="span" className="truncate">
                  {isSuperAdmin ? effectiveUser.email : displayShop}
                </Typography>
              </div>
            </Link>
          ) : null}

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-2.5 rounded-md text-label-md text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{t.admin.logout}</span>
          </button>
        </div>
      </aside>

      {/* Unified Mobile Top Bar (< md) */}
      <div className="md:hidden shrink-0">
        <AppTopBar
          shopName={displayShop}
          userName={displayName}
          onAvatarClick={onAvatarClick ?? (() => router.push(profileHref))}
          onMenuClick={() => setDrawerOpen(true)}
        />
      </div>

      {/* Scrollable Main Content */}
      <main className="flex-1 overflow-y-auto overscroll-y-contain px-page-margin py-gutter-lg md:p-gutter-xl">
        <div className={cn('w-full mx-auto flex flex-col gap-gutter-lg', maxWidthClass)}>
          {children}
        </div>
      </main>

      {/* Mobile Bottom Nav (< md) for roles requiring clock-in */}
      {!hideStaffClockIn ? (
        <div className="md:hidden shrink-0">
          <BottomNav />
        </div>
      ) : null}

      {/* Unified Mobile Slide-in Hamburger Drawer (< md) */}
      {drawerOpen ? (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-secondary/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          <aside
            aria-label="Navigation menu"
            className="relative z-10 w-[280px] max-w-[82%] h-full bg-surface border-r border-outline-variant shadow-xl flex flex-col justify-between p-gutter-md pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]"
          >
            <div className="flex flex-col gap-gutter-lg overflow-y-auto">
              <div className="flex items-center justify-between gap-2 pb-gutter-sm border-b border-outline-variant">
                <div className="flex items-center gap-gutter-sm min-w-0">
                  <Avatar name={displayName || '?'} tone="primary" size="md" />
                  <div className="flex flex-col min-w-0">
                    <Typography variant="label-md" as="span" className="truncate">
                      {displayName}
                    </Typography>
                    <Typography variant="body-sm" as="span" className="truncate">
                      {effectiveUser?.role.label ?? ''}
                    </Typography>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {coreLinks.length > 0 ? (
                <nav className="flex flex-col gap-1">
                  {coreLinks.map((item) =>
                    renderNavLink(item, () => setDrawerOpen(false))
                  )}
                </nav>
              ) : null}

              {managementLinks.length > 0 ? (
                <div
                  className={cn(
                    'flex flex-col gap-1',
                    coreLinks.length > 0 && 'pt-gutter-sm border-t border-outline-variant'
                  )}
                >
                  {coreLinks.length > 0 ? (
                    <span className="px-gutter-md pb-1 text-label-sm uppercase tracking-wider text-on-surface-variant">
                      Management
                    </span>
                  ) : null}
                  {managementLinks.map((item) =>
                    renderNavLink(item, () => setDrawerOpen(false))
                  )}
                  {adminProfileLink.map((item) =>
                    renderNavLink(item, () => setDrawerOpen(false))
                  )}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="inline-flex items-center gap-gutter-sm px-gutter-md py-3 rounded-full text-label-md text-error hover:bg-error-container transition-colors cursor-pointer"
            >
              <LogOut className="w-5 h-5" aria-hidden="true" />
              <span>{t.admin.logout}</span>
            </button>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
