'use client';

import * as React from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { AlertBanner, Badge, Button, Card, Typography, useToast } from '@/components/atoms';
import { ConfirmModal, FormField } from '@/components/molecules';
import { useI18n } from '@/i18n';
import { ApiError, rolesApi, type RoleRecord } from '@/lib/api';
import { extractApiErrors, type FieldErrors } from '@/lib/validation';

interface RoleManagementTabProps {
  roles: RoleRecord[];
  onRefresh: () => Promise<void>;
}

export function RoleManagementTab({ roles, onRefresh }: RoleManagementTabProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [editingRole, setEditingRole] = React.useState<RoleRecord | null>(null);
  const [showForm, setShowForm] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [saving, setSaving] = React.useState(false);

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }
  const [pendingDelete, setPendingDelete] = React.useState<RoleRecord | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    variant: 'error' | 'success';
    message: string;
  } | null>(null);

  function openCreate() {
    setEditingRole(null);
    setLabel('');
    setName('');
    setDescription('');
    setFieldErrors({});
    setFeedback(null);
    setShowForm(true);
  }

  function openEdit(role: RoleRecord) {
    setEditingRole(role);
    setLabel(role.label);
    setName(role.name);
    setDescription(role.description ?? '');
    setFieldErrors({});
    setFeedback(null);
    setShowForm(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const errs: FieldErrors = {};
    if (!label.trim()) {
      errs.label = t.validation.required;
    } else if (label.trim().length < 2) {
      errs.label = t.validation.minLength.replace('{min}', '2');
    } else if (label.trim().length > 100) {
      errs.label = t.validation.maxLength.replace('{max}', '100');
    }

    if (!editingRole?.is_system) {
      const slugVal = name.trim().toLowerCase();
      if (!slugVal) {
        errs.name = t.validation.required;
      } else if (!/^[a-z0-9_]{2,64}$/.test(slugVal)) {
        errs.name = t.validation.slugFormat;
      }
    }

    if (description.trim().length > 255) {
      errs.description = t.validation.maxLength.replace('{max}', '255');
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    setSaving(true);
    try {
      if (editingRole) {
        await rolesApi.update(editingRole.id, {
          label: label.trim(),
          description: description.trim() || undefined,
          ...(editingRole.is_system ? {} : { name: name.trim().toLowerCase() }),
        });
      } else {
        await rolesApi.create({
          name: name.trim().toLowerCase(),
          label: label.trim(),
          description: description.trim() || undefined,
        });
      }

      setShowForm(false);
      setEditingRole(null);
      await onRefresh();
      setFeedback({ variant: 'success', message: t.roles.roleSaved });
      toast.success(t.roles.roleSaved);
    } catch (err) {
      const apiErrs = extractApiErrors(err);
      if (Object.keys(apiErrs).length > 0) {
        setFieldErrors(apiErrs);
      }
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      setFeedback({ variant: 'error', message: msg });
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await rolesApi.remove(pendingDelete.id);
      setPendingDelete(null);
      await onRefresh();
      setFeedback({ variant: 'success', message: t.roles.roleDeleted });
      toast.success(t.roles.roleDeleted);
    } catch (err) {
      setPendingDelete(null);
      const msg =
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError;
      setFeedback({ variant: 'error', message: msg });
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex items-center justify-end">
        <Button type="button" variant="primary" pill={false} onClick={openCreate}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t.roles.createRoleButton}</span>
        </Button>
      </div>

      {feedback ? (
        <AlertBanner variant={feedback.variant} message={feedback.message} />
      ) : null}

      {showForm ? (
        <Card className="p-gutter-lg rounded-[14px] gap-gutter-md">
          <Typography variant="headline-sm" as="h2">
            {editingRole ? t.roles.editRoleTitle : t.roles.createRoleTitle}
          </Typography>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <FormField
                id="role-label"
                label={t.roles.roleLabelField}
                placeholder={t.roles.roleLabelPlaceholder}
                required
                pill={false}
                value={label}
                error={fieldErrors.label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  clearFieldError('label');
                }}
              />
              <FormField
                id="role-name"
                label={t.roles.roleSlugField}
                placeholder={t.roles.roleSlugPlaceholder}
                required
                pill={false}
                disabled={Boolean(editingRole?.is_system)}
                value={name}
                error={fieldErrors.name}
                onChange={(e) => {
                  setName(e.target.value);
                  clearFieldError('name');
                }}
              />
            </div>

            <FormField
              id="role-description"
              label={t.roles.roleDescField}
              placeholder={t.roles.roleDescPlaceholder}
              pill={false}
              value={description}
              error={fieldErrors.description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearFieldError('description');
              }}
            />

            <div className="flex items-center justify-end gap-gutter-sm">
              <Button
                type="button"
                variant="tertiary"
                pill={false}
                onClick={() => setShowForm(false)}
              >
                {t.roles.cancelButton}
              </Button>
              <Button type="submit" variant="primary" pill={false} disabled={saving}>
                {saving ? t.roles.savingButton : t.roles.saveRoleButton}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {roles.map((role) => {
          const canDelete = !role.is_system;
          return (
            <Card key={role.id} className="p-gutter-lg rounded-[14px] gap-gutter-md">
              <div className="flex items-start justify-between gap-gutter-sm">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-gutter-sm flex-wrap">
                    <Typography variant="title-lg" as="h3">
                      {role.label}
                    </Typography>
                    <Badge variant={role.is_system ? 'neutral' : 'warning'}>
                      {role.is_system ? t.roles.systemBadge : t.roles.customBadge}
                    </Badge>
                  </div>
                  <code className="text-body-sm text-on-surface-variant">
                    {role.name}
                  </code>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={t.roles.editRoleTitle}
                    onClick={() => openEdit(role)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-on-surface hover:bg-surface-container cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!canDelete}
                    aria-label={t.roles.deleteButton}
                    onClick={() => setPendingDelete(role)}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-outline-variant bg-surface text-error hover:bg-error-container cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {role.description ? (
                <Typography variant="body-sm">{role.description}</Typography>
              ) : null}

              <div className="flex items-center gap-gutter-md text-body-sm text-on-surface-variant pt-gutter-xs border-t border-outline-variant tabular-nums">
                <span>
                  {role.users_count} {t.roles.usersCountSuffix}
                </span>
                <span>•</span>
                <span>
                  {role.permissions.length} {t.roles.permissionsCountSuffix}
                </span>
              </div>
            </Card>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title={t.roles.deleteButton}
        description={`${pendingDelete?.label ?? ''} (${pendingDelete?.name ?? ''})?`}
        confirmLabel={deleting ? t.users.deletingButton : t.roles.deleteButton}
        cancelLabel={t.roles.cancelButton}
        loading={deleting}
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
