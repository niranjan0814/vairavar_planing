'use client';

import * as React from 'react';
import { AppShell } from './AppShell';
import type { AuthUser } from '@/lib/api';

interface StaffShellProps {
  shopName: string;
  userName: string;
  user?: AuthUser | null;
  onAvatarClick?: () => void;
  children: React.ReactNode;
}

export function StaffShell({
  shopName,
  userName,
  user,
  onAvatarClick,
  children,
}: StaffShellProps) {
  return (
    <AppShell
      user={user ?? null}
      shopName={shopName}
      userName={userName}
      maxWidthClass="max-w-[960px]"
      onAvatarClick={onAvatarClick}
    >
      {children}
    </AppShell>
  );
}
