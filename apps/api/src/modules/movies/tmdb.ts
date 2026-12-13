import {
  type DiscoverMediaTypeFilter,
  type ExternalProviderAdapter,
  type MediaExtrasResponse,
  type MediaType,
  type MovieGenre,
  type MoviePersonCredit,
  type ProviderMediaDetails,
  type ProviderSearchQuery,
  type ProviderSearchResult,
  TMDB_ATTRIBUTION_TEXT,
  type TvShowCreator,
} from "@oryven/shared";
import { HTTPException } from "hono/http-exception";
import { resolveTmdbLanguage } from "./localization.ts";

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

export interface TmdbDiscoverPage {
  items: Array<{
    tmdbId: string;
    mediaType: "movie" | "tv_show";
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

export interface TmdbTvSeasonSummaryData {
  tmdbSeasonId: string;
  seasonNumber: number;
  name: string;
  overview: string | null;
  airDate: string | null;
  posterUrl: string | null;
  episodeCount: number;
}

export interface TmdbTvEpisodeData {
  tmdbEpisodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string | null;
  airDate: string | null;
  runtimeMinutes: number | null;
  stillUrl: string | null;
}

export interface TmdbTvSeasonData {
  tmdbId: string;
  tmdbSeasonId: string;
  seasonNumber: number;
  name: string;
  overview: string | null;
  airDate: string | null;
  posterUrl: string | null;
  episodes: TmdbTvEpisodeData[];
}

export interface TmdbTvShowData {
  tmdbId: string;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  firstAirDate: string | null;
  lastAirDate: string | null;
  numberOfSeasons: number | null;
  numberOfEpisodes: number | null;
  episodeRunTimeMinutes: number | null;
  tagline: string | null;
  status: string | null;
  inProduction: boolean;
  posterUrl: string | null;
  backdropUrl: string | null;
  voteAverage: number | null;
  networks: string[];
  genres: MovieGenre[];
  creators: Array<TvShowCreator & { externalId?: string }>;
  cast: Array<MoviePersonCredit & { externalId: string }>;
  seasons: TmdbTvSeasonSummaryData[];
}

export interface TmdbAdapterClient extends ExternalProviderAdapter {
  readonly isConfigured: boolean;
  readonly attribution: string;
  searchMovies(query: {
    query: string;
    page?: number;
    year?: number;
    language?: string;
  }): Promise<TmdbSearchPage>;
  getMovieDetails(tmdbId: string, language?: string): Promise<TmdbMovieData | null>;
  searchTvShows?(query: {
    query: string;
    page?: number;
    year?: number;
    language?: string;
  }): Promise<TmdbDiscoverPage>;
  searchMulti?(query: {
    query: string;
    page?: number;
    language?: string;
  }): Promise<TmdbDiscoverPage>;
  searchPersonCredits?(query: {
    query: string;
    type: DiscoverMediaTypeFilter;
    page?: number;
    year?: number;
  }): Promise<TmdbDiscoverPage>;
  getTrending?(query: {
    type: DiscoverMediaTypeFilter;
    page?: number;
    language?: string;
  }): Promise<TmdbDiscoverPage>;
  getTvShowDetails?(tmdbId: string, language?: string): Promise<TmdbTvShowData | null>;
  getTvSeasonDetails?(
    tmdbId: string,
    seasonNumber: number,
    language?: string,
  ): Promise<TmdbTvSeasonData | null>;
  getMediaExtras?(
    mediaType: "movie" | "tv_show",
    tmdbId: string,
    language?: string,
  ): Promise<MediaExtrasResponse>;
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
  media_type?: string;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  known_for_department?: string;
  known_for?: RawTmdbSearchItem[];
}

interface RawTmdbPersonCombinedCreditsResponse {
  cast?: RawTmdbSearchItem[];
  crew?: Array<RawTmdbSearchItem & { job?: string; department?: string }>;
}

interface RawTmdbTvResponse {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string | null;
  first_air_date?: string | null;
  last_air_date?: string | null;
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  episode_run_time?: number[];
  tagline?: string | null;
  status?: string | null;
  in_production?: boolean;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  networks?: Array<{ id: number; name: string }>;
  created_by?: Array<{ id: number; name: string; profile_path?: string | null }>;
  genres?: Array<{ id: number; name: string }>;
  seasons?: Array<{
    id: number;
    season_number: number;
    name?: string;
    overview?: string | null;
    air_date?: string | null;
    poster_path?: string | null;
    episode_count?: number | null;
  }>;
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string | null;
      profile_path?: string | null;
      order?: number;
    }>;
  };
}

