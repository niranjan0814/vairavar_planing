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
  PanelLeftClose,
  PanelLeftOpen,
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

const SIDEBAR_COLLAPSED_KEY = 'bw_sidebar_collapsed';

interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  matchPrefix: string;
  permission?: string;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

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
  const { locale, t } = useI18n();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (saved === '1') setCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const cachedUser = useCachedAuthUser();
  const effectiveUser = user ?? cachedUser;

  const isSuperAdmin = effectiveUser?.role.name === 'super_admin';
  const bypassClockIn = hasPermission(effectiveUser, 'clockin.bypass');
  const hideStaffClockIn = isSuperAdmin || bypassClockIn;
  const displayName = effectiveUser?.name ?? userName ?? '';
  const displayShop = shopName ?? effectiveUser?.shop?.name ?? t.auth.allShopsLabel;
  const profileHref = isSuperAdmin ? '/admin/profil' : '/profil';

  // Core staff clock-in links shown only for roles that require clock-in
  const coreLinks: NavItem[] = !hideStaffClockIn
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

  // Grouped management links controlled purely by DB Role × Permission Matrix
  const navGroups: NavGroup[] = [
    {
      id: 'operations',
      title: locale === 'fr' ? 'Opérations' : 'Operations',
      items: [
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
          permission: 'kiosk.access',
        },
        {
          href: '/borne-qr',
          label: t.qr.navLabel,
          icon: QrCode,
          matchPrefix: '/borne-qr',
          permission: 'qr.display',
        },
      ],
    },
    {
      id: 'organization',
      title: locale === 'fr' ? 'Organisation' : 'Organization',
      items: [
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
      ],
    },
    {
      id: 'finance',
      title: locale === 'fr' ? 'Finance & Audit' : 'Finance & Audit',
      items: [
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
      ],
    },
    {
      id: 'system',
      title: locale === 'fr' ? 'Système' : 'System',
      items: [
        {
          href: '/admin/settings',
          label: t.settings.navLabel,
          icon: Settings,
          matchPrefix: '/admin/settings',
          permission: 'settings.manage',
        },
      ],
    },
  ]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        item.permission ? hasPermission(effectiveUser, item.permission) : true
      ),
    }))
    .filter((group) => group.items.length > 0);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
    } finally {
      router.replace('/login');
    }
  }

  function renderNavLink(
    item: NavItem,
    opts?: { onClick?: () => void; iconOnly?: boolean }
  ) {
    const isActive =
      item.matchPrefix === '/manager'
        ? pathname === '/manager'
        : pathname.startsWith(item.matchPrefix);
    const Icon = item.icon;
    const iconOnly = opts?.iconOnly ?? false;

    return (
      <Link
        key={item.href}
        href={item.href}
        title={iconOnly ? item.label : undefined}
        onClick={opts?.onClick}
        className={cn(
          'relative inline-flex items-center rounded-[12px] text-[13.5px] leading-5 whitespace-nowrap transition-all duration-state-change ease-state-change',
          iconOnly ? 'justify-center w-10 h-10 mx-auto' : 'gap-2.5 px-3.5 py-2.5',
          isActive
            ? 'bg-secondary/95 text-on-secondary font-semibold shadow-sm backdrop-blur-md'
            : 'text-on-surface-variant font-medium hover:bg-surface-container/75 hover:text-on-surface'
        )}
      >
        {isActive && !iconOnly ? (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-primary"
          />
        ) : null}
        <Icon
          className={cn('w-[18px] h-[18px] shrink-0', isActive && 'text-primary')}
          aria-hidden="true"
        />
        {!iconOnly ? <span className="truncate">{item.label}</span> : null}
      </Link>
    );
  }

  function renderGroups(opts?: { onClick?: () => void; iconOnly?: boolean }) {
    const iconOnly = opts?.iconOnly ?? false;
    return (
      <div className="flex flex-col gap-5">
        {coreLinks.length > 0 ? (
          <nav className="flex flex-col gap-1">
            {coreLinks.map((item) => renderNavLink(item, opts))}
          </nav>
        ) : null}

        {navGroups.map((group, idx) => (
          <div
            key={group.id}
            className={cn(
              'flex flex-col gap-1',
              iconOnly && (idx > 0 || coreLinks.length > 0) && 'pt-2.5 border-t border-outline-variant/60'
            )}
          >
            {!iconOnly ? (
              <span className="px-3.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-on-surface-variant/75 select-none">
                {group.title}
              </span>
            ) : null}
            <nav className="flex flex-col gap-1">
              {group.items.map((item) => renderNavLink(item, opts))}
            </nav>
          </div>
        ))}
      </div>
    );
  }

  const collapseLabel = collapsed
    ? locale === 'fr'
      ? 'Déplier le menu'
      : 'Expand sidebar'
    : locale === 'fr'
      ? 'Réduire le menu'
      : 'Collapse sidebar';

  return (
    <div className="h-dvh lg:h-auto lg:min-h-dvh w-full bg-surface lg:bg-surface-container flex flex-col lg:flex-row overflow-hidden lg:overflow-visible">
      {/* Unified Desktop Sidebar (>= lg) */}
      <aside
        className={cn(
          'hidden lg:flex lg:sticky lg:top-0 lg:h-dvh shrink-0 bg-surface/75 backdrop-blur-xl border-r border-outline-variant/60 shadow-[1px_0_24px_rgba(17,17,17,0.03)] flex-col justify-between transition-[width] duration-200 ease-out',
          collapsed ? 'lg:w-[76px] p-2.5' : 'lg:w-[252px] p-3.5'
        )}
      >
        <div className="flex flex-col gap-3 min-h-0 flex-1">
          {/* Compact Brand Header + Collapse Toggle */}
          <div
            className={cn(
              'flex items-center pb-3 border-b border-outline-variant/70 shrink-0',
              collapsed ? 'flex-col gap-2' : 'justify-between gap-2'
            )}
          >
            <Link
              href={isSuperAdmin ? '/manager' : hideStaffClockIn ? '/manager' : '/accueil'}
              className={cn(
                'flex items-center rounded-[12px] bg-secondary/95 backdrop-blur-md text-on-secondary shadow-sm transition-all',
                collapsed
                  ? 'w-11 h-11 justify-center'
                  : 'flex-1 justify-between gap-2 px-3 py-2.5 min-w-0'
              )}
              title="Black & White Burger"
            >
              {collapsed ? (
                <span className="text-[11px] font-bold tracking-tight text-primary select-none">
                  BW
                </span>
              ) : (
                <>
                  <Image
                    src="/images/bw-logo.webp"
                    alt="Black and White Burger"
                    width={120}
                    height={50}
                    priority
                    className="w-[88px] h-auto object-contain select-none shrink-0"
                  />
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-on-secondary/12 text-primary text-[11px] font-medium shrink-0">
                    {isSuperAdmin ? 'Admin' : (effectiveUser?.role.label ?? 'Staff')}
                  </span>
                </>
              )}
            </Link>

            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapseLabel}
              title={collapseLabel}
              className={cn(
                'inline-flex items-center justify-center rounded-md border border-outline-variant/60 bg-surface/60 backdrop-blur-sm text-on-surface-variant hover:bg-surface-container/80 hover:text-on-surface transition-colors cursor-pointer shrink-0',
                collapsed ? 'w-9 h-8' : 'w-8 h-8'
              )}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Scrollable Grouped Navigation */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
            {renderGroups({ iconOnly: collapsed })}
          </div>
        </div>

        {/* Compact Footer User Card + Inline Logout Icon */}
        <div className="pt-3 mt-2 border-t border-outline-variant/70 shrink-0">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              {effectiveUser ? (
                <Link
                  href={profileHref}
                  title={`${effectiveUser.name} — ${t.admin.navProfile}`}
                  className="rounded-full hover:ring-2 hover:ring-primary/50 transition-all"
                >
                  <Avatar
                    name={effectiveUser.name}
                    src={effectiveUser.avatar_url}
                    tone="primary"
                    size="sm"
                  />
                </Link>
              ) : null}
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                title={t.admin.logout}
                aria-label={t.admin.logout}
                className="inline-flex items-center justify-center w-9 h-9 rounded-md text-on-surface-variant hover:bg-error-container hover:text-error transition-colors cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 p-2.5 rounded-[12px] bg-surface-container/50 backdrop-blur-md border border-outline-variant/60">
              {effectiveUser ? (
                <Link
                  href={profileHref}
                  title={t.admin.navProfile}
                  className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg hover:opacity-90 transition-opacity"
                >
                  <Avatar
                    name={effectiveUser.name}
                    src={effectiveUser.avatar_url}
                    tone="primary"
                    size="sm"
                  />
                  <div className="flex flex-col min-w-0">
                    <Typography variant="label-md" as="span" className="truncate text-[13px] leading-4">
                      {effectiveUser.name}
                    </Typography>
                    <Typography variant="body-sm" as="span" className="truncate text-[11.5px] leading-4">
                      {isSuperAdmin ? effectiveUser.email : displayShop}
                    </Typography>
                  </div>
                </Link>
              ) : (
                <div className="flex-1" />
              )}

              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                title={t.admin.logout}
                aria-label={t.admin.logout}
                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-on-surface-variant hover:bg-error-container hover:text-error transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Unified Mobile & Tablet Portrait Top Bar (< lg) */}
      <div className="lg:hidden shrink-0">
        <AppTopBar
          shopName={displayShop}
          userName={displayName}
          avatarUrl={effectiveUser?.avatar_url}
          onAvatarClick={onAvatarClick ?? (() => router.push(profileHref))}
          onMenuClick={() => setDrawerOpen(true)}
        />
      </div>

      {/* Scrollable Main Content */}
      <main className="flex-1 overflow-y-auto overscroll-y-contain px-page-margin py-gutter-lg lg:p-gutter-xl min-w-0">
        <div className={cn('w-full mx-auto flex flex-col gap-gutter-lg', maxWidthClass)}>
          {children}
        </div>
      </main>

      {/* Mobile Bottom Nav (< lg) for roles requiring clock-in */}
      {!hideStaffClockIn ? (
        <div className="lg:hidden shrink-0">
          <BottomNav />
        </div>
      ) : null}

      {/* Unified Mobile & Tablet Portrait Slide-in Hamburger Drawer (< lg) */}
      {drawerOpen ? (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-secondary/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          <aside
            aria-label="Navigation menu"
            className="relative z-10 w-[280px] max-w-[82%] h-full bg-surface/88 backdrop-blur-2xl border-r border-outline-variant/60 shadow-xl flex flex-col justify-between p-gutter-md pt-[max(16px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]"
          >
            <div className="flex flex-col gap-4 overflow-y-auto flex-1 min-h-0">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
                <Link
                  href={profileHref}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-gutter-sm min-w-0 flex-1"
                >
                  <Avatar
                    name={displayName || '?'}
                    src={effectiveUser?.avatar_url}
                    tone="primary"
                    size="md"
                  />
                  <div className="flex flex-col min-w-0">
                    <Typography variant="label-md" as="span" className="truncate">
                      {displayName}
                    </Typography>
                    <Typography variant="body-sm" as="span" className="truncate">
                      {effectiveUser?.role.label ?? ''}
                    </Typography>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {renderGroups({ onClick: () => setDrawerOpen(false) })}
            </div>

            <div className="pt-3 mt-2 border-t border-outline-variant">
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-label-md text-error bg-error-container/60 hover:bg-error-container transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>{t.admin.logout}</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
