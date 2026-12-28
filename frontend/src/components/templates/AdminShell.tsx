'use client';

import * as React from 'react';
import { AppShell } from './AppShell';
import type { AuthUser } from '@/lib/api';

interface AdminShellProps {
  user: AuthUser | null;
  children: React.ReactNode;
}

export function AdminShell({ user, children }: AdminShellProps) {
  return (
    <AppShell user={user} maxWidthClass="max-w-[1120px]">
      {children}
    </AppShell>
  );
}
