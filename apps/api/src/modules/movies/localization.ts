import {
  mediaExternalIds,
  mediaItemLocalizations,
  type OryvenDatabase,
  tvEpisodeLocalizations,
  tvEpisodes,
} from "@oryven/database";
import { and, eq, inArray } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../types.ts";
import type { TmdbAdapterClient } from "./tmdb.ts";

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

export interface LocalizableEpisodeFields {
  name: string;
  overview: string | null;
}

export async function loadEpisodeLocalizationMap(
  db: OryvenDatabase,
  tvEpisodeIds: string[],
  locale?: string | null,
): Promise<Map<string, LocalizableEpisodeFields>> {
  const normalized = normalizeLocaleCode(locale);
  const result = new Map<string, LocalizableEpisodeFields>();
  if (normalized === "en" || tvEpisodeIds.length === 0) {
    return result;
  }

  const uniqueIds = Array.from(new Set(tvEpisodeIds));
  const rows = await db
    .select({
      tvEpisodeId: tvEpisodeLocalizations.tvEpisodeId,
      name: tvEpisodeLocalizations.name,
      overview: tvEpisodeLocalizations.overview,
    })
    .from(tvEpisodeLocalizations)
    .where(
      and(
        eq(tvEpisodeLocalizations.locale, normalized),
        inArray(tvEpisodeLocalizations.tvEpisodeId, uniqueIds),
      ),
    );

  for (const row of rows) {
    result.set(row.tvEpisodeId, {
      name: row.name,
      overview: row.overview,
    });
  }
  return result;
}

export async function upsertEpisodeLocalizations(
  db: OryvenDatabase,
  locale: string,
  entries: Array<{ tvEpisodeId: string; name: string; overview?: string | null }>,
): Promise<void> {
  const normalized = normalizeLocaleCode(locale);
  if (normalized === "en" || entries.length === 0) return;

  const now = new Date();
  for (const entry of entries) {
    if (!entry.name.trim()) continue;
    await db
      .insert(tvEpisodeLocalizations)
      .values({
        tvEpisodeId: entry.tvEpisodeId,
        locale: normalized,
        name: entry.name.trim(),
        overview: entry.overview ?? null,
        syncedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [tvEpisodeLocalizations.tvEpisodeId, tvEpisodeLocalizations.locale],
        set: {
          name: entry.name.trim(),
          overview: entry.overview ?? null,
          syncedAt: now,
          updatedAt: now,
        },
      });
  }
}

/**
 * Loads localized episode titles/overviews from `tv_episode_localizations`, and for any
 * cache misses lazily fetches the corresponding TMDB season in `locale` (fail-silent)
 * and persists all episodes of that season into `tv_episode_localizations`.
 */
export async function ensureEpisodesLocalizedFromTmdb(
  db: OryvenDatabase,
  tmdb: TmdbAdapterClient | undefined,
  targets: Array<{ tvEpisodeId: string; mediaItemId: string; seasonNumber: number }>,
  locale?: string | null,
): Promise<Map<string, LocalizableEpisodeFields>> {
  const normalized = normalizeLocaleCode(locale);
  const locMap = await loadEpisodeLocalizationMap(
    db,
    targets.map((t) => t.tvEpisodeId),
    normalized,
  );
  if (normalized === "en" || !tmdb?.getTvSeasonDetails || targets.length === 0) {
    return locMap;
  }

  const missingSeasons = new Map<string, { mediaItemId: string; seasonNumber: number }>();
  for (const target of targets) {
    if (!locMap.has(target.tvEpisodeId)) {
      missingSeasons.set(`${target.mediaItemId}:${target.seasonNumber}`, {
        mediaItemId: target.mediaItemId,
        seasonNumber: target.seasonNumber,
      });
    }
  }
  if (missingSeasons.size === 0) {
    return locMap;
  }

  const mediaIds = Array.from(
    new Set(Array.from(missingSeasons.values()).map((s) => s.mediaItemId)),
  );
  const extRows = await db
    .select({
      mediaItemId: mediaExternalIds.mediaItemId,
      externalId: mediaExternalIds.externalId,
    })
    .from(mediaExternalIds)
    .where(
      and(
        inArray(mediaExternalIds.mediaItemId, mediaIds),
        eq(mediaExternalIds.provider, "tmdb"),
        eq(mediaExternalIds.namespace, "tv"),
      ),
    );
  const tmdbByMediaId = new Map(extRows.map((r) => [r.mediaItemId, r.externalId]));

  for (const { mediaItemId, seasonNumber } of missingSeasons.values()) {
    const tmdbId = tmdbByMediaId.get(mediaItemId);
    if (!tmdbId) continue;

    const localizedSeason = await tmdb
      .getTvSeasonDetails(tmdbId, seasonNumber, normalized)
      .catch(() => null);
    if (!localizedSeason?.episodes?.length) continue;

    const dbEpisodes = await db
      .select({
        id: tvEpisodes.id,
        episodeNumber: tvEpisodes.episodeNumber,
      })
      .from(tvEpisodes)
      .where(
        and(eq(tvEpisodes.mediaItemId, mediaItemId), eq(tvEpisodes.seasonNumber, seasonNumber)),
      );

    const epByNum = new Map(localizedSeason.episodes.map((e) => [e.episodeNumber, e]));
    const toUpsert: Array<{ tvEpisodeId: string; name: string; overview?: string | null }> = [];
    for (const dbEp of dbEpisodes) {
      const locEp = epByNum.get(dbEp.episodeNumber);
      if (locEp?.name?.trim()) {
        toUpsert.push({
          tvEpisodeId: dbEp.id,
          name: locEp.name.trim(),
          overview: locEp.overview ?? null,
        });
        locMap.set(dbEp.id, {
          name: locEp.name.trim(),
          overview: locEp.overview ?? null,
        });
      }
    }
    if (toUpsert.length > 0) {
      await upsertEpisodeLocalizations(db, normalized, toUpsert).catch(() => {});
    }
  }

  return locMap;
}
