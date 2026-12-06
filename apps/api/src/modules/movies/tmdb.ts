import {
  type ExternalProviderAdapter,
  type MediaType,
  type MovieGenre,
  type MoviePersonCredit,
  type ProviderMediaDetails,
  type ProviderSearchQuery,
  type ProviderSearchResult,
  TMDB_ATTRIBUTION_TEXT,
} from "@oryven/shared";
import { HTTPException } from "hono/http-exception";

export interface TmdbSearchPage {
  items: Array<{
    tmdbId: string;
    title: string;
    originalTitle: string | null;
    overview: string | null;
    releaseDate: string | null;
    posterUrl: string | null;
    backdropUrl: string | null;
    voteAverage: number | null;
  }>;
  page: number;
  totalPages: number;
  totalResults: number;
}

export interface TmdbMovieData {
  tmdbId: string;
  imdbId: string | null;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  releaseDate: string | null;
  runtimeMinutes: number | null;
  tagline: string | null;
  status: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: MovieGenre[];
  directors: Array<MoviePersonCredit & { externalId: string }>;
  cast: Array<MoviePersonCredit & { externalId: string }>;
}

export interface TmdbAdapterClient extends ExternalProviderAdapter {
  readonly isConfigured: boolean;
  readonly attribution: string;
  searchMovies(query: { query: string; page?: number; year?: number }): Promise<TmdbSearchPage>;
  getMovieDetails(tmdbId: string): Promise<TmdbMovieData | null>;
}

export interface TmdbProviderOptions {
  apiKey?: string;
  apiBaseUrl?: string;
  imageBaseUrl?: string;
  timeoutMs?: number;
  fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
}

interface RawTmdbSearchItem {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
}

interface RawTmdbSearchResponse {
  page?: number;
  total_pages?: number;
  total_results?: number;
  results?: RawTmdbSearchItem[];
}

interface RawTmdbMovieResponse {
  id: number;
  imdb_id?: string | null;
  title?: string;
  original_title?: string;
  overview?: string | null;
  release_date?: string | null;
  runtime?: number | null;
  tagline?: string | null;
  status?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genres?: Array<{ id: number; name: string }>;
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string | null;
      profile_path?: string | null;
      order?: number;
    }>;
    crew?: Array<{
      id: number;
      name: string;
      job?: string;
      profile_path?: string | null;
    }>;
  };
}

