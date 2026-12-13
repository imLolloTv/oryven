import type { OpenAPIHono } from "@hono/zod-openapi";
import {
  type OryvenDatabase,
  mediaExternalIds,
  mediaGenres,
  mediaItemGenres,
  mediaItems,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
} from "@oryven/database";
import { and, eq, inArray } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { type AniListAnimeSummary, AniListProviderAdapter } from "./anilist.ts";

export interface AnimeRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
  anilist?: AniListProviderAdapter;
}

function slugifyGenre(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Dedicated Anime discovery & AniList multi-provider metadata import routes (#13).
 */
export function registerAnimeRoutes(app: OpenAPIHono<AppEnv>, deps: AnimeRoutesDeps): void {
  const anilist = deps.anilist ?? new AniListProviderAdapter();

  app.use("/api/v1/anime/*", deps.requireAuth);

  async function enrichWithLocalIds(items: AniListAnimeSummary[]) {
    if (items.length === 0) return [];
    const extIds = items.map((i) => i.anilistId);
    const matches = await deps.db
      .select({
        externalId: mediaExternalIds.externalId,
        mediaItemId: mediaExternalIds.mediaItemId,
      })
      .from(mediaExternalIds)
      .where(
        and(
          eq(mediaExternalIds.provider, "anilist"),
          eq(mediaExternalIds.namespace, "anime"),
          inArray(mediaExternalIds.externalId, extIds),
        ),
      );
    const localMap = new Map(matches.map((m) => [m.externalId, m.mediaItemId]));
    return items.map((item) => ({
      ...item,
      mediaType: "anime" as const,
      localMediaItemId: localMap.get(item.anilistId) ?? null,
    }));
  }

  app.get("/api/v1/anime/trending", async (c) => {
    const page = Math.max(1, Number.parseInt(c.req.query("page") ?? "1", 10) || 1);
    try {
      const res = await anilist.getTrending({ page });
      const items = await enrichWithLocalIds(res.items);
      return c.json(
        {
          provider: "anilist",
          items,
          pagination: {
            page: res.page,
            pageSize: 20,
            totalItems: res.totalItems,
            totalPages: Math.max(1, Math.ceil(res.totalItems / 20)),
          },
          attribution: "Anime metadata powered by AniList.",
        },
        200,
      );
    } catch (err) {
      return c.json(
        {
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: err instanceof Error ? err.message : "AniList is currently unavailable",
            requestId: c.get("requestId"),
          },
        },
        503,
      );
    }
  });

  app.get("/api/v1/anime/search", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    const page = Math.max(1, Number.parseInt(c.req.query("page") ?? "1", 10) || 1);
    const yearRaw = c.req.query("year");
    const year = yearRaw ? Number.parseInt(yearRaw, 10) : undefined;

    if (!q) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Search query 'q' is required",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    try {
      const res = await anilist.search({
        query: q,
        page,
        year: year && Number.isFinite(year) ? year : undefined,
      });
      const items = await enrichWithLocalIds(res.items);
      return c.json(
        {
          provider: "anilist",
          items,
          pagination: {
            page: res.page,
            pageSize: 20,
            totalItems: res.totalItems,
            totalPages: Math.max(1, Math.ceil(res.totalItems / 20)),
          },
          attribution: "Anime metadata powered by AniList.",
        },
        200,
      );
    } catch (err) {
      return c.json(
        {
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: err instanceof Error ? err.message : "AniList search failed",
            requestId: c.get("requestId"),
          },
        },
        503,
      );
    }
  });

  app.post("/api/v1/anime/import/anilist/:anilistId", async (c) => {
    const anilistId = c.req.param("anilistId").trim();
    if (!/^\d+$/.test(anilistId)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid AniList ID",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const existing = await deps.db
      .select({ mediaItemId: mediaExternalIds.mediaItemId })
      .from(mediaExternalIds)
      .where(
        and(
          eq(mediaExternalIds.provider, "anilist"),
          eq(mediaExternalIds.namespace, "anime"),
          eq(mediaExternalIds.externalId, anilistId),
        ),
      )
      .limit(1);

    if (existing[0]?.mediaItemId) {
      return c.json({ mediaItemId: existing[0].mediaItemId, alreadyImported: true }, 200);
    }

    let anime: AniListAnimeSummary;
    try {
      anime = await anilist.getDetails(anilistId);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: err instanceof Error ? err.message : "Anime not found on AniList",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    const mediaItemId = await deps.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(mediaItems)
        .values({
          mediaType: "anime",
          title: anime.title,
          originalTitle: anime.originalTitle,
          overview: anime.overview,
          releaseDate: anime.releaseDate,
          posterUrl: anime.posterUrl,
          backdropUrl: anime.backdropUrl,
        })
        .returning({ id: mediaItems.id });

      if (!created) {
        throw new Error("Failed to insert canonical anime record");
      }

      await tx
        .insert(mediaExternalIds)
        .values({
          mediaItemId: created.id,
          provider: "anilist",
          namespace: "anime",
          externalId: anime.anilistId,
        })
        .onConflictDoNothing();

      const totalEpisodes = anime.episodes ?? 0;
      await tx
        .insert(tvShowDetails)
        .values({
          mediaItemId: created.id,
          numberOfSeasons: 1,
          numberOfEpisodes: totalEpisodes,
          episodeRunTimeMinutes: anime.durationMinutes,
          status: anime.status,
          firstAirDate: anime.releaseDate,
        })
        .onConflictDoNothing();

      const [seasonRow] = await tx
        .insert(tvSeasons)
        .values({
          mediaItemId: created.id,
          seasonNumber: 1,
          name:
            anime.season && anime.seasonYear ? `${anime.season} ${anime.seasonYear}` : "Season 1",
          episodeCount: totalEpisodes,
          airDate: anime.releaseDate,
          posterUrl: anime.posterUrl,
        })
        .returning({ id: tvSeasons.id });

      if (seasonRow && totalEpisodes > 0) {
        const cappedEpisodes = Math.min(totalEpisodes, 500);
        const episodeRows = Array.from({ length: cappedEpisodes }, (_, idx) => ({
          mediaItemId: created.id,
          seasonId: seasonRow.id,
          seasonNumber: 1,
          episodeNumber: idx + 1,
          name: `Episode ${idx + 1}`,
          runtimeMinutes: anime.durationMinutes,
        }));
        await tx.insert(tvEpisodes).values(episodeRows).onConflictDoNothing();
      }

      for (const genreName of anime.genres) {
        const slug = slugifyGenre(genreName);
        if (!slug) continue;
        await tx.insert(mediaGenres).values({ slug, name: genreName }).onConflictDoNothing();
        const [genreRow] = await tx
          .select({ id: mediaGenres.id })
          .from(mediaGenres)
          .where(eq(mediaGenres.slug, slug))
          .limit(1);
        if (genreRow) {
          await tx
            .insert(mediaItemGenres)
            .values({ mediaItemId: created.id, genreId: genreRow.id })
            .onConflictDoNothing();
        }
      }

      return created.id;
    });

    return c.json({ mediaItemId, alreadyImported: false }, 201);
  });
}
