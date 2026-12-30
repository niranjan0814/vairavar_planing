'use client';

import * as React from 'react';
import { Check, Lock, Save, Search } from 'lucide-react';
import { AlertBanner, Input, Typography } from '@/components/atoms';
import { useI18n } from '@/i18n';
import {
  ApiError,
  rolesApi,
  type PermissionRecord,
  type RoleRecord,
} from '@/lib/api';
import { cn } from '@/lib/utils';

interface RolePermissionMatrixTabProps {
  roles: RoleRecord[];
  groupedPermissions: Record<string, PermissionRecord[]>;
  onRefresh: () => Promise<void>;
}

const LOCKED_SUPER_ADMIN_PERMS = new Set(['roles.view', 'roles.edit']);

export function RolePermissionMatrixTab({
  roles,
  groupedPermissions,
  onRefresh,
}: RolePermissionMatrixTabProps) {
  const { t } = useI18n();
  const [overrides, setOverrides] = React.useState<Record<number, number[]>>({});
  const [search, setSearch] = React.useState('');
  const [savingRoleId, setSavingRoleId] = React.useState<number | null>(null);
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);

  function getRolePermIds(role: RoleRecord): number[] {
    return overrides[role.id] ?? role.permissions.map((p) => p.id);
  }

  function isDirty(role: RoleRecord): boolean {
    if (!(role.id in overrides)) return false;
    const current = [...overrides[role.id]].sort((a, b) => a - b);
    const original = role.permissions.map((p) => p.id).sort((a, b) => a - b);
    if (current.length !== original.length) return true;
    return current.some((id, idx) => id !== original[idx]);
  }

  function togglePermission(role: RoleRecord, perm: PermissionRecord) {
    if (role.name === 'super_admin' && LOCKED_SUPER_ADMIN_PERMS.has(perm.name)) {
      return;
    }

    setFeedback(null);
    setOverrides((prev) => {
      const base = prev[role.id] ?? role.permissions.map((p) => p.id);
      const current = new Set(base);
      if (current.has(perm.id)) {
        current.delete(perm.id);
      } else {
        current.add(perm.id);
      }
      return { ...prev, [role.id]: Array.from(current) };
    });
  }

  async function saveRole(role: RoleRecord) {
    setSavingRoleId(role.id);
    setFeedback(null);
    try {
      await rolesApi.syncPermissions(role.id, getRolePermIds(role));
      await onRefresh();
      setOverrides((prev) => {
        const next = { ...prev };
        delete next[role.id];
        return next;
      });
      setFeedback({
        variant: 'success',
        message: `${t.roles.matrixSaved} (${role.label})`,
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        message:
          err instanceof ApiError && err.status < 500
            ? err.message
            : t.auth.serverError,
      });
    } finally {
      setSavingRoleId(null);
    }
  }

  const needle = search.trim().toLowerCase();
  const groups = React.useMemo(() => {
    return Object.entries(groupedPermissions)
      .map(([group, perms]) => {
        if (!needle) return [group, perms] as const;
        if (group.toLowerCase().includes(needle)) return [group, perms] as const;
        const filtered = perms.filter(
          (p) =>
            p.name.toLowerCase().includes(needle) ||
            p.label.toLowerCase().includes(needle)
        );
        return [group, filtered] as const;
      })
      .filter(([, perms]) => perms.length > 0);
  }, [groupedPermissions, needle]);

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
        <Typography variant="body-md">{t.roles.matrixHint}</Typography>

        <div className="relative w-full sm:w-[320px]">
          <Search
            className="w-4 h-4 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="search-permissions"
            type="search"
            pill={false}
            hasLeadingIcon
            placeholder={t.roles.searchPermissionsPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="bg-surface min-h-[44px]"
          />
        </div>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      <div className="rounded-[14px] bg-surface border border-outline-variant overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-container/60">
              <th className="px-gutter-lg py-gutter-md text-label-md text-on-surface sticky left-0 bg-surface-container/60 z-10 min-w-[260px]">
                {t.roles.colPermission}
              </th>
              {roles.map((role) => {
                const dirty = isDirty(role);
                return (
                  <th
                    key={role.id}
                    className="px-gutter-md py-gutter-md text-center align-top min-w-[140px]"
                  >
                    <div className="flex flex-col items-center gap-1.5">
                      <Typography variant="label-md" as="span">
                        {role.label}
                      </Typography>
                      {dirty ? (
                        <button
                          type="button"
                          disabled={savingRoleId === role.id}
                          onClick={() => saveRole(role)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-on-primary text-label-sm hover:bg-primary-hover transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Save className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {savingRoleId === role.id
                              ? t.roles.savingButton
                              : t.roles.saveMatrixButton}
                          </span>
                        </button>
                      ) : (
                        <span className="text-body-sm text-on-surface-variant tabular-nums">
                          {getRolePermIds(role).length}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td
                  colSpan={roles.length + 1}
                  className="px-gutter-lg py-gutter-xl text-center"
                >
                  <Typography variant="body-md">
                    {t.roles.noPermissionsMatch}
                  </Typography>
                </td>
              </tr>
            ) : null}
            {groups.map(([group, perms]) => (
              <React.Fragment key={group}>
                <tr className="bg-surface-container/40 border-b border-outline-variant">
                  <td
                    colSpan={roles.length + 1}
                    className="px-gutter-lg py-2 text-label-sm uppercase tracking-wider text-on-surface-variant"
                  >
                    {group}
                  </td>
                </tr>

                {perms.map((perm) => (
                  <tr
                    key={perm.id}
                    className="border-b last:border-b-0 border-outline-variant hover:bg-surface-container/30 transition-colors"
                  >
                    <td className="px-gutter-lg py-3 sticky left-0 bg-surface z-10">
                      <div className="flex flex-col">
                        <span className="text-body-md text-on-surface font-medium">
                          {perm.label}
                        </span>
                        <code className="text-body-sm text-on-surface-variant">
                          {perm.name}
                        </code>
                      </div>
                    </td>

                    {roles.map((role) => {
                      const checked = getRolePermIds(role).includes(perm.id);
                      const locked =
                        role.name === 'super_admin' &&
                        LOCKED_SUPER_ADMIN_PERMS.has(perm.name);

                      return (
                        <td key={role.id} className="px-gutter-md py-3 text-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            aria-label={`${role.label}: ${perm.name}`}
                            title={locked ? t.roles.lockedTooltip : undefined}
                            disabled={locked}
                            onClick={() => togglePermission(role, perm)}
                            className={cn(
                              'inline-flex items-center justify-center w-7 h-7 rounded-sm border transition-colors duration-state-change',
                              locked
                                ? 'bg-secondary/60 border-secondary/60 text-on-secondary cursor-not-allowed'
                                : checked
                                  ? 'bg-secondary border-secondary text-on-secondary cursor-pointer hover:opacity-90'
                                  : 'bg-surface border-outline-variant text-transparent cursor-pointer hover:border-secondary'
                            )}
                          >
                            {locked ? (
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
