import {
  mediaActivity,
  mediaExternalIds,
  mediaItems,
  movieDetails,
  type OryvenDatabase,
  userMedia,
  withUserContext,
} from "@oryven/database";
import {
  type DiscoverMediaTypeFilter,
  type DiscoverSearchResponse,
  type MovieDetailResponse,
  type MovieGenre,
  type MoviePersonCredit,
  TMDB_ATTRIBUTION_TEXT,
  type TmdbMoviePreview,
  type TmdbSearchResponse,
  type TmdbTvShowPreview,
} from "@oryven/shared";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { toCatalogItemDto } from "../catalog/routes.ts";
import {
  findLocalExternalMap,
  loadCatalogRelations,
  mapUserMediaRowToEntry,
  upsertCatalogCredits,
  upsertCatalogGenres,
} from "./catalog-upsert.ts";
import {
  loadMediaLocalizationMap,
  normalizeLocaleCode,
  upsertMediaLocalization,
} from "./localization.ts";
import type { TmdbAdapterClient, TmdbMovieData } from "./tmdb.ts";

export class MoviesService {
  constructor(
    private readonly db: OryvenDatabase,
    private readonly tmdb: TmdbAdapterClient,
  ) {}

  async searchTmdbMovies(query: {
    q: string;
    page: number;
    year?: number;
    language?: string;
  }): Promise<TmdbSearchResponse> {
    const tmdbPage = await this.tmdb.searchMovies({
      query: query.q,
      page: query.page,
      year: query.year,
      language: query.language,
    });

    const localMap = await findLocalExternalMap(
      this.db,
      tmdbPage.items.map((item) => item.tmdbId),
      "movie",
    );

    return {
      items: tmdbPage.items.map((item) => ({
        ...item,
        localMediaItemId: localMap.get(item.tmdbId) ?? null,
      })),
      pagination: {
        page: tmdbPage.page,
        pageSize: 20,
        totalItems: tmdbPage.totalResults,
        totalPages: tmdbPage.totalPages,
      },
      attribution: this.tmdb.attribution,
    };
  }

