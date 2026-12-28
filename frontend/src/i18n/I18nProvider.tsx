'use client';

import * as React from 'react';
import { type Locale, type TranslationDict, translations } from './translations';

const STORAGE_KEY = 'bw_locale';
const LOCALE_EVENT = 'bw-locale-change';

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TranslationDict;
}

const I18nContext = React.createContext<I18nContextValue | null>(null);

function subscribe(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) callback();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(LOCALE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(LOCALE_EVENT, callback);
  };
}

function getClientSnapshot(defaultLocale: Locale): Locale {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === 'en' || saved === 'fr' ? saved : defaultLocale;
}

export function I18nProvider({
  children,
  defaultLocale = 'fr',
}: {
  children: React.ReactNode;
  defaultLocale?: Locale;
}) {
  const locale = React.useSyncExternalStore(
    subscribe,
    () => getClientSnapshot(defaultLocale),
    () => defaultLocale
  );

  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = React.useCallback((next: Locale) => {
    window.localStorage.setItem(STORAGE_KEY, next);
    window.dispatchEvent(new Event(LOCALE_EVENT));
  }, []);

  const value = React.useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: translations[locale],
    }),
    [locale, setLocale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = React.useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return context;
}
