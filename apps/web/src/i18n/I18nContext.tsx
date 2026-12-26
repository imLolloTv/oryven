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

export type BuiltinLocale = "en" | "it";
export type SupportedLocale = BuiltinLocale | (string & {});

export interface LocaleOption {
  code: string;
  label: string;
  source?: "builtin" | "plugin";
  reviewed?: boolean;
  pluginId?: string;
}

export const SUPPORTED_LOCALES: ReadonlyArray<LocaleOption> = [
  { code: "en", label: "English", source: "builtin", reviewed: true },
  { code: "it", label: "Italiano", source: "builtin", reviewed: true },
];

const SUPPORTED_LOCALE_SET = new Set<string>(SUPPORTED_LOCALES.map((l) => l.code));
const LOCALE_LOADERS: Record<string, () => Promise<TranslationDictionary>> = {
  en: async () => en,
  it: async () => (await import("./it.ts")).it,
};
const loadedDictionaries: Record<string, TranslationDictionary> = {
  en,
};

async function loadLocaleDictionary(locale: string): Promise<TranslationDictionary> {
  const normalized = locale.trim().toLowerCase();
  const cached = loadedDictionaries[normalized];
  if (cached) return cached;
  const builtinLoader = LOCALE_LOADERS[normalized];
  if (builtinLoader) {
    const dict = await builtinLoader();
    loadedDictionaries[normalized] = dict;
    return dict;
  }
  try {
    const res = await fetch(`/api/v1/i18n/packs/${encodeURIComponent(normalized)}`);
    if (res.ok) {
      const payload = (await res.json()) as { dictionary?: TranslationDictionary };
      if (payload.dictionary) {
        loadedDictionaries[normalized] = payload.dictionary;
        return payload.dictionary;
      }
    }
  } catch {
    // Graceful fallback to English when pack is unavailable/removed (#254)
  }
  return en;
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
  availableLocales: readonly LocaleOption[];
  setLocale: (locale: SupportedLocale) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatDuration: (totalMinutes: number) => string;
  formatPlural: (
    count: number,
    forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string },
  ) => string;
  translateApiError: (
    code?: string | null,
    fallback?: string,
    params?: TranslationParams,
  ) => string;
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

const LOCALE_CODE_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;

export function detectBrowserLocale(
  languages?: readonly string[],
  availableCodes: ReadonlySet<string> = SUPPORTED_LOCALE_SET,
): SupportedLocale {
  const candidates =
    languages ??
    (typeof navigator !== "undefined"
      ? navigator.languages?.length
        ? navigator.languages
        : [navigator.language]
      : []);

  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = candidate.toLowerCase();
    if (availableCodes.has(normalized)) {
      return normalized as SupportedLocale;
    }
    const base = normalized.split("-")[0];
    if (base && availableCodes.has(base)) {
      return base as SupportedLocale;
    }
  }
  return "en";
}

function readInitialLocale(): SupportedLocale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)?.trim().toLowerCase();
    if (stored && LOCALE_CODE_RE.test(stored)) {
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
  const [availableLocales, setAvailableLocales] =
    useState<readonly LocaleOption[]>(SUPPORTED_LOCALES);
  const [activeDict, setActiveDict] = useState<TranslationDictionary>(
    () => loadedDictionaries[readInitialLocale()] ?? en,
  );

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/i18n/packs")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            items?: Array<{
              code: string;
              nativeName: string;
              reviewed: boolean;
              pluginId: string;
            }>;
          } | null,
        ) => {
          if (cancelled || !data?.items?.length) return;
          const seen = new Set(SUPPORTED_LOCALES.map((l) => l.code));
          const merged: LocaleOption[] = [...SUPPORTED_LOCALES];
          for (const pack of data.items) {
            const code = pack.code.toLowerCase();
            if (seen.has(code)) continue;
            seen.add(code);
            merged.push({
              code,
              label: pack.reviewed ? pack.nativeName : `${pack.nativeName} (beta)`,
              source: "plugin",
              reviewed: pack.reviewed,
              pluginId: pack.pluginId,
            });
          }
          setAvailableLocales(merged);
          const mergedCodes = new Set(merged.map((l) => l.code));
          setLocaleState((current) =>
            mergedCodes.has(current.toLowerCase())
              ? current
              : detectBrowserLocale(undefined, mergedCodes),
          );
        },
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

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
    (code?: string | null, fallback?: string, params?: TranslationParams) => {
      if (code) {
        const localized =
          resolveKey(activeDict, `errors.${code}`) ?? resolveKey(en, `errors.${code}`);
        if (localized) {
          return interpolate(localized, params);
        }
      }
      return fallback ?? resolveKey(activeDict, "errors.INTERNAL_ERROR") ?? "Error";
    },
    [activeDict],
  );

  const formatApiError = useCallback(
    (err: unknown, fallback?: string) => {
      if (err instanceof OryvenApiError) {
        if (err.messageCode) {
          const specific =
            resolveKey(activeDict, `errors.${err.messageCode}`) ??
            resolveKey(en, `errors.${err.messageCode}`);
          if (specific) {
            return interpolate(specific, err.params);
          }
        }
        return translateApiError(err.code, fallback ?? err.message, err.params);
      }
      return fallback ?? translateApiError(null);
    },
    [activeDict, translateApiError],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      availableLocales,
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
      availableLocales,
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
      availableLocales: SUPPORTED_LOCALES,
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
      translateApiError: (code, fallback, params) => {
        const tmpl = code ? resolveKey(en, `errors.${code}`) : null;
        return tmpl ? interpolate(tmpl, params) : (fallback ?? en.errors.INTERNAL_ERROR);
      },
      formatApiError: (err, fallback) => {
        if (err instanceof OryvenApiError) {
          const specific = err.messageCode ? resolveKey(en, `errors.${err.messageCode}`) : null;
          if (specific) return interpolate(specific, err.params);
          const generic = resolveKey(en, `errors.${err.code}`);
          return generic ? interpolate(generic, err.params) : (fallback ?? err.message);
        }
        return fallback ?? en.errors.INTERNAL_ERROR;
      },
    };
  }
  return ctx;
}
