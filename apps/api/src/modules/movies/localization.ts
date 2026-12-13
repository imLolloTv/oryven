import { type OryvenDatabase, mediaItemLocalizations } from "@oryven/database";
import { and, eq, inArray } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../types.ts";

const LOCALE_TO_TMDB: Record<string, { language: string; imageLanguage: string }> = {
  en: { language: "en-US", imageLanguage: "en,null" },
  it: { language: "it-IT", imageLanguage: "it,null,en" },
  es: { language: "es-ES", imageLanguage: "es,null,en" },
  fr: { language: "fr-FR", imageLanguage: "fr,null,en" },
  de: { language: "de-DE", imageLanguage: "de,null,en" },
  pt: { language: "pt-BR", imageLanguage: "pt,null,en" },
  ja: { language: "ja-JP", imageLanguage: "ja,null,en" },
  ko: { language: "ko-KR", imageLanguage: "ko,null,en" },
};

export function normalizeLocaleCode(raw?: string | null): string {
  const trimmed = raw?.trim().toLowerCase();
  if (!trimmed) return "en";
  const primary = trimmed.split(/[-_]/)[0];
  return primary && primary.length >= 2 ? primary : "en";
}

export function resolveTmdbLanguage(locale?: string | null): {
  locale: string;
  language: string;
  imageLanguage: string;
} {
  const normalized = normalizeLocaleCode(locale);
  const mapped = LOCALE_TO_TMDB[normalized];
  if (mapped) {
    return { locale: normalized, ...mapped };
  }
  return {
    locale: normalized,
    language: `${normalized}-${normalized.toUpperCase()}`,
    imageLanguage: `${normalized},null,en`,
  };
}

export function resolveRequestLocale(c: Context<AppEnv>): string {
  const headerLocale = c.req.header("x-oryven-locale")?.trim();
  if (headerLocale) {
    return normalizeLocaleCode(headerLocale);
  }
  const userLocale = c.get("auth")?.user.locale;
  if (userLocale) {
    return normalizeLocaleCode(userLocale);
  }
  const acceptLang = c.req.header("accept-language");
  if (acceptLang) {
    const first = acceptLang.split(",")[0]?.split(";")[0]?.trim();
    if (first) return normalizeLocaleCode(first);
  }
  return "en";
}

export interface LocalizableMediaFields {
  title: string;
  overview?: string | null;
  tagline?: string | null;
  posterUrl: string | null;
  backdropUrl?: string | null;
}

export async function loadMediaLocalizationMap(
  db: OryvenDatabase,
  mediaItemIds: string[],
  locale?: string | null,
): Promise<Map<string, LocalizableMediaFields>> {
  const normalized = normalizeLocaleCode(locale);
  const result = new Map<string, LocalizableMediaFields>();
  if (normalized === "en" || mediaItemIds.length === 0) {
    return result;
  }

  const uniqueIds = Array.from(new Set(mediaItemIds));
  const rows = await db
    .select({
      mediaItemId: mediaItemLocalizations.mediaItemId,
      title: mediaItemLocalizations.title,
      overview: mediaItemLocalizations.overview,
      tagline: mediaItemLocalizations.tagline,
      posterUrl: mediaItemLocalizations.posterUrl,
      backdropUrl: mediaItemLocalizations.backdropUrl,
    })
    .from(mediaItemLocalizations)
    .where(
      and(
        eq(mediaItemLocalizations.locale, normalized),
        inArray(mediaItemLocalizations.mediaItemId, uniqueIds),
      ),
    );

  for (const row of rows) {
    result.set(row.mediaItemId, {
      title: row.title,
      overview: row.overview,
      tagline: row.tagline,
      posterUrl: row.posterUrl,
      backdropUrl: row.backdropUrl,
    });
  }

  return result;
}

export async function upsertMediaLocalization(
  db: OryvenDatabase,
  mediaItemId: string,
  locale: string,
  data: LocalizableMediaFields,
): Promise<void> {
  const normalized = normalizeLocaleCode(locale);
  if (normalized === "en") return;

  const now = new Date();
  await db
    .insert(mediaItemLocalizations)
    .values({
      mediaItemId,
      locale: normalized,
      title: data.title,
      overview: data.overview ?? null,
      tagline: data.tagline ?? null,
      posterUrl: data.posterUrl,
      backdropUrl: data.backdropUrl ?? null,
      syncedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [mediaItemLocalizations.mediaItemId, mediaItemLocalizations.locale],
      set: {
        title: data.title,
        overview: data.overview ?? null,
        tagline: data.tagline ?? null,
        posterUrl: data.posterUrl,
        backdropUrl: data.backdropUrl ?? null,
        syncedAt: now,
        updatedAt: now,
      },
    });
}
