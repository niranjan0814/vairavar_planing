'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, Clock, Home, User } from 'lucide-react';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useI18n();

  const items = [
    { href: '/accueil', label: t.staff.navHome, icon: Home },
    { href: '/planning', label: t.staff.navPlanning, icon: CalendarDays },
    { href: '/heures', label: t.staff.navHours, icon: Clock },
    { href: '/profil', label: t.staff.navProfile, icon: User },
  ];

  return (
    <nav
      aria-label="Navigation principale"
      className="grid grid-cols-4 gap-1 px-2.5 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] bg-surface border-t border-outline-variant"
    >
      {items.map(({ href, label, icon: Icon }) => {
        const isActive = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center justify-center gap-1 py-2 rounded-full transition-colors duration-state-change ease-state-change',
              isActive
                ? 'bg-secondary text-on-secondary font-semibold'
                : 'text-on-surface-variant hover:bg-surface-container'
            )}
          >
            <Icon
              className={cn('w-5 h-5', isActive && 'text-primary')}
              aria-hidden="true"
            />
            <span className="text-label-sm leading-none">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