  async searchDiscover(query: {
    q: string;
    type: DiscoverMediaTypeFilter;
    page: number;
    pageSize?: number;
    cursor?: string;
    year?: number;
    language?: string;
  }): Promise<DiscoverSearchResponse> {
    const pageSize = query.pageSize ?? 20;
    const [rawCursorPage, rawCursorOffset] = (query.cursor ?? "1:0").split(":");
    const cursorPage = Number(rawCursorPage ?? 1);
    const cursorOffset = Number(rawCursorOffset ?? 0);
    let sourcePage = Number.isInteger(cursorPage) && cursorPage > 0 ? cursorPage : 1;
    let sourceOffset = Number.isInteger(cursorOffset) && cursorOffset >= 0 ? cursorOffset : 0;
    let totalItems = 0;
    let sourceTotalPages = 0;
    let lastSourceLength = 0;
    let sourceExhausted = false;
    const items: DiscoverSearchResponse["items"] = [];

    if (!query.cursor && query.page > 1) {
      let remaining = (query.page - 1) * pageSize;
      while (remaining > 0 && sourcePage <= 500) {
        const source = await this.searchDiscoverSourcePage({ ...query, page: sourcePage });
        totalItems = source.pagination.totalItems;
        sourceTotalPages = source.pagination.totalPages;
        if (source.items.length === 0) {
          sourceExhausted = true;
          break;
        }
        if (remaining < source.items.length) {
          sourceOffset = remaining;
          remaining = 0;
          break;
        }
        remaining -= source.items.length;
        sourcePage += 1;
      }
    }

    while (items.length < pageSize && sourcePage <= 500) {
      const source = await this.searchDiscoverSourcePage({ ...query, page: sourcePage });
      totalItems = source.pagination.totalItems;
      sourceTotalPages = source.pagination.totalPages;
      lastSourceLength = source.items.length;
      sourceExhausted = source.items.length === 0;
      const take = source.items.slice(sourceOffset, sourceOffset + pageSize - items.length);
      items.push(...take);
      sourceOffset += take.length;

      if (items.length >= pageSize) break;
      if (source.items.length === 0 || sourcePage >= sourceTotalPages) break;
      sourcePage += 1;
      sourceOffset = 0;
    }

    const hasMore =
      !sourceExhausted &&
      sourcePage <= sourceTotalPages &&
      (sourceOffset < lastSourceLength || sourcePage < sourceTotalPages);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize,
        totalItems,
        totalPages: Math.min(1000, Math.ceil(totalItems / pageSize)),
      },
      attribution: this.tmdb.attribution,
      nextCursor: hasMore ? `${sourcePage}:${sourceOffset}` : null,
    };
  }

  private async searchDiscoverSourcePage(query: {
    q: string;
    type: DiscoverMediaTypeFilter;
    page: number;
    year?: number;
    language?: string;
  }): Promise<DiscoverSearchResponse> {
    const personCreditsPromise = this.tmdb.searchPersonCredits
      ? this.tmdb
          .searchPersonCredits({
            query: query.q,
            type: query.type,
            page: query.page,
            year: query.year,
          })
          .catch(() => ({ items: [], page: query.page, totalPages: 0, totalResults: 0 }))
      : Promise.resolve({ items: [], page: query.page, totalPages: 0, totalResults: 0 });

    const mergeWithPersonCredits = async (
      baseItems: DiscoverSearchResponse["items"],
      basePagination: DiscoverSearchResponse["pagination"],
    ): Promise<DiscoverSearchResponse> => {
      const personPage = await personCreditsPromise;
      if (personPage.totalResults === 0 && personPage.items.length === 0) {
        return {
          items: baseItems,
          pagination: basePagination,
          attribution: this.tmdb.attribution,
        };
      }

      const [localMovieMap, localTvMap] = await Promise.all([
        findLocalExternalMap(
          this.db,
          personPage.items.filter((i) => i.mediaType === "movie").map((i) => i.tmdbId),
          "movie",
        ),
        findLocalExternalMap(
          this.db,
          personPage.items.filter((i) => i.mediaType === "tv_show").map((i) => i.tmdbId),
          "tv",
        ),
      ]);

      const personItems: DiscoverSearchResponse["items"] = personPage.items.map((item) => ({
        ...item,
        localMediaItemId:
          item.mediaType === "movie"
            ? (localMovieMap.get(item.tmdbId) ?? null)
            : (localTvMap.get(item.tmdbId) ?? null),
      }));

      const qLower = query.q.trim().toLowerCase();
      const exactTitleMatches = baseItems.filter((i) => i.title.toLowerCase().includes(qLower));
      const otherTitleMatches = baseItems.filter((i) => !i.title.toLowerCase().includes(qLower));

      const seen = new Set<string>();
      const merged: DiscoverSearchResponse["items"] = [];
      for (const item of [...exactTitleMatches, ...personItems, ...otherTitleMatches]) {
        const key = `${item.mediaType}:${item.tmdbId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }

      return {
        items: merged,
        pagination: {
          page: query.page,
          pageSize: basePagination.pageSize,
          totalItems: Math.max(basePagination.totalItems, personPage.totalResults, merged.length),
          totalPages: Math.max(
            basePagination.totalPages,
            personPage.totalPages,
            merged.length > 0 ? 1 : 0,
          ),
        },
        attribution: this.tmdb.attribution,
      };
    };

    if (query.type === "movie") {
      const movies = await this.searchTmdbMovies({
        q: query.q,
        page: query.page,
        year: query.year,
        language: query.language,
      });
      return mergeWithPersonCredits(
        movies.items.map((item) => ({
          ...item,
          mediaType: "movie" as const,
        })),
        movies.pagination,
      );
    }

    if (query.type === "tv_show") {
      if (!this.tmdb.searchTvShows) {
        throw new HTTPException(503, {
          message: "TV show discovery is not supported by the active metadata adapter",
        });
      }
      const tvPage = await this.tmdb.searchTvShows({
        query: query.q,
        page: query.page,
        year: query.year,
        language: query.language,
      });
      const localTvMap = await findLocalExternalMap(
        this.db,
        tvPage.items.map((item) => item.tmdbId),
        "tv",
      );
      return mergeWithPersonCredits(
        tvPage.items.map((item) => ({
          ...item,
          localMediaItemId: localTvMap.get(item.tmdbId) ?? null,
        })),
        {
          page: tvPage.page,
          pageSize: 20,
          totalItems: tvPage.totalResults,
          totalPages: tvPage.totalPages,
        },
      );
    }

    // Unified search ("all")
    if (this.tmdb.searchTvShows) {
      const [moviePage, tvPage] = await Promise.all([
        this.tmdb.searchMovies({
          query: query.q,
          page: query.page,
          year: query.year,
          language: query.language,
        }),
        this.tmdb.searchTvShows({
          query: query.q,
          page: query.page,
          year: query.year,
          language: query.language,
        }),
      ]);
      const [localMovieMap, localTvMap] = await Promise.all([
        findLocalExternalMap(
          this.db,
          moviePage.items.map((m) => m.tmdbId),
          "movie",
        ),
        findLocalExternalMap(
          this.db,
          tvPage.items.map((t) => t.tmdbId),
          "tv",
        ),
      ]);
      const merged = [
        ...moviePage.items.map((m) => ({
          ...m,
          mediaType: "movie" as const,
          localMediaItemId: localMovieMap.get(m.tmdbId) ?? null,
        })),
        ...tvPage.items.map((t) => ({
          ...t,
          localMediaItemId: localTvMap.get(t.tmdbId) ?? null,
        })),
      ].sort((a, b) => (b.voteAverage ?? -1) - (a.voteAverage ?? -1));

      return mergeWithPersonCredits(merged, {
        page: query.page,
        pageSize: 40,
        totalItems: moviePage.totalResults + tvPage.totalResults,
        totalPages: Math.max(moviePage.totalPages, tvPage.totalPages),
      });
    }

    if (this.tmdb.searchMulti) {
      const multiPage = await this.tmdb.searchMulti({
        query: query.q,
        page: query.page,
        language: query.language,
      });
      const [localMovieMap, localTvMap] = await Promise.all([
        findLocalExternalMap(
          this.db,
          multiPage.items.filter((i) => i.mediaType === "movie").map((i) => i.tmdbId),
          "movie",
        ),
        findLocalExternalMap(
          this.db,
          multiPage.items.filter((i) => i.mediaType === "tv_show").map((i) => i.tmdbId),
          "tv",
        ),
      ]);

      return mergeWithPersonCredits(
        multiPage.items.map((item) => ({
          ...item,
          localMediaItemId:
            item.mediaType === "movie"
              ? (localMovieMap.get(item.tmdbId) ?? null)
              : (localTvMap.get(item.tmdbId) ?? null),
        })),
        {
          page: multiPage.page,
          pageSize: 20,
          totalItems: multiPage.totalResults,
          totalPages: multiPage.totalPages,
        },
      );
    }

    // Fallback if adapter only supports movies
    const fallback = await this.searchTmdbMovies({
      q: query.q,
      page: query.page,
      year: query.year,
    });
    return mergeWithPersonCredits(
      fallback.items.map((item) => ({ ...item, mediaType: "movie" as const })),
      fallback.pagination,
    );
  }

  async getTrendingDiscover(query: {
    type: DiscoverMediaTypeFilter;
    page: number;
    pageSize?: number;
    cursor?: string;
    language?: string;
  }): Promise<DiscoverSearchResponse> {
    const pageSize = query.pageSize ?? 20;
    const [rawCursorPage, rawCursorOffset] = (query.cursor ?? "1:0").split(":");
    const cursorPage = Number(rawCursorPage ?? 1);
    const cursorOffset = Number(rawCursorOffset ?? 0);
    let sourcePage = Number.isInteger(cursorPage) && cursorPage > 0 ? cursorPage : 1;
    let sourceOffset = Number.isInteger(cursorOffset) && cursorOffset >= 0 ? cursorOffset : 0;
    let totalItems = 0;
    let sourceTotalPages = 0;
    let lastSourceLength = 0;
    let sourceExhausted = false;
    const items: DiscoverSearchResponse["items"] = [];

    const getTrending = this.tmdb.getTrending;
    if (!getTrending) {
      return {
        items: [],
        pagination: { page: query.page, pageSize, totalItems: 0, totalPages: 0 },
        attribution: this.tmdb.attribution,
        nextCursor: null,
      };
    }

    const fetchTrendingSource = async (page: number) => {
      if (query.type !== "all") {
        return getTrending.call(this.tmdb, {
          type: query.type,
          page,
          language: query.language,
        });
      }
      const [movies, shows] = await Promise.all([
        getTrending.call(this.tmdb, { type: "movie", page, language: query.language }),
        getTrending.call(this.tmdb, { type: "tv_show", page, language: query.language }),
      ]);
      return {
        items: [...movies.items, ...shows.items].sort(
          (a, b) => (b.voteAverage ?? -1) - (a.voteAverage ?? -1),
        ),
        totalResults: movies.totalResults + shows.totalResults,
        totalPages: Math.max(movies.totalPages, shows.totalPages),
      };
    };

    if (!query.cursor && query.page > 1) {
      let remaining = (query.page - 1) * pageSize;
      while (remaining > 0 && sourcePage <= 500) {
        const source = await fetchTrendingSource(sourcePage);
        totalItems = source.totalResults;
        sourceTotalPages = source.totalPages;
        if (source.items.length === 0) {
          sourceExhausted = true;
          break;
        }
        if (remaining < source.items.length) {
          sourceOffset = remaining;
          remaining = 0;
          break;
        }
        remaining -= source.items.length;
        sourcePage += 1;
      }
    }

    while (items.length < pageSize && sourcePage <= 500) {
      const source = await fetchTrendingSource(sourcePage);
      totalItems = source.totalResults;
      sourceTotalPages = source.totalPages;
      lastSourceLength = source.items.length;
      sourceExhausted = source.items.length === 0;
      const [localMovieMap, localTvMap] = await Promise.all([
        findLocalExternalMap(
          this.db,
          source.items.filter((i) => i.mediaType === "movie").map((i) => i.tmdbId),
          "movie",
        ),
        findLocalExternalMap(
          this.db,
          source.items.filter((i) => i.mediaType === "tv_show").map((i) => i.tmdbId),
          "tv",
        ),
      ]);
      const localizedItems = source.items.map((item) => ({
        ...item,
        localMediaItemId:
          item.mediaType === "movie"
            ? (localMovieMap.get(item.tmdbId) ?? null)
            : (localTvMap.get(item.tmdbId) ?? null),
      }));
      const take = localizedItems.slice(sourceOffset, sourceOffset + pageSize - items.length);
      items.push(...take);
      sourceOffset += take.length;

      if (items.length >= pageSize) break;
      if (source.items.length === 0 || sourcePage >= sourceTotalPages) break;
      sourcePage += 1;
      sourceOffset = 0;
    }

    const hasMore =
      !sourceExhausted &&
      sourcePage <= sourceTotalPages &&
      (sourceOffset < lastSourceLength || sourcePage < sourceTotalPages);

    return {
      items,
      pagination: {
        page: query.page,
        pageSize,
        totalItems,
        totalPages: Math.min(1000, Math.ceil(totalItems / pageSize)),
      },
      attribution: this.tmdb.attribution,
      nextCursor: hasMore ? `${sourcePage}:${sourceOffset}` : null,
    };
  }

  async getTvShowPreview(tmdbId: string, language?: string): Promise<TmdbTvShowPreview> {
    if (!this.tmdb.getTvShowDetails) {
      throw new HTTPException(503, {
        message: "TV show preview is not supported by the active metadata adapter",
      });
    }
    const details = await this.tmdb.getTvShowDetails(tmdbId, language);
    if (!details) {
      throw new HTTPException(404, { message: `TV show with TMDB ID ${tmdbId} was not found` });
    }
    const localMap = await findLocalExternalMap(this.db, [details.tmdbId], "tv");
    return {
      ...details,
      localMediaItemId: localMap.get(details.tmdbId) ?? null,
      attribution: this.tmdb.attribution,
    };
  }

  async getTmdbPreview(tmdbId: string, language?: string): Promise<TmdbMoviePreview> {
    const details = await this.tmdb.getMovieDetails(tmdbId, language);
    if (!details) {
      throw new HTTPException(404, { message: `Movie with TMDB ID ${tmdbId} was not found` });
    }

    const existing = await this.db
      .select({ mediaItemId: mediaExternalIds.mediaItemId })
      .from(mediaExternalIds)
      .where(
        and(
          eq(mediaExternalIds.provider, "tmdb"),
          eq(mediaExternalIds.namespace, "movie"),
          eq(mediaExternalIds.externalId, details.tmdbId),
        ),
      )
      .limit(1);

    return {
      ...details,
      localMediaItemId: existing[0]?.mediaItemId ?? null,
      attribution: this.tmdb.attribution,
    };
  }

  async importTmdbMovie(
    tmdbId: string,
    userId: string,
    locale?: string,
  ): Promise<MovieDetailResponse> {
    const data = await this.tmdb.getMovieDetails(tmdbId, "en");
    if (!data) {
      throw new HTTPException(404, { message: `Movie with TMDB ID ${tmdbId} was not found` });
    }

    const mediaItemId = await this.upsertTmdbMovie(data);
    const normalizedLocale = normalizeLocaleCode(locale);
    if (normalizedLocale !== "en") {
      const localized = await this.tmdb.getMovieDetails(tmdbId, normalizedLocale).catch(() => null);
      if (localized) {
        await upsertMediaLocalization(this.db, mediaItemId, normalizedLocale, {
          title: localized.title,
          overview: localized.overview,
          tagline: localized.tagline,
          posterUrl: localized.posterUrl,
          backdropUrl: localized.backdropUrl,
        });
      }
    }
    const detail = await this.getLocalMovieDetails(mediaItemId, userId, normalizedLocale);
    if (!detail) {
      throw new Error("Imported movie could not be loaded");
    }
    return detail;
  }

  private async upsertTmdbMovie(data: TmdbMovieData): Promise<string> {
    return this.db.transaction(async (tx) => {
      // Prevent concurrent duplicate imports of the same TMDB movie ID.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`tmdb:movie:${data.tmdbId}`}))`);

      const existing = await tx
        .select({ mediaItemId: mediaExternalIds.mediaItemId })
        .from(mediaExternalIds)
        .where(
          and(
            eq(mediaExternalIds.provider, "tmdb"),
            eq(mediaExternalIds.namespace, "movie"),
            eq(mediaExternalIds.externalId, data.tmdbId),
          ),
        )
        .limit(1);

      let mediaItemId = existing[0]?.mediaItemId;

      if (!mediaItemId) {
        const inserted = await tx
          .insert(mediaItems)
          .values({
            mediaType: "movie",
            title: data.title,
            originalTitle: data.originalTitle,
            overview: data.overview,
            releaseDate: data.releaseDate,
            posterUrl: data.posterUrl,
            backdropUrl: data.backdropUrl,
          })
          .returning({ id: mediaItems.id });

        mediaItemId = inserted[0]?.id;
        if (!mediaItemId) {
          throw new Error("Failed to insert movie catalog record");
        }

        await tx
          .insert(mediaExternalIds)
          .values({
            mediaItemId,
            provider: "tmdb",
            namespace: "movie",
            externalId: data.tmdbId,
          })
          .onConflictDoNothing();
      } else {
        await tx
          .update(mediaItems)
          .set({
            title: data.title,
            originalTitle: data.originalTitle,
            overview: data.overview,
            releaseDate: data.releaseDate,
            posterUrl: data.posterUrl,
            backdropUrl: data.backdropUrl,
            updatedAt: new Date(),
          })
          .where(eq(mediaItems.id, mediaItemId));
      }

      if (data.imdbId) {
        await tx
          .insert(mediaExternalIds)
          .values({
            mediaItemId,
            provider: "imdb",
            namespace: "title",
            externalId: data.imdbId,
          })
          .onConflictDoNothing();
      }

      await tx
        .insert(movieDetails)
        .values({
          mediaItemId,
          runtimeMinutes: data.runtimeMinutes,
          tagline: data.tagline,
          status: data.status,
          imdbId: data.imdbId,
        })
        .onConflictDoUpdate({
          target: movieDetails.mediaItemId,
          set: {
            runtimeMinutes: data.runtimeMinutes,
            tagline: data.tagline,
            status: data.status,
            imdbId: data.imdbId,
            updatedAt: new Date(),
          },
        });

      await upsertCatalogGenres(tx, mediaItemId, data.genres);
      await upsertCatalogCredits(tx, mediaItemId, [...data.directors, ...data.cast]);

      return mediaItemId;
    });
  }

  async getLocalMovieDetails(
    mediaItemId: string,
    userId: string,
    locale?: string,
  ): Promise<MovieDetailResponse | null> {
    const itemRows = await this.db
      .select()
      .from(mediaItems)
      .where(and(eq(mediaItems.id, mediaItemId), eq(mediaItems.mediaType, "movie")))
      .limit(1);

    const item = itemRows[0];
    if (!item) {
      return null;
    }

    const [{ extRows, genreRows, creditRows }, movieRows] = await Promise.all([
      loadCatalogRelations(this.db, item.id),
      this.db.select().from(movieDetails).where(eq(movieDetails.mediaItemId, item.id)).limit(1),
    ]);

    const normalizedLocale = normalizeLocaleCode(locale);
    let localized = (await loadMediaLocalizationMap(this.db, [item.id], normalizedLocale)).get(
      item.id,
    );
    if (!localized && normalizedLocale !== "en" && this.tmdb.isConfigured) {
      const tmdbExt = extRows.find((e) => e.provider === "tmdb" && e.namespace === "movie");
      if (tmdbExt) {
        const fetched = await this.tmdb
          .getMovieDetails(tmdbExt.externalId, normalizedLocale)
          .catch(() => null);
        if (fetched) {
          localized = {
            title: fetched.title,
            overview: fetched.overview,
            tagline: fetched.tagline,
            posterUrl: fetched.posterUrl,
            backdropUrl: fetched.backdropUrl,
          };
          await upsertMediaLocalization(this.db, item.id, normalizedLocale, localized).catch(
            () => undefined,
          );
        }
      }
    }

    const effectiveItem = localized
      ? {
          ...item,
          title: localized.title,
          overview: localized.overview ?? item.overview,
          posterUrl: localized.posterUrl ?? item.posterUrl,
          backdropUrl: localized.backdropUrl ?? item.backdropUrl,
        }
      : item;
    const effectiveMovieDetails =
      movieRows[0] && localized?.tagline
        ? { ...movieRows[0], tagline: localized.tagline }
        : (movieRows[0] ?? null);

    const userScoped = await withUserContext(this.db, userId, async (tx) => {
      const [libraryRows, watchCountRows, activityRows] = await Promise.all([
        tx
          .select()
          .from(userMedia)
          .where(and(eq(userMedia.userId, userId), eq(userMedia.mediaItemId, item.id)))
          .limit(1),
        tx
          .select({ value: count() })
          .from(mediaActivity)
          .where(and(eq(mediaActivity.userId, userId), eq(mediaActivity.mediaItemId, item.id))),
        tx
          .select()
          .from(mediaActivity)
          .where(and(eq(mediaActivity.userId, userId), eq(mediaActivity.mediaItemId, item.id)))
          .orderBy(desc(mediaActivity.watchedAt), desc(mediaActivity.createdAt))
          .limit(20),
      ]);

      return {
        libraryRow: libraryRows[0] ?? null,
        watchCount: Number(watchCountRows[0]?.value ?? 0),
        activities: activityRows,
      };
    });

    const directors: MoviePersonCredit[] = creditRows
      .filter((c) => c.role === "director")
      .map((c) => ({
        id: c.id,
        name: c.name,
        role: "director",
        characterName: null,
        profileUrl: c.profileUrl,
        orderIndex: c.orderIndex,
      }));

    const cast: MoviePersonCredit[] = creditRows
      .filter((c) => c.role === "cast")
      .map((c) => ({
        id: c.id,
        name: c.name,
        role: "cast",
        characterName: c.characterName,
        profileUrl: c.profileUrl,
        orderIndex: c.orderIndex,
      }));

    const genres: MovieGenre[] = genreRows.map((g) => ({ slug: g.slug, name: g.name }));

    const lib = userScoped.libraryRow;

    return {
      item: toCatalogItemDto(effectiveItem, extRows, effectiveMovieDetails),
      genres,
      directors,
      cast,
      libraryEntry: lib ? mapUserMediaRowToEntry(lib) : null,
      watchCount: userScoped.watchCount,
      recentActivities: userScoped.activities.map((act) => ({
        id: act.id,
        watchedAt: act.watchedAt ? act.watchedAt.toISOString() : null,
        watchedTimeKnown: act.watchedTimeKnown ?? true,
        isRewatch: act.isRewatch,
        notes: act.notes,
        createdAt: act.createdAt.toISOString(),
      })),
      attribution: TMDB_ATTRIBUTION_TEXT,
    };
  }
}
