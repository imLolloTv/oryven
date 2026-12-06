import { PLUGIN_SDK_VERSION, type PluginManifest } from "@oryven/plugin-sdk";
import { z } from "zod";

/**
 * Official first-party Ryot Importer Plugin manifest (PD-042).
 * Operates exclusively against `/api/v1/*` using explicit scoped permissions.
 */
export const RYOT_IMPORTER_MANIFEST: PluginManifest = {
  id: "oryven-plugin-ryot-importer",
  name: "Ryot Importer",
  description:
    "Idempotent importer for Ryot JSON exports (movies, TV shows, watch/rewatch history, ratings, notes, and collections).",
  version: "1.0.0",
  author: {
    name: "Oryven Core Team",
  },
  oryvenVersion: { min: "0.1.0" },
  sdkVersion: PLUGIN_SDK_VERSION,
  permissions: [
    "media.read",
    "media.write",
    "library.write",
    "activity.write",
    "collections.write",
    "ui.register",
  ],
  configSchema: [
    {
      key: "defaultDryRun",
      label: "Default to Dry Run preview",
      type: "boolean",
      required: false,
    },
  ],
  events: [],
  jobs: [],
  uiExtensions: [
    {
      id: "ryot-importer-panel",
      point: "settings.page",
      title: "Import from Ryot",
      route: "/plugins",
    },
  ],
  dependencies: [],
};

const ryotSeenEntrySchema = z.object({
  ended_on: z.string().nullable().optional(),
  started_on: z.string().nullable().optional(),
  state: z.string().optional(),
  show_extra_information: z
    .object({
      season: z.number().int().nonnegative().optional(),
      episode: z.number().int().positive().optional(),
    })
    .nullable()
    .optional(),
});

const ryotReviewSchema = z.object({
  rating: z.union([z.number(), z.string()]).nullable().optional(),
  review: z
    .object({
      text: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const ryotMediaItemSchema = z.object({
  source_id: z.union([z.string(), z.number()]).transform(String),
  identifier: z.union([z.string(), z.number()]).transform(String).optional(),
  lot: z.string(),
  source: z.string().optional(),
  title: z.string().optional(),
  seen_history: z.array(ryotSeenEntrySchema).default([]),
  reviews: z.array(ryotReviewSchema).default([]),
  collections: z.array(z.string()).default([]),
});

export const ryotExportPayloadSchema = z.object({
  media: z.array(ryotMediaItemSchema).default([]),
});

export interface ParsedRyotMediaRecord {
  mediaType: "movie" | "tv_show";
  tmdbId: string;
  title: string;
  rating: number | null;
  notes: string | null;
  inWatchlist: boolean;
  collections: string[];
  watches: Array<{
    watchedAt: string;
    idempotencyKey: string;
    seasonNumber: number | null;
    episodeNumber: number | null;
  }>;
}

export interface ParsedRyotExport {
  records: ParsedRyotMediaRecord[];
  unsupportedCount: number;
}

export function parseRyotExport(raw: unknown): ParsedRyotExport {
  const parsed = ryotExportPayloadSchema.parse(raw);
  const records: ParsedRyotMediaRecord[] = [];
  let unsupportedCount = 0;

  for (const entry of parsed.media) {
    const lotLower = entry.lot.toLowerCase();
    const mediaType: "movie" | "tv_show" | null =
      lotLower === "movie"
        ? "movie"
        : lotLower === "show" || lotLower === "tv_show"
          ? "tv_show"
          : null;
    if (!mediaType) {
      unsupportedCount += 1;
      continue;
    }

    const tmdbId = (entry.identifier ?? entry.source_id).trim();
    if (!/^\d+$/.test(tmdbId)) {
      unsupportedCount += 1;
      continue;
    }

    let rating: number | null = null;
    let notes: string | null = null;
    const latestReview = entry.reviews[entry.reviews.length - 1];
    if (latestReview) {
      if (latestReview.rating !== null && latestReview.rating !== undefined) {
        const num = Number(latestReview.rating);
        if (Number.isFinite(num)) {
          const scaled = num > 10 ? num / 10 : num;
          rating = Math.min(10, Math.max(0, Math.round(scaled * 10) / 10));
        }
      }
      if (latestReview.review?.text?.trim()) {
        notes = latestReview.review.text.trim();
      }
    }

    const inWatchlist = entry.collections.some((col: string) => col.toLowerCase() === "watchlist");
    const customCollections = entry.collections.filter(
      (col: string) => col.toLowerCase() !== "watchlist",
    );

    const watches: ParsedRyotMediaRecord["watches"] = [];
    for (const [idx, seen] of entry.seen_history.entries()) {
      const rawDate = seen.ended_on ?? seen.started_on;
      const isoDate =
        rawDate && !Number.isNaN(Date.parse(rawDate))
          ? new Date(rawDate).toISOString()
          : new Date("2025-01-01T00:00:00.000Z").toISOString();
      const seasonNumber = seen.show_extra_information?.season ?? null;
      const episodeNumber = seen.show_extra_information?.episode ?? null;
      const epSuffix =
        seasonNumber !== null && episodeNumber !== null ? `:s${seasonNumber}e${episodeNumber}` : "";
      watches.push({
        watchedAt: isoDate,
        idempotencyKey: `ryot:${mediaType}:${tmdbId}${epSuffix}:${isoDate}:${idx}`,
        seasonNumber,
        episodeNumber,
      });
    }

    records.push({
      mediaType,
      tmdbId,
      title: entry.title?.trim() || `TMDB #${tmdbId}`,
      rating,
      notes,
      inWatchlist,
      collections: customCollections,
      watches,
    });
  }

  return { records, unsupportedCount };
}
