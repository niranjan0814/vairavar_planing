import type { AuthUser } from './api';

export function hasPermission(
  user: AuthUser | null | undefined,
  permission: string
): boolean {
  if (!user) return false;
  if (user.role.name === 'super_admin') return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

export function getLandingRoute(user: AuthUser | null | undefined): string {
  if (!user) return '/login';
  if (hasPermission(user, 'clockin.bypass') && hasPermission(user, 'time_entries.view')) {
    return '/manager';
  }
  if (user.role.name === 'super_admin') return '/admin/restaurants';
  return '/accueil';
}
