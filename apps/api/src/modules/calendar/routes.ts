import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  mediaActivity,
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  tvSeasons,
  userMedia,
  userTvIgnores,
  withUserContext,
} from "@oryven/database";
import {
  apiErrorSchema,
  type CalendarReleaseItem,
  calendarResponseSchema,
  type LibraryStatus,
  type MediaType,
} from "@oryven/shared";
import { and, desc, eq, gt, gte, inArray, isNotNull, lte } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import {
  loadEpisodeLocalizationMap,
  loadMediaLocalizationMap,
  normalizeLocaleCode,
  resolveRequestLocale,
} from "../movies/localization.ts";
import type { TmdbAdapterClient } from "../movies/tmdb.ts";
import { TvService } from "../tv/service.ts";

export interface CalendarRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
  tmdb?: TmdbAdapterClient;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export async function loadCalendarItems(
  db: OryvenDatabase,
  userId: string,
  from: string,
  to: string,
  tmdb?: TmdbAdapterClient,
  locale?: string,
): Promise<CalendarReleaseItem[]> {
  const libraryRows = await withUserContext(db, userId, async (tx) =>
    tx
      .select({
        mediaItemId: userMedia.mediaItemId,
        status: userMedia.status,
        mediaType: mediaItems.mediaType,
        title: mediaItems.title,
        posterUrl: mediaItems.posterUrl,
        releaseDate: mediaItems.releaseDate,
      })
      .from(userMedia)
      .innerJoin(mediaItems, eq(mediaItems.id, userMedia.mediaItemId))
      .where(eq(userMedia.userId, userId)),
  );

  const items: CalendarReleaseItem[] = [];
  const tvByMediaId = new Map<string, (typeof libraryRows)[number]>();

  for (const row of libraryRows) {
    if (row.status === "dropped") continue;
    if (row.mediaType === "tv_show") {
      tvByMediaId.set(row.mediaItemId, row);
    } else if (row.releaseDate && row.releaseDate >= from && row.releaseDate <= to) {
      items.push({
        id: `media:${row.mediaItemId}:${row.releaseDate}`,
        date: row.releaseDate,
        mediaType: row.mediaType as MediaType,
        mediaItemId: row.mediaItemId,
        title: row.title,
        posterUrl: row.posterUrl,
        episodeLabel: null,
        episodeTitle: null,
        libraryStatus: row.status as LibraryStatus,
      });
    }
  }

  const tvMediaIds = Array.from(tvByMediaId.keys());
  if (tvMediaIds.length > 0) {
    // Best-effort on-demand sync: if a tracked TV show's latest regular season has never had
    // its episodes synced from TMDB yet, sync up to 5 shows so upcoming episodes appear
    // automatically without requiring the user to visit each show's detail page.
    if (tmdb) {
      try {
        const latestSeasons = await db
          .select({
            seasonId: tvSeasons.id,
            mediaItemId: tvSeasons.mediaItemId,
            seasonNumber: tvSeasons.seasonNumber,
          })
          .from(tvSeasons)
          .where(and(inArray(tvSeasons.mediaItemId, tvMediaIds), gt(tvSeasons.seasonNumber, 0)))
          .orderBy(desc(tvSeasons.seasonNumber));

        const latestByShow = new Map<string, { seasonId: string; seasonNumber: number }>();
        for (const s of latestSeasons) {
          if (!latestByShow.has(s.mediaItemId)) {
            latestByShow.set(s.mediaItemId, {
              seasonId: s.seasonId,
              seasonNumber: s.seasonNumber,
            });
          }
        }

        const latestSeasonIds = Array.from(latestByShow.values()).map((s) => s.seasonId);
        if (latestSeasonIds.length > 0) {
          const syncedRows = await db
            .select({ seasonId: tvEpisodes.seasonId })
            .from(tvEpisodes)
            .where(inArray(tvEpisodes.seasonId, latestSeasonIds));
          const syncedSeasonSet = new Set(syncedRows.map((r) => r.seasonId));

          const unsynced: Array<{ mediaItemId: string; seasonNumber: number; priority: number }> =
            [];
          for (const [mediaItemId, latest] of latestByShow.entries()) {
            if (!syncedSeasonSet.has(latest.seasonId)) {
              const showStatus = tvByMediaId.get(mediaItemId)?.status;
              const priority = showStatus === "in_progress" ? 0 : showStatus === "planned" ? 1 : 2;
              unsynced.push({ mediaItemId, seasonNumber: latest.seasonNumber, priority });
            }
          }

          if (unsynced.length > 0) {
            unsynced.sort((a, b) => a.priority - b.priority);
            const tvService = new TvService(db, tmdb);
            await Promise.all(
              unsynced
                .slice(0, 5)
                .map((target) =>
                  tvService
                    .getSeasonDetails(target.mediaItemId, target.seasonNumber, userId)
                    .catch(() => null),
                ),
            );
          }
        }
      } catch {
        // Non-fatal: continue with already-synced episodes in PostgreSQL
      }
    }

    const [epRows, ignoreRows, watchedRows] = await Promise.all([
      db
        .select({
          episodeId: tvEpisodes.id,
          mediaItemId: tvSeasons.mediaItemId,
          seasonNumber: tvSeasons.seasonNumber,
          episodeNumber: tvEpisodes.episodeNumber,
          episodeName: tvEpisodes.name,
          airDate: tvEpisodes.airDate,
        })
        .from(tvEpisodes)
        .innerJoin(tvSeasons, eq(tvSeasons.id, tvEpisodes.seasonId))
        .where(
          and(
            inArray(tvSeasons.mediaItemId, tvMediaIds),
            gte(tvEpisodes.airDate, from),
            lte(tvEpisodes.airDate, to),
          ),
        ),
      withUserContext(db, userId, (tx) =>
        tx
          .select({
            mediaItemId: userTvIgnores.mediaItemId,
            seasonNumber: userTvIgnores.seasonNumber,
            tvEpisodeId: userTvIgnores.tvEpisodeId,
          })
          .from(userTvIgnores)
          .where(
            and(eq(userTvIgnores.userId, userId), inArray(userTvIgnores.mediaItemId, tvMediaIds)),
          ),
      ),
      withUserContext(db, userId, (tx) =>
        tx
          .select({ tvEpisodeId: mediaActivity.tvEpisodeId })
          .from(mediaActivity)
          .where(
            and(
              eq(mediaActivity.userId, userId),
              inArray(mediaActivity.mediaItemId, tvMediaIds),
              isNotNull(mediaActivity.tvEpisodeId),
            ),
          ),
      ),
    ]);

    const ignoredSeasonKeys = new Set<string>();
    const ignoredEpisodeIds = new Set<string>();
    for (const row of ignoreRows) {
      if (row.tvEpisodeId === null) {
        ignoredSeasonKeys.add(`${row.mediaItemId}:${row.seasonNumber}`);
      } else {
        ignoredEpisodeIds.add(row.tvEpisodeId);
      }
    }
    const watchedEpisodeIds = new Set(
      watchedRows.map((r) => r.tvEpisodeId).filter((id): id is string => Boolean(id)),
    );

    for (const ep of epRows) {
      const show = tvByMediaId.get(ep.mediaItemId);
      if (!show || !ep.airDate) continue;
      if (
        ignoredSeasonKeys.has(`${ep.mediaItemId}:${ep.seasonNumber}`) ||
        ignoredEpisodeIds.has(ep.episodeId) ||
        watchedEpisodeIds.has(ep.episodeId)
      ) {
        continue;
      }
      items.push({
        id: `ep:${ep.episodeId}`,
        date: ep.airDate,
        mediaType: "tv_show",
        mediaItemId: ep.mediaItemId,
        title: show.title,
        posterUrl: show.posterUrl,
        episodeLabel: `S${pad2(ep.seasonNumber)}E${pad2(ep.episodeNumber)}`,
        episodeTitle: ep.episodeName,
        libraryStatus: show.status as LibraryStatus,
      });
    }
  }

  const normalizedLocale = normalizeLocaleCode(locale);
  if (normalizedLocale !== "en" && items.length > 0) {
    const mediaIds = Array.from(new Set(items.map((item) => item.mediaItemId)));
    const epIds = items.filter((item) => item.id.startsWith("ep:")).map((item) => item.id.slice(3));

    const [mediaLocMap, epLocMap] = await Promise.all([
      loadMediaLocalizationMap(db, mediaIds, normalizedLocale),
      epIds.length > 0
        ? loadEpisodeLocalizationMap(db, epIds, normalizedLocale)
        : Promise.resolve(new Map<string, { name: string | null; overview: string | null }>()),
    ]);

    for (const item of items) {
      const mLoc = mediaLocMap.get(item.mediaItemId);
      if (mLoc?.title) {
        item.title = mLoc.title;
      }
      if (mLoc?.posterUrl) {
        item.posterUrl = mLoc.posterUrl;
      }
      if (item.id.startsWith("ep:")) {
        const eLoc = epLocMap.get(item.id.slice(3));
        if (eLoc?.name) {
          item.episodeTitle = eLoc.name;
        }
      }
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return items;
}

export function registerCalendarRoutes(app: OpenAPIHono<AppEnv>, deps: CalendarRoutesDeps): void {
  app.use("/api/v1/calendar", deps.requireAuth);

  const getCalendarRoute = createRoute({
    method: "get",
    path: "/api/v1/calendar",
    tags: ["Calendar"],
    summary: "Aggregate upcoming and recent movie & TV episode releases for the user's library",
    request: {
      query: z.object({
        from: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      }),
    },
    responses: {
      200: {
        description: "Release calendar entries",
        content: { "application/json": { schema: calendarResponseSchema } },
      },
      400: {
        description: "Invalid date range",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getCalendarRoute, async (c) => {
    const auth = getAuthContext(c);
    const query = c.req.valid("query");
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 14 * 86_400_000);
    const defaultTo = new Date(now.getTime() + 60 * 86_400_000);
    const from = query.from ?? isoDate(defaultFrom);
    const to = query.to ?? isoDate(defaultTo);

    if (!isValidIsoCalendarDate(from) || !isValidIsoCalendarDate(to) || from > to) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message:
              "Invalid calendar date range: 'from' and 'to' must be valid YYYY-MM-DD dates with from <= to",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const items = await loadCalendarItems(
      deps.db,
      auth.user.id,
      from,
      to,
      deps.tmdb,
      resolveRequestLocale(c),
    );

    return c.json({ from, to, items }, 200);
  });

  // ICS feed generation moved to the official oryven-plugin-ics-calendar plugin (#195).
  // Return an explicit 410 Gone instead of a silent 404 so existing rc subscribers see the migration path.
  app.get("/api/v1/calendar/feed.ics", (c) => {
    return c.json(
      {
        error: {
          code: "GONE",
          message:
            "The core /api/v1/calendar/feed.ics endpoint was removed in v1.0.0. Install the official ICS Calendar plugin (oryven-plugin-ics-calendar) and subscribe to /api/v1/p/oryven-plugin-ics-calendar/feed.ics?token=ory_pat_...",
          migrationUrl: "/api/v1/p/oryven-plugin-ics-calendar/feed.ics",
        },
      },
      410,
    );
  });
}
