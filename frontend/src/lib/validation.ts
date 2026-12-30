import { ApiError } from './api';

export type FieldErrors = Record<string, string>;

/**
 * Extracts Laravel 422 validation errors (`err.data.errors`) into a flat
 * field -> first error message map so forms can display inline errors directly
 * beneath matching inputs.
 */
export function extractApiErrors(err: unknown): FieldErrors {
  if (!(err instanceof ApiError)) return {};
  const raw = err.data?.errors;
  if (!raw || typeof raw !== 'object') return {};

  const result: FieldErrors = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(value) && typeof value[0] === 'string' && value[0].trim()) {
      result[key] = value[0];
    } else if (typeof value === 'string' && value.trim()) {
      result[key] = value;
    }
  }
  return result;
}

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 255) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[0-9+\-\s()]{6,20}$/.test(trimmed);
}

export function isValidPin(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^\d{4}$/.test(trimmed);
}

export function isValidTimeHHMM(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

/**
 * Calculates shift duration in minutes between two HH:MM times.
 * Treats end <= start as an overnight shift (e.g. 22:00 -> 02:00 = 240 min).
 */
export function calcShiftDurationMinutes(startHHMM: string, endHHMM: string): number {
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

export function isValidDecimal(
  value: string,
  min: number,
  max: number,
  maxDecimals = 2
): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < min || num > max) return false;
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx !== -1 && trimmed.length - dotIdx - 1 > maxDecimals) return false;
  return true;
}

export function isValidInteger(value: string, min: number, max: number): boolean {
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return Number.isInteger(num) && num >= min && num <= max;
}
