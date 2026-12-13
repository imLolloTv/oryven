import { z } from "zod";

export const ACTIVE_MEDIA_TYPES = ["movie", "tv_show"] as const;

export const ALL_MEDIA_TYPES = [
  "movie",
  "tv_show",
  "anime",
  "manga",
  "book",
  "audiobook",
  "game",
  "music",
  "podcast",
] as const;

export const mediaTypeSchema = z.enum(ALL_MEDIA_TYPES);
export type MediaType = z.infer<typeof mediaTypeSchema>;

export const libraryStatusSchema = z.enum([
  "planned",
  "in_progress",
  "completed",
  "paused",
  "dropped",
]);
export type LibraryStatus = z.infer<typeof libraryStatusSchema>;

/**
 * Returns true if a YYYY-MM-DD (or ISO) date string is strictly in the future
 * relative to today (UTC date). Returns false for null, empty, or invalid dates
 * so unknown release/air dates are never falsely classified as upcoming.
 */
export function isDateInFuture(dateStr: string | null | undefined, todayIso?: string): boolean {
  if (!dateStr) return false;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(dateStr.trim());
  if (!match?.[1]) return false;
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  return match[1] > today;
}

export interface ProviderSearchQuery {
  query: string;
  mediaType: MediaType;
  page?: number;
  year?: number;
  language?: string;
}

export interface ProviderSearchResult {
  externalId: string;
  provider: string;
  mediaType: MediaType;
  title: string;
  originalTitle?: string;
  releaseDate?: string;
  overview?: string;
  posterUrl?: string;
}

export interface ProviderMediaDetails extends ProviderSearchResult {
  backdropUrl?: string;
  runtimeMinutes?: number;
  genres: string[];
  externalIds: Record<string, string>;
}

/**
 * Contract for metadata/content provider adapters (TMDB, IGDB, AniList, Open Library, Trakt, Jellyfin).
 * Concrete implementations are introduced starting in Milestone 2.
 */
export interface ExternalProviderAdapter {
  readonly providerId: string;
  readonly supportedMediaTypes: readonly MediaType[];
  search(query: ProviderSearchQuery): Promise<ProviderSearchResult[]>;
  getDetails(externalId: string, mediaType: MediaType): Promise<ProviderMediaDetails | null>;
}

export interface ImportItemIssue {
  recordIndex: number;
  externalRef?: string;
  code: string;
  message: string;
  recoverable: boolean;
}

export interface ImportDryRunReport {
  sourceName: string;
  sourceVersion?: string;
  detectedItems: number;
  detectedActivities: number;
  detectedCollections: number;
  unsupportedEntities: string[];
  issues: ImportItemIssue[];
}

export interface ImportExecutionResult {
  jobId: string;
  status: "completed" | "partial" | "failed";
  processedCount: number;
  skippedDuplicates: number;
  errorCount: number;
  issues: ImportItemIssue[];
}

/**
 * Architectural contract for external library importer plugins.
 */
export interface MediaImporter<TSourceInput = unknown> {
  readonly sourceId: string;
  dryRun(input: TSourceInput): Promise<ImportDryRunReport>;
  execute(
    input: TSourceInput,
    options: { userId: string; idempotencyKey: string; resumeFromCheckpoint?: string },
  ): Promise<ImportExecutionResult>;
}
