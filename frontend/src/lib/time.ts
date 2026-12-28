export function formatMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}`;
}

export function formatTimeInTz(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

export function getLocalDateKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(new Date(iso));
}

export function getTodayKey(timeZone: string): string {
  return getLocalDateKey(new Date().toISOString(), timeZone);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function getWeekDays(weekStartKey: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(weekStartKey, i));
}

export function formatDayHeading(dateKey: string, locale: 'fr' | 'en'): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const raw = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatWeekRange(
  weekStartKey: string,
  weekEndKey: string,
  locale: 'fr' | 'en'
): string {
  const [sy, sm, sd] = weekStartKey.split('-').map(Number);
  const [ey, em, ed] = weekEndKey.split('-').map(Number);
  const startDt = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));
  const endDt = new Date(Date.UTC(ey, em - 1, ed, 12, 0, 0));
  const loc = locale === 'fr' ? 'fr-FR' : 'en-GB';

  if (sm === em && sy === ey) {
    const month = new Intl.DateTimeFormat(loc, {
      month: 'long',
      timeZone: 'UTC',
    }).format(endDt);
    return `${sd} – ${ed} ${month}`;
  }

  const startLabel = new Intl.DateTimeFormat(loc, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(startDt);
  const endLabel = new Intl.DateTimeFormat(loc, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(endDt);
  return `${startLabel} – ${endLabel}`;
}

export function shiftIsoWeek(weekStr: string, deltaWeeks: number): string {
  const match = weekStr.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return weekStr;

  const year = Number(match[1]);
  const week = Number(match[2]);

  // Jan 4 is always in ISO week 1
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - jan4Day + 1 + (week - 1 + deltaWeeks) * 7);

  // Convert back to ISO year & week
  const target = new Date(monday);
  target.setUTCDate(monday.getUTCDate() + 3); // Thursday defines ISO year
  const isoYear = target.getUTCFullYear();
  const firstJan4 = new Date(Date.UTC(isoYear, 0, 4));
  const firstDay = firstJan4.getUTCDay() || 7;
  const firstMonday = new Date(firstJan4);
  firstMonday.setUTCDate(firstJan4.getUTCDate() - firstDay + 1);

  const isoWeek = Math.round(
    (monday.getTime() - firstMonday.getTime()) / (7 * 24 * 60 * 60 * 1000) + 1
  );

  return `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;
}
