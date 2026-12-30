'use client';

import { Menu } from 'lucide-react';
import { Avatar, LogoMark } from '@/components/atoms';

interface AppTopBarProps {
  shopName: string;
  userName: string;
  avatarUrl?: string | null;
  onAvatarClick?: () => void;
  onMenuClick?: () => void;
}

export function AppTopBar({
  shopName,
  userName,
  avatarUrl,
  onAvatarClick,
  onMenuClick,
}: AppTopBarProps) {
  return (
    <header className="flex items-center justify-between gap-gutter-sm px-page-margin pt-[max(14px,env(safe-area-inset-top))] pb-3.5 bg-secondary text-on-secondary rounded-b-[20px]">
      <div className="flex items-center gap-2.5 min-w-0">
        {onMenuClick ? (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Menu"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-on-secondary/10 border border-on-secondary/15 text-on-secondary hover:bg-on-secondary/20 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        ) : null}

        <LogoMark className="w-[96px] shrink-0" />
        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-on-secondary/12 text-on-secondary text-label-sm max-w-[140px] sm:max-w-none truncate">
          {shopName}
        </span>
      </div>

      {onAvatarClick ? (
        <button
          type="button"
          onClick={onAvatarClick}
          className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
        >
          <Avatar name={userName} src={avatarUrl} tone="primary" />
        </button>
      ) : (
        <Avatar name={userName} src={avatarUrl} tone="primary" />
      )}
    </header>
  );
}
