import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  tvSeasons,
  userApiKeys,
  userMedia,
  withSystemBypassRls,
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
import { sha256Hex } from "../auth/crypto.ts";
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

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function foldIcsLine(line: string, maxOctets = 75): string {
  if (Buffer.byteLength(line, "utf8") <= maxOctets) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = maxOctets;

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, "utf8");
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      limit = maxOctets;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join("\r\n");
}

function nextDayIcsDate(dateStr: string): string {
  const dt = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10).replace(/-/g, "");
}

const PLACEHOLDER_EPISODE_TITLE_RE =
  /^(?:episode|episodio|épisode|episódio|folge|cap[ií]tulo|ep\.?)\s*#?\d+$|^(?:tba|tbd)$/i;

export function isPlaceholderEpisodeTitle(title?: string | null): boolean {
  const trimmed = title?.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_EPISODE_TITLE_RE.test(trimmed);
}

/**
 * Formats clean, scannable RFC 5545 SUMMARY titles for subscribed calendars (#134):
 * - TV episodes: "Show S04E10 – Episode title" (omitting TMDB placeholder names like "Episodio 1")
 * - Movies: plain movie title
 */
export function formatIcsEventSummary(ev: {
  title: string;
  mediaType: string;
  episodeLabel?: string | null;
  episodeTitle?: string | null;
}): string {
  const baseTitle = ev.title.trim();
  if (ev.episodeLabel) {
    const label = ev.episodeLabel.trim();
    const epTitle = ev.episodeTitle?.trim();
    if (epTitle && !isPlaceholderEpisodeTitle(epTitle)) {
      return `${baseTitle} ${label} – ${epTitle}`;
    }
    return `${baseTitle} ${label}`;
  }
  return baseTitle;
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

  // Subscribable RFC 5545 iCalendar feed (Google Calendar, Apple Calendar, Nextcloud)
  app.get("/api/v1/calendar/feed.ics", async (c) => {
    const rawToken = c.req.query("token")?.trim();
    if (!rawToken || !rawToken.startsWith("ory_pat_")) {
      return c.text("Unauthorized: valid ?token=ory_pat_... Personal API Key required", 401);
    }

    const tokenHash = await sha256Hex(rawToken);
    const [keyRow] = await withSystemBypassRls(deps.db, async (tx) =>
      tx.select().from(userApiKeys).where(eq(userApiKeys.keyHash, tokenHash)).limit(1),
    );

    if (
      !keyRow ||
      keyRow.revokedAt ||
      (keyRow.expiresAt && keyRow.expiresAt.getTime() <= Date.now()) ||
      !keyRow.scopes.includes("library:read")
    ) {
      return c.text("Unauthorized: invalid, expired, or revoked calendar token", 401);
    }

    const now = new Date();
    const from = isoDate(new Date(now.getTime() - 14 * 86_400_000));
    const to = isoDate(new Date(now.getTime() + 90 * 86_400_000));
    const items = await loadCalendarItems(deps.db, keyRow.userId, from, to);

    const calName = c.req.query("calName")?.trim() || "Oryven Releases";
    const includeAlarm = c.req.query("alarm") !== "0";
    const dtStamp = now
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");

    const lines: string[] = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Oryven//Calendar Feed//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      `X-WR-CALNAME:${escapeIcsText(calName)}`,
    ];

    for (const ev of items) {
      const start = ev.date.replace(/-/g, "").slice(0, 8);
      const end = nextDayIcsDate(ev.date);
      const summary = formatIcsEventSummary(ev);
      const category = ev.mediaType === "movie" ? "Movie" : "TV Episode";
      lines.push(
        "BEGIN:VEVENT",
        `UID:oryven-${ev.id.replace(/[^A-Za-z0-9_-]/g, "")}@oryven.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${start}`,
        `DTEND;VALUE=DATE:${end}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `CATEGORIES:${category}`,
        `DESCRIPTION:${escapeIcsText(`Tracked in Oryven (${category})`)}`,
      );
      if (includeAlarm) {
        lines.push(
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          "TRIGGER:-PT0M",
          `DESCRIPTION:${escapeIcsText(summary)}`,
          "END:VALARM",
        );
      }
      lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR", "");
    const folded = lines.map((l) => (l.length > 0 ? foldIcsLine(l) : l)).join("\r\n");
    return c.body(folded, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="oryven-releases.ics"',
      "Cache-Control": "private, max-age=900",
    });
  });
}