function slugifyGenre(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * TMDB metadata adapter implementing `ExternalProviderAdapter` for movies.
 * Supports both TMDB v4 Read Access Tokens (Bearer) and v3 API keys (query parameter).
 */
export class TmdbProviderAdapter implements TmdbAdapterClient {
  readonly providerId = "tmdb";
  readonly supportedMediaTypes: readonly MediaType[] = ["movie"];
  readonly attribution = TMDB_ATTRIBUTION_TEXT;

  private readonly apiKey?: string;
  private readonly apiBaseUrl: string;
  private readonly imageBaseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>;

  constructor(options: TmdbProviderOptions = {}) {
    this.apiKey = options.apiKey?.trim() || undefined;
    this.apiBaseUrl = (options.apiBaseUrl ?? "https://api.themoviedb.org/3").replace(/\/+$/, "");
    this.imageBaseUrl = (options.imageBaseUrl ?? "https://image.tmdb.org/t/p").replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  get isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  private buildImageUrl(path: string | null | undefined, size: string): string | null {
    if (!path) {
      return null;
    }
    const normalized = path.startsWith("/") ? path : `/${path}`;
    return `${this.imageBaseUrl}/${size}${normalized}`;
  }

  private async requestJson<T>(
    path: string,
    params?: Record<string, string | undefined>,
  ): Promise<T | null> {
    if (!this.apiKey) {
      throw new HTTPException(503, {
        message: "TMDB metadata provider is not configured (TMDB_API_KEY is missing)",
      });
    }

    const url = new URL(`${this.apiBaseUrl}${path}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value.length > 0) {
          url.searchParams.set(key, value);
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    // v4 Read Access Tokens are JWT-like strings (> 45 chars or containing '.')
    if (this.apiKey.includes(".") || this.apiKey.length > 45) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    } else {
      url.searchParams.set("api_key", this.apiKey);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url.toString(), {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new HTTPException(503, {
        message:
          err instanceof Error && err.name === "TimeoutError"
            ? "TMDB request timed out"
            : "Failed to reach TMDB metadata service",
      });
    }

    if (response.status === 404) {
      return null;
    }

    if (response.status === 429) {
      throw new HTTPException(429, {
        message: "TMDB rate limit exceeded. Please wait a moment and try again.",
      });
    }

    if (response.status === 401 || response.status === 403) {
      throw new HTTPException(503, {
        message: "TMDB authentication failed. Verify TMDB_API_KEY configuration.",
      });
    }

    if (!response.ok) {
      throw new HTTPException(503, {
        message: `TMDB returned unexpected upstream status ${response.status}`,
      });
    }

    return (await response.json()) as T;
  }

  async searchMovies(query: {
    query: string;
    page?: number;
    year?: number;
  }): Promise<TmdbSearchPage> {
    const raw = await this.requestJson<RawTmdbSearchResponse>("/search/movie", {
      query: query.query,
      page: String(query.page ?? 1),
      year: query.year ? String(query.year) : undefined,
      include_adult: "false",
    });

    if (!raw) {
      return { items: [], page: query.page ?? 1, totalPages: 0, totalResults: 0 };
    }

    const items = (raw.results ?? []).map((item) => ({
      tmdbId: String(item.id),
      title: item.title?.trim() || item.original_title?.trim() || "Untitled",
      originalTitle: item.original_title?.trim() || null,
      overview: item.overview?.trim() || null,
      releaseDate: item.release_date?.trim() || null,
      posterUrl: this.buildImageUrl(item.poster_path, "w500"),
      backdropUrl: this.buildImageUrl(item.backdrop_path, "w1280"),
      voteAverage:
        typeof item.vote_average === "number" ? Number(item.vote_average.toFixed(1)) : null,
    }));

    return {
      items,
      page: raw.page ?? query.page ?? 1,
      totalPages: raw.total_pages ?? 0,
      totalResults: raw.total_results ?? items.length,
    };
  }

  async getMovieDetails(tmdbId: string): Promise<TmdbMovieData | null> {
    if (!/^\d+$/.test(tmdbId)) {
      throw new HTTPException(400, { message: "Invalid TMDB movie ID" });
    }

    const raw = await this.requestJson<RawTmdbMovieResponse>(`/movie/${tmdbId}`, {
      append_to_response: "credits",
    });

    if (!raw) {
      return null;
    }

    const genres: MovieGenre[] = (raw.genres ?? [])
      .map((g) => ({
        slug: slugifyGenre(g.name) || String(g.id),
        name: g.name.trim(),
      }))
      .filter((g) => g.name.length > 0);

    const seenDirectors = new Set<string>();
    const directors: Array<MoviePersonCredit & { externalId: string }> = [];
    for (const member of raw.credits?.crew ?? []) {
      if (member.job !== "Director") {
        continue;
      }
      const extId = String(member.id);
      if (seenDirectors.has(extId)) {
        continue;
      }
      seenDirectors.add(extId);
      directors.push({
        externalId: extId,
        name: member.name.trim(),
        role: "director",
        characterName: null,
        profileUrl: this.buildImageUrl(member.profile_path, "w185"),
        orderIndex: directors.length,
      });
    }

    const cast: Array<MoviePersonCredit & { externalId: string }> = (raw.credits?.cast ?? [])
      .slice(0, 15)
      .map((member, idx) => ({
        externalId: String(member.id),
        name: member.name.trim(),
        role: "cast" as const,
        characterName: member.character?.trim() || null,
        profileUrl: this.buildImageUrl(member.profile_path, "w185"),
        orderIndex: typeof member.order === "number" ? member.order : idx,
      }));

    return {
      tmdbId: String(raw.id),
      imdbId: raw.imdb_id?.trim() || null,
      title: raw.title?.trim() || raw.original_title?.trim() || "Untitled",
      originalTitle: raw.original_title?.trim() || null,
      overview: raw.overview?.trim() || null,
      releaseDate: raw.release_date?.trim() || null,
      runtimeMinutes:
        typeof raw.runtime === "number" && raw.runtime > 0 ? Math.round(raw.runtime) : null,
      tagline: raw.tagline?.trim() || null,
      status: raw.status?.trim() || null,
      posterUrl: this.buildImageUrl(raw.poster_path, "w500"),
      backdropUrl: this.buildImageUrl(raw.backdrop_path, "w1280"),
      genres,
      directors,
      cast,
    };
  }

  // Generic `ExternalProviderAdapter` compatibility methods
  async search(query: ProviderSearchQuery): Promise<ProviderSearchResult[]> {
    if (query.mediaType !== "movie") {
      return [];
    }
    const page = await this.searchMovies({
      query: query.query,
      page: query.page,
      year: query.year,
    });
    return page.items.map((item) => ({
      externalId: item.tmdbId,
      provider: this.providerId,
      mediaType: "movie",
      title: item.title,
      originalTitle: item.originalTitle ?? undefined,
      releaseDate: item.releaseDate ?? undefined,
      overview: item.overview ?? undefined,
      posterUrl: item.posterUrl ?? undefined,
    }));
  }

  async getDetails(externalId: string, mediaType: MediaType): Promise<ProviderMediaDetails | null> {
    if (mediaType !== "movie") {
      return null;
    }
    const details = await this.getMovieDetails(externalId);
    if (!details) {
      return null;
    }
    return {
      externalId: details.tmdbId,
      provider: this.providerId,
      mediaType: "movie",
      title: details.title,
      originalTitle: details.originalTitle ?? undefined,
      releaseDate: details.releaseDate ?? undefined,
      overview: details.overview ?? undefined,
      posterUrl: details.posterUrl ?? undefined,
      backdropUrl: details.backdropUrl ?? undefined,
      runtimeMinutes: details.runtimeMinutes ?? undefined,
      genres: details.genres.map((g) => g.name),
      externalIds: {
        tmdb: details.tmdbId,
        ...(details.imdbId ? { imdb: details.imdbId } : {}),
      },
    };
  }
}
