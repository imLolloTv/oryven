import { en } from "./en.ts";
import { it } from "./it.ts";

function resolvePath(obj: unknown, key: string): string | null {
  let current: unknown = obj;
  for (const segment of key.split(".")) {
    if (!current || typeof current !== "object" || !(segment in current)) {
      return null;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return typeof current === "string" ? current : null;
}

export function interpolateTemplate(
  template: string,
  params?: Record<string, string | number> | null,
): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

/**
 * Resolves a translation key across:
 * 1. An optional active language pack dictionary (for non-built-in locales)
 * 2. Built-in Italian dictionary when locale is `it` / `it-*`
 * 3. Built-in English dictionary as canonical fallback
 */
export function translateFromDictionaries(
  key: string,
  locale: string,
  params?: Record<string, string | number> | null,
  packDictionary?: Record<string, unknown> | null,
): string | null {
  const normalized = locale.trim().toLowerCase();
  const base = normalized.split("-")[0] ?? "en";

  let template: string | null = null;
  if (packDictionary) {
    template = resolvePath(packDictionary, key);
  }
  if (!template && base === "it") {
    template = resolvePath(it, key);
  }
  if (!template) {
    template = resolvePath(en, key);
  }
  if (!template) {
    return null;
  }
  return interpolateTemplate(template, params);
}

export interface ApiErrorLike {
  code?: string | null;
  messageCode?: string | null;
  params?: Record<string, string | number> | null;
  message?: string | null;
}

/**
 * Translates a structured API error using `messageCode` + `params` first,
 * falling back to generic `code`, active language pack -> built-in `it` -> `en`,
 * and finally `fallback` or `errors.INTERNAL_ERROR`.
 */
export function translateApiErrorMessage(
  error: ApiErrorLike | null | undefined,
  locale: string,
  packDictionary?: Record<string, unknown> | null,
  fallback?: string,
): string {
  if (error?.messageCode) {
    const specific = translateFromDictionaries(
      `errors.${error.messageCode}`,
      locale,
      error.params,
      packDictionary,
    );
    if (specific) return specific;
  }
  if (error?.code) {
    const generic = translateFromDictionaries(
      `errors.${error.code}`,
      locale,
      error.params,
      packDictionary,
    );
    if (generic) return generic;
  }
  return (
    fallback ??
    translateFromDictionaries("errors.INTERNAL_ERROR", locale, null, packDictionary) ??
    en.errors.INTERNAL_ERROR
  );
}