interface RawTmdbTvSeasonResponse {
  id?: number;
  _id?: string;
  season_number?: number;
  name?: string;
  overview?: string | null;
  air_date?: string | null;
  poster_path?: string | null;
  episodes?: Array<{
    id: number;
    season_number?: number;
    episode_number: number;
    name?: string;
    overview?: string | null;
    air_date?: string | null;
    runtime?: number | null;
    still_path?: string | null;
  }>;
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
  readonly supportedMediaTypes: readonly MediaType[] = ["movie", "tv_show"];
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
      const retryAfter = response.headers.get("retry-after");
      const res = retryAfter
        ? new Response(null, { status: 429, headers: { "Retry-After": retryAfter } })
        : undefined;
      throw new HTTPException(429, {
        res,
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
    language?: string;
  }): Promise<TmdbSearchPage> {
    const lang = query.language ? resolveTmdbLanguage(query.language).language : undefined;
    const raw = await this.requestJson<RawTmdbSearchResponse>("/search/movie", {
      query: query.query,
      page: String(query.page ?? 1),
      year: query.year ? String(query.year) : undefined,
      language: lang,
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

  async getMovieDetails(tmdbId: string, language?: string): Promise<TmdbMovieData | null> {
    if (!/^\d+$/.test(tmdbId)) {
      throw new HTTPException(400, { message: "Invalid TMDB movie ID" });
    }

    const langOpts = language ? resolveTmdbLanguage(language) : null;
    const raw = await this.requestJson<RawTmdbMovieResponse>(`/movie/${tmdbId}`, {
      append_to_response: "credits",
      language: langOpts?.language,
      include_image_language: langOpts?.imageLanguage,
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

  async searchTvShows(query: {
    query: string;
    page?: number;
    year?: number;
    language?: string;
  }): Promise<TmdbDiscoverPage> {
    const lang = query.language ? resolveTmdbLanguage(query.language).language : undefined;
    const raw = await this.requestJson<RawTmdbSearchResponse>("/search/tv", {
      query: query.query,
      page: String(query.page ?? 1),
      first_air_date_year: query.year ? String(query.year) : undefined,
      language: lang,
      include_adult: "false",
    });

    if (!raw) {
      return { items: [], page: query.page ?? 1, totalPages: 0, totalResults: 0 };
    }

    const items = (raw.results ?? []).map((item) => ({
      tmdbId: String(item.id),
      mediaType: "tv_show" as const,
      title: item.name?.trim() || item.original_name?.trim() || "Untitled",
      originalTitle: item.original_name?.trim() || null,
      overview: item.overview?.trim() || null,
      releaseDate: item.first_air_date?.trim() || null,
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

  async searchMulti(query: {
    query: string;
    page?: number;
    language?: string;
  }): Promise<TmdbDiscoverPage> {
    const lang = query.language ? resolveTmdbLanguage(query.language).language : undefined;
    const raw = await this.requestJson<RawTmdbSearchResponse>("/search/multi", {
      query: query.query,
      page: String(query.page ?? 1),
      language: lang,
      include_adult: "false",
    });

    if (!raw) {
      return { items: [], page: query.page ?? 1, totalPages: 0, totalResults: 0 };
    }

    const items: TmdbDiscoverPage["items"] = [];
    const seen = new Set<string>();
    const pushItem = (rawItem: RawTmdbSearchItem) => {
      if (rawItem.media_type === "movie") {
        const key = `movie:${rawItem.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        items.push({
          tmdbId: String(rawItem.id),
          mediaType: "movie",
          title: rawItem.title?.trim() || rawItem.original_title?.trim() || "Untitled",
          originalTitle: rawItem.original_title?.trim() || null,
          overview: rawItem.overview?.trim() || null,
          releaseDate: rawItem.release_date?.trim() || null,
          posterUrl: this.buildImageUrl(rawItem.poster_path, "w500"),
          backdropUrl: this.buildImageUrl(rawItem.backdrop_path, "w1280"),
          voteAverage:
            typeof rawItem.vote_average === "number"
              ? Number(rawItem.vote_average.toFixed(1))
              : null,
        });
      } else if (rawItem.media_type === "tv") {
        const key = `tv_show:${rawItem.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        items.push({
          tmdbId: String(rawItem.id),
          mediaType: "tv_show",
          title: rawItem.name?.trim() || rawItem.original_name?.trim() || "Untitled",
          originalTitle: rawItem.original_name?.trim() || null,
          overview: rawItem.overview?.trim() || null,
          releaseDate: rawItem.first_air_date?.trim() || null,
          posterUrl: this.buildImageUrl(rawItem.poster_path, "w500"),
          backdropUrl: this.buildImageUrl(rawItem.backdrop_path, "w1280"),
          voteAverage:
            typeof rawItem.vote_average === "number"
              ? Number(rawItem.vote_average.toFixed(1))
              : null,
        });
      }
    };

    for (const item of raw.results ?? []) {
      if (item.media_type === "movie" || item.media_type === "tv") {
        pushItem(item);
      } else if (item.media_type === "person" && Array.isArray(item.known_for)) {
        for (const knownItem of item.known_for) {
          pushItem(knownItem);
        }
      }
    }

    return {
      items,
      page: raw.page ?? query.page ?? 1,
      totalPages: raw.total_pages ?? 0,
      totalResults: raw.total_results ?? items.length,
    };
  }

  async searchPersonCredits(query: {
    query: string;
    type: DiscoverMediaTypeFilter;
    page?: number;
    year?: number;
  }): Promise<TmdbDiscoverPage> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = 20;
    const rawPeople = await this.requestJson<RawTmdbSearchResponse>("/search/person", {
      query: query.query,
      page: "1",
      include_adult: "false",
    });

    const queryTokens = query.query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length >= 2);

    const matchedPeople = (rawPeople?.results ?? [])
      .filter((person) => {
        const name = (person.name ?? "").toLowerCase();
        if (!name || queryTokens.length === 0) return false;
        return queryTokens.every((token) => name.includes(token));
      })
      .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
      .slice(0, 2);

    if (matchedPeople.length === 0) {
      return { items: [], page, totalPages: 0, totalResults: 0 };
    }

    const creditResponses = await Promise.all(
      matchedPeople.map((person) =>
        this.requestJson<RawTmdbPersonCombinedCreditsResponse>(
          `/person/${person.id}/combined_credits`,
        ),
      ),
    );

    const deduped = new Map<string, { item: TmdbDiscoverPage["items"][number]; score: number }>();

    for (const credits of creditResponses) {
      if (!credits) continue;
      const allCredits: Array<RawTmdbSearchItem & { _boost: number }> = [
        ...(credits.crew ?? [])
          .filter(
            (c) =>
              c.job === "Director" ||
              c.job === "Creator" ||
              c.job === "Screenplay" ||
              c.job === "Writer" ||
              c.department === "Directing",
          )
          .map((c) => ({ ...c, _boost: c.job === "Director" || c.job === "Creator" ? 2.0 : 1.3 })),
        ...(credits.cast ?? []).map((c) => ({ ...c, _boost: 1.0 })),
      ];

      for (const rawItem of allCredits) {
        const isMovie = rawItem.media_type === "movie";
        const isTv = rawItem.media_type === "tv";
        if (!isMovie && !isTv) continue;
        if (query.type === "movie" && !isMovie) continue;
        if (query.type === "tv_show" && !isTv) continue;

        const releaseDate = isMovie
          ? rawItem.release_date?.trim() || null
          : rawItem.first_air_date?.trim() || null;

        if (query.year && (!releaseDate || !releaseDate.startsWith(String(query.year)))) {
          continue;
        }

        const mediaType = isMovie ? "movie" : "tv_show";
        const key = `${mediaType}:${rawItem.id}`;
        const score =
          ((rawItem.popularity ?? 0) + (rawItem.vote_count ?? 0) * 0.05) * rawItem._boost;

        const existing = deduped.get(key);
        if (existing && existing.score >= score) continue;

        deduped.set(key, {
          score,
          item: {
            tmdbId: String(rawItem.id),
            mediaType,
            title: isMovie
              ? rawItem.title?.trim() || rawItem.original_title?.trim() || "Untitled"
              : rawItem.name?.trim() || rawItem.original_name?.trim() || "Untitled",
            originalTitle: isMovie
              ? rawItem.original_title?.trim() || null
              : rawItem.original_name?.trim() || null,
            overview: rawItem.overview?.trim() || null,
            releaseDate,
            posterUrl: this.buildImageUrl(rawItem.poster_path, "w500"),
            backdropUrl: this.buildImageUrl(rawItem.backdrop_path, "w1280"),
            voteAverage:
              typeof rawItem.vote_average === "number"
                ? Number(rawItem.vote_average.toFixed(1))
                : null,
          },
        });
      }
    }

    const sorted = Array.from(deduped.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);

    const totalResults = sorted.length;
    const totalPages = totalResults === 0 ? 0 : Math.ceil(totalResults / pageSize);
    const start = (page - 1) * pageSize;

    return {
      items: sorted.slice(start, start + pageSize),
      page,
      totalPages,
      totalResults,
    };
  }

  async getTrending(query: {
    type: DiscoverMediaTypeFilter;
    page?: number;
    language?: string;
  }): Promise<TmdbDiscoverPage> {
    const lang = query.language ? resolveTmdbLanguage(query.language).language : undefined;
    const tmdbMediaSegment =
      query.type === "movie" ? "movie" : query.type === "tv_show" ? "tv" : "all";
    const raw = await this.requestJson<RawTmdbSearchResponse>(
      `/trending/${tmdbMediaSegment}/week`,
      {
        page: String(query.page ?? 1),
        language: lang,
      },
    );

    if (!raw) {
      return { items: [], page: query.page ?? 1, totalPages: 0, totalResults: 0 };
    }

    const items: TmdbDiscoverPage["items"] = [];
    for (const item of raw.results ?? []) {
      const resolvedType =
        query.type === "movie"
          ? "movie"
          : query.type === "tv_show"
            ? "tv_show"
            : item.media_type === "movie"
              ? "movie"
              : item.media_type === "tv"
                ? "tv_show"
                : null;
      if (!resolvedType) {
        continue;
      }
      if (resolvedType === "movie") {
        items.push({
          tmdbId: String(item.id),
          mediaType: "movie",
          title: item.title?.trim() || item.original_title?.trim() || "Untitled",
          originalTitle: item.original_title?.trim() || null,
          overview: item.overview?.trim() || null,
          releaseDate: item.release_date?.trim() || null,
          posterUrl: this.buildImageUrl(item.poster_path, "w500"),
          backdropUrl: this.buildImageUrl(item.backdrop_path, "w1280"),
          voteAverage:
            typeof item.vote_average === "number" ? Number(item.vote_average.toFixed(1)) : null,
        });
      } else {
        items.push({
          tmdbId: String(item.id),
          mediaType: "tv_show",
          title: item.name?.trim() || item.original_name?.trim() || "Untitled",
          originalTitle: item.original_name?.trim() || null,
          overview: item.overview?.trim() || null,
          releaseDate: item.first_air_date?.trim() || null,
          posterUrl: this.buildImageUrl(item.poster_path, "w500"),
          backdropUrl: this.buildImageUrl(item.backdrop_path, "w1280"),
          voteAverage:
            typeof item.vote_average === "number" ? Number(item.vote_average.toFixed(1)) : null,
        });
      }
    }

    return {
      items,
      page: raw.page ?? query.page ?? 1,
      totalPages: raw.total_pages ?? 0,
      totalResults: raw.total_results ?? items.length,
    };
  }

  async getTvShowDetails(tmdbId: string, language?: string): Promise<TmdbTvShowData | null> {
    if (!/^\d+$/.test(tmdbId)) {
      throw new HTTPException(400, { message: "Invalid TMDB TV show ID" });
    }

    const langOpts = language ? resolveTmdbLanguage(language) : null;
    const raw = await this.requestJson<RawTmdbTvResponse>(`/tv/${tmdbId}`, {
      append_to_response: "credits",
      language: langOpts?.language,
      include_image_language: langOpts?.imageLanguage,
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

    const creators: Array<TvShowCreator & { externalId?: string }> = (raw.created_by ?? [])
      .map((c) => ({
        externalId: String(c.id),
        name: c.name.trim(),
        profileUrl: this.buildImageUrl(c.profile_path, "w185"),
      }))
      .filter((c) => c.name.length > 0);

    const seasons: TmdbTvSeasonSummaryData[] = (raw.seasons ?? [])
      .filter((s) => typeof s.season_number === "number" && s.season_number >= 0)
      .map((s) => ({
        tmdbSeasonId: String(s.id),
        seasonNumber: s.season_number,
        name: s.name?.trim() || (s.season_number === 0 ? "Specials" : `Season ${s.season_number}`),
        overview: s.overview?.trim() || null,
        airDate: s.air_date?.trim() || null,
        posterUrl: this.buildImageUrl(s.poster_path, "w342"),
        episodeCount: typeof s.episode_count === "number" ? Math.max(0, s.episode_count) : 0,
      }))
      .sort((a, b) => a.seasonNumber - b.seasonNumber);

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

    const episodeRunTimeMinutes =
      Array.isArray(raw.episode_run_time) &&
      typeof raw.episode_run_time[0] === "number" &&
      raw.episode_run_time[0] > 0
        ? Math.round(raw.episode_run_time[0])
        : null;

    return {
      tmdbId: String(raw.id),
      title: raw.name?.trim() || raw.original_name?.trim() || "Untitled",
      originalTitle: raw.original_name?.trim() || null,
      overview: raw.overview?.trim() || null,
      firstAirDate: raw.first_air_date?.trim() || null,
      lastAirDate: raw.last_air_date?.trim() || null,
      numberOfSeasons: typeof raw.number_of_seasons === "number" ? raw.number_of_seasons : null,
      numberOfEpisodes: typeof raw.number_of_episodes === "number" ? raw.number_of_episodes : null,
      episodeRunTimeMinutes,
      tagline: raw.tagline?.trim() || null,
      status: raw.status?.trim() || null,
      inProduction: Boolean(raw.in_production),
      posterUrl: this.buildImageUrl(raw.poster_path, "w500"),
      backdropUrl: this.buildImageUrl(raw.backdrop_path, "w1280"),
      voteAverage:
        typeof raw.vote_average === "number" ? Number(raw.vote_average.toFixed(1)) : null,
      networks: (raw.networks ?? []).map((n) => n.name.trim()).filter(Boolean),
      genres,
      creators,
      cast,
      seasons,
    };
  }

  async getTvSeasonDetails(
    tmdbId: string,
    seasonNumber: number,
    language?: string,
  ): Promise<TmdbTvSeasonData | null> {
    if (!/^\d+$/.test(tmdbId) || !Number.isInteger(seasonNumber) || seasonNumber < 0) {
      throw new HTTPException(400, { message: "Invalid TMDB TV show or season identifier" });
    }

    const langOpts = language ? resolveTmdbLanguage(language) : null;
    const raw = await this.requestJson<RawTmdbTvSeasonResponse>(
      `/tv/${tmdbId}/season/${seasonNumber}`,
      langOpts
        ? { language: langOpts.language, include_image_language: langOpts.imageLanguage }
        : undefined,
    );
    if (!raw) {
      return null;
    }

    const resolvedSeasonNumber =
      typeof raw.season_number === "number" ? raw.season_number : seasonNumber;

    const episodes: TmdbTvEpisodeData[] = (raw.episodes ?? [])
      .filter((ep) => typeof ep.episode_number === "number" && ep.episode_number >= 1)
      .map((ep) => ({
        tmdbEpisodeId: String(ep.id),
        seasonNumber:
          typeof ep.season_number === "number" ? ep.season_number : resolvedSeasonNumber,
        episodeNumber: ep.episode_number,
        name: ep.name?.trim() || `Episode ${ep.episode_number}`,
        overview: ep.overview?.trim() || null,
        airDate: ep.air_date?.trim() || null,
        runtimeMinutes:
          typeof ep.runtime === "number" && ep.runtime > 0 ? Math.round(ep.runtime) : null,
        stillUrl: this.buildImageUrl(ep.still_path, "w300"),
      }))
      .sort((a, b) => a.episodeNumber - b.episodeNumber);

    return {
      tmdbId,
      tmdbSeasonId: String(raw.id ?? resolvedSeasonNumber),
      seasonNumber: resolvedSeasonNumber,
      name:
        raw.name?.trim() ||
        (resolvedSeasonNumber === 0 ? "Specials" : `Season ${resolvedSeasonNumber}`),
      overview: raw.overview?.trim() || null,
      airDate: raw.air_date?.trim() || null,
      posterUrl: this.buildImageUrl(raw.poster_path, "w342"),
      episodes,
    };
  }

  // Generic `ExternalProviderAdapter` compatibility methods
  async search(query: ProviderSearchQuery): Promise<ProviderSearchResult[]> {
    if (query.mediaType === "movie") {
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
    if (query.mediaType === "tv_show") {
      const page = await this.searchTvShows({
        query: query.query,
        page: query.page,
        year: query.year,
      });
      return page.items.map((item) => ({
        externalId: item.tmdbId,
        provider: this.providerId,
        mediaType: "tv_show",
        title: item.title,
        originalTitle: item.originalTitle ?? undefined,
        releaseDate: item.releaseDate ?? undefined,
        overview: item.overview ?? undefined,
        posterUrl: item.posterUrl ?? undefined,
      }));
    }
    return [];
  }

  async getMediaExtras(
    mediaType: "movie" | "tv_show",
    tmdbId: string,
    language?: string,
  ): Promise<MediaExtrasResponse> {
    if (!this.apiKey) {
      return {
        recommendations: [],
        posters: [],
        backdrops: [],
        attribution: this.attribution,
      };
    }

    const langOpts = language ? resolveTmdbLanguage(language) : null;
    const prefix = mediaType === "tv_show" ? "tv" : "movie";
    const [recRaw, imgRaw] = await Promise.all([
      this.requestJson<{ results?: RawTmdbSearchItem[] }>(`/${prefix}/${tmdbId}/recommendations`, {
        page: "1",
        language: langOpts?.language,
      }).catch(() => null),
      this.requestJson<{
        posters?: Array<{
          file_path?: string;
          width?: number;
          height?: number;
          aspect_ratio?: number;
        }>;
        backdrops?: Array<{
          file_path?: string;
          width?: number;
          height?: number;
          aspect_ratio?: number;
        }>;
      }>(
        `/${prefix}/${tmdbId}/images`,
        langOpts ? { include_image_language: langOpts.imageLanguage } : undefined,
      ).catch(() => null),
    ]);

    const recommendations = (recRaw?.results ?? []).slice(0, 12).map((item) => ({
      tmdbId: String(item.id),
      mediaType,
      title: (item.title ?? item.name ?? "Untitled").trim(),
      releaseDate: item.release_date || item.first_air_date || null,
      posterUrl: this.buildImageUrl(item.poster_path, "w342"),
      voteAverage:
        typeof item.vote_average === "number" ? Math.round(item.vote_average * 10) / 10 : null,
    }));

    const posters = (imgRaw?.posters ?? [])
      .filter((p) => Boolean(p.file_path))
      .slice(0, 12)
      .map((p) => ({
        url: this.buildImageUrl(p.file_path, "w500") ?? "",
        width: typeof p.width === "number" ? p.width : null,
        height: typeof p.height === "number" ? p.height : null,
        aspectRatio: typeof p.aspect_ratio === "number" ? p.aspect_ratio : null,
        kind: "poster" as const,
      }))
      .filter((p) => p.url.length > 0);

    const backdrops = (imgRaw?.backdrops ?? [])
      .filter((b) => Boolean(b.file_path))
      .slice(0, 12)
      .map((b) => ({
        url: this.buildImageUrl(b.file_path, "w1280") ?? "",
        width: typeof b.width === "number" ? b.width : null,
        height: typeof b.height === "number" ? b.height : null,
        aspectRatio: typeof b.aspect_ratio === "number" ? b.aspect_ratio : null,
        kind: "backdrop" as const,
      }))
      .filter((b) => b.url.length > 0);

    return {
      recommendations,
      posters,
      backdrops,
      attribution: this.attribution,
    };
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
