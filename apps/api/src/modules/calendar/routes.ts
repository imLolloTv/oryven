import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  tvSeasons,
  userMedia,
  withUserContext,
} from "@oryven/database";
import {
  type CalendarReleaseItem,
  calendarResponseSchema,
  type LibraryStatus,
  type MediaType,
} from "@oryven/shared";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

export interface CalendarRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export async function loadCalendarItems(
  db: OryvenDatabase,
  userId: string,
  from: string,
  to: string,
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
    const epRows = await db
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
      );

    for (const ep of epRows) {
      const show = tvByMediaId.get(ep.mediaItemId);
      if (!show || !ep.airDate) continue;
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

    const items = await loadCalendarItems(deps.db, auth.user.id, from, to);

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
