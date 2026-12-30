'use client';

import * as React from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { Avatar, useToast } from '@/components/atoms';
import { useI18n } from '@/i18n';
import { ApiError, authApi, type AuthUser } from '@/lib/api';

interface ProfileAvatarPickerProps {
  user: AuthUser;
  onUpdated: (user: AuthUser) => void;
}

const MAX_DIMENSION = 256;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode_failed'));
      img.onload = () => {
        const size = Math.min(img.width, img.height);
        const sx = (img.width - size) / 2;
        const sy = (img.height - size) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = MAX_DIMENSION;
        canvas.height = MAX_DIMENSION;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('canvas_unavailable'));
          return;
        }
        ctx.drawImage(img, sx, sy, size, size, 0, 0, MAX_DIMENSION, MAX_DIMENSION);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileAvatarPicker({ user, onUpdated }: ProfileAvatarPickerProps) {
  const { locale, t } = useI18n();
  const toast = useToast();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = React.useState(false);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error(
        locale === 'fr'
          ? 'Format invalide. Utilisez JPG, PNG ou WebP.'
          : 'Invalid format. Please use JPG, PNG, or WebP.'
      );
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await authApi.updateAvatar(dataUrl);
      onUpdated(res.user);
      toast.success(res.message);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove() {
    if (!user.avatar_url || uploading) return;
    setUploading(true);
    try {
      const res = await authApi.updateAvatar(null);
      onUpdated(res.user);
      toast.success(res.message);
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status < 500
          ? err.message
          : t.auth.serverError
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="relative shrink-0 group">
      <Avatar name={user.name} src={user.avatar_url} size="lg" tone="primary" />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />

      <button
        type="button"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
        aria-label={
          locale === 'fr' ? 'Changer la photo de profil' : 'Change profile photo'
        }
        title={
          locale === 'fr' ? 'Changer la photo de profil' : 'Change profile photo'
        }
        className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-surface text-on-surface border border-outline-variant shadow-sm inline-flex items-center justify-center hover:bg-primary hover:text-on-primary transition-colors cursor-pointer disabled:opacity-60"
      >
        {uploading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
        )}
      </button>

      {user.avatar_url ? (
        <button
          type="button"
          disabled={uploading}
          onClick={handleRemove}
          aria-label={
            locale === 'fr' ? 'Supprimer la photo' : 'Remove photo'
          }
          title={
            locale === 'fr' ? 'Supprimer la photo' : 'Remove photo'
          }
          className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-error text-on-error shadow-sm inline-flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer disabled:opacity-40"
        >
          <Trash2 className="w-3 h-3" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
