import { OryvenApiError } from "@oryven/api-client";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { en, type TranslationDictionary } from "./en.ts";

export type SupportedLocale = "en" | "it";

export const SUPPORTED_LOCALES: ReadonlyArray<{ code: SupportedLocale; label: string }> = [
  { code: "en", label: "English" },
  { code: "it", label: "Italiano" },
];

const SUPPORTED_LOCALE_SET = new Set<string>(SUPPORTED_LOCALES.map((l) => l.code));
const LOCALE_LOADERS: Record<SupportedLocale, () => Promise<TranslationDictionary>> = {
  en: async () => en,
  it: async () => (await import("./it.ts")).it,
};
const loadedDictionaries: Partial<Record<SupportedLocale, TranslationDictionary>> = {
  en,
};

async function loadLocaleDictionary(locale: SupportedLocale): Promise<TranslationDictionary> {
  const cached = loadedDictionaries[locale];
  if (cached) return cached;
  const loader = LOCALE_LOADERS[locale] ?? LOCALE_LOADERS.en;
  const dict = await loader();
  loadedDictionaries[locale] = dict;
  return dict;
}

const STORAGE_KEY = "oryven.locale";

type NestedKeyOf<T> = T extends object
  ? {
      [K in keyof T & string]: T[K] extends string ? K : `${K}.${NestedKeyOf<T[K]>}`;
    }[keyof T & string]
  : never;

export type TranslationKey = NestedKeyOf<typeof en>;

export type TranslationParams = Record<string, string | number>;

interface I18nContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatDuration: (totalMinutes: number) => string;
  formatPlural: (
    count: number,
    forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string },
  ) => string;
  translateApiError: (code?: string | null, fallback?: string) => string;
  formatApiError: (err: unknown, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function resolveKey(dict: TranslationDictionary, key: string): string | null {
  const parts = key.split(".");
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return null;
    }
  }
  return typeof current === "string" && current.trim().length > 0 ? current : null;
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{{${token}}}`,
  );
}

export function detectBrowserLocale(languages?: readonly string[]): SupportedLocale {
  const candidates =
    languages ??
    (typeof navigator !== "undefined"
      ? navigator.languages?.length
        ? navigator.languages
        : [navigator.language]
      : []);

  for (const candidate of candidates) {
    if (!candidate) continue;
    const base = candidate.toLowerCase().split("-")[0];
    if (base && SUPPORTED_LOCALE_SET.has(base)) {
      return base as SupportedLocale;
    }
  }
  return "en";
}

function readInitialLocale(): SupportedLocale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && SUPPORTED_LOCALE_SET.has(stored)) {
      return stored as SupportedLocale;
    }
  } catch {
    // ignore storage errors
  }
  return detectBrowserLocale();
}

export function formatLocalizedDuration(totalMinutes: number, locale: SupportedLocale): string {
  const safeMinutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const mins = safeMinutes % 60;
  const nf = new Intl.NumberFormat(locale);
  if (hours === 0) {
    return `${nf.format(mins)}m`;
  }
  if (mins === 0) {
    return `${nf.format(hours)}h`;
  }
  return `${nf.format(hours)}h ${nf.format(mins)}m`;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedLocale>(readInitialLocale);
  const [activeDict, setActiveDict] = useState<TranslationDictionary>(
    () => loadedDictionaries[readInitialLocale()] ?? en,
  );

  useEffect(() => {
    try {
      document.documentElement.lang = locale;
    } catch {
      // ignore DOM errors
    }
    const cached = loadedDictionaries[locale];
    if (cached) {
      setActiveDict(cached);
      return;
    }
    let cancelled = false;
    void loadLocaleDictionary(locale).then((dict) => {
      if (!cancelled) {
        setActiveDict(dict);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const setLocale = useCallback((next: SupportedLocale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => {
      const raw = resolveKey(activeDict, key) ?? resolveKey(en, key) ?? key;
      return interpolate(raw, params);
    },
    [activeDict],
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(locale, options).format(value),
    [locale],
  );

  const formatDate = useCallback(
    (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => {
      const date = value instanceof Date ? value : new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      return new Intl.DateTimeFormat(locale, options).format(date);
    },
    [locale],
  );

  const formatDuration = useCallback(
    (totalMinutes: number) => formatLocalizedDuration(totalMinutes, locale),
    [locale],
  );

  const formatPlural = useCallback(
    (count: number, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }) => {
      const rule = new Intl.PluralRules(locale).select(count);
      const template = forms[rule] ?? forms.other;
      return template.replace(/\{\{count\}\}/g, new Intl.NumberFormat(locale).format(count));
    },
    [locale],
  );

  const translateApiError = useCallback(
    (code?: string | null, fallback?: string) => {
      if (code) {
        const localized =
          resolveKey(activeDict, `errors.${code}`) ?? resolveKey(en, `errors.${code}`);
        if (localized) {
          return localized;
        }
      }
      return fallback ?? resolveKey(activeDict, "errors.INTERNAL_ERROR") ?? "Error";
    },
    [activeDict],
  );

  const formatApiError = useCallback(
    (err: unknown, fallback?: string) => {
      if (err instanceof OryvenApiError) {
        return translateApiError(err.code, fallback ?? err.message);
      }
      return fallback ?? translateApiError(null);
    },
    [translateApiError],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      formatNumber,
      formatDate,
      formatDuration,
      formatPlural,
      translateApiError,
      formatApiError,
    }),
    [
      locale,
      setLocale,
      t,
      formatNumber,
      formatDate,
      formatDuration,
      formatPlural,
      translateApiError,
      formatApiError,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: "en",
      setLocale: () => {},
      t: (key, params) => interpolate(resolveKey(en, key) ?? key, params),
      formatNumber: (value, options) => new Intl.NumberFormat("en", options).format(value),
      formatDate: (value, options) => {
        const date = value instanceof Date ? value : new Date(value);
        return Number.isNaN(date.getTime())
          ? ""
          : new Intl.DateTimeFormat("en", options).format(date);
      },
      formatDuration: (totalMinutes) => formatLocalizedDuration(totalMinutes, "en"),
      formatPlural: (count, forms) => {
        const rule = new Intl.PluralRules("en").select(count);
        return (forms[rule] ?? forms.other).replace(
          /\{\{count\}\}/g,
          new Intl.NumberFormat("en").format(count),
        );
      },
      translateApiError: (code, fallback) =>
        (code ? resolveKey(en, `errors.${code}`) : null) ?? fallback ?? en.errors.INTERNAL_ERROR,
      formatApiError: (err, fallback) => {
        if (err instanceof OryvenApiError) {
          return resolveKey(en, `errors.${err.code}`) ?? fallback ?? err.message;
        }
        return fallback ?? en.errors.INTERNAL_ERROR;
      },
    };
  }
  return ctx;
}
