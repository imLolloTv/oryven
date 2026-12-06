import {
  type OryvenDatabase,
  mediaActivity,
  mediaCredits,
  mediaExternalIds,
  mediaGenres,
  mediaItemGenres,
  mediaItems,
  mediaPeople,
  movieDetails,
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
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { toCatalogItemDto } from "../catalog/routes.ts";
import type { TmdbAdapterClient, TmdbMovieData } from "./tmdb.ts";

export class MoviesService {
  constructor(
    private readonly db: OryvenDatabase,
    private readonly tmdb: TmdbAdapterClient,
  ) {}

  private async findLocalMovieMap(tmdbIds: string[]): Promise<Map<string, string>> {
    const localMap = new Map<string, string>();
    if (tmdbIds.length === 0) {
      return localMap;
    }
    const existing = await this.db
      .select({
        externalId: mediaExternalIds.externalId,
        mediaItemId: mediaExternalIds.mediaItemId,
      })
      .from(mediaExternalIds)
      .where(
        and(
          eq(mediaExternalIds.provider, "tmdb"),
          eq(mediaExternalIds.namespace, "movie"),
          inArray(mediaExternalIds.externalId, tmdbIds),
        ),
      );
    for (const row of existing) {
      localMap.set(row.externalId, row.mediaItemId);
    }
    return localMap;
  }

  async searchTmdbMovies(query: {
    q: string;
    page: number;
    year?: number;
  }): Promise<TmdbSearchResponse> {
    const tmdbPage = await this.tmdb.searchMovies({
      query: query.q,
      page: query.page,
      year: query.year,
    });

    const localMap = await this.findLocalMovieMap(tmdbPage.items.map((item) => item.tmdbId));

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
    year?: number;
  }): Promise<DiscoverSearchResponse> {
    if (query.type === "movie") {
      const movies = await this.searchTmdbMovies({
        q: query.q,
        page: query.page,
        year: query.year,
      });
      return {
        items: movies.items.map((item) => ({
          ...item,
          mediaType: "movie" as const,
        })),
        pagination: movies.pagination,
        attribution: movies.attribution,
      };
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
      });
      return {
        items: tvPage.items.map((item) => ({
          ...item,
          localMediaItemId: null,
        })),
        pagination: {
          page: tvPage.page,
          pageSize: 20,
          totalItems: tvPage.totalResults,
          totalPages: tvPage.totalPages,
        },
        attribution: this.tmdb.attribution,
      };
    }

    // Unified search ("all")
    if (query.year && this.tmdb.searchTvShows) {
      const [moviePage, tvPage] = await Promise.all([
        this.tmdb.searchMovies({ query: query.q, page: query.page, year: query.year }),
        this.tmdb.searchTvShows({ query: query.q, page: query.page, year: query.year }),
      ]);
      const localMap = await this.findLocalMovieMap(moviePage.items.map((m) => m.tmdbId));
      const merged = [
        ...moviePage.items.map((m) => ({
          ...m,
          mediaType: "movie" as const,
          localMediaItemId: localMap.get(m.tmdbId) ?? null,
        })),
        ...tvPage.items.map((t) => ({
          ...t,
          localMediaItemId: null,
        })),
      ].sort((a, b) => (b.voteAverage ?? -1) - (a.voteAverage ?? -1));

      return {
        items: merged,
        pagination: {
          page: query.page,
          pageSize: 40,
          totalItems: moviePage.totalResults + tvPage.totalResults,
          totalPages: Math.max(moviePage.totalPages, tvPage.totalPages),
        },
        attribution: this.tmdb.attribution,
      };
    }

    if (this.tmdb.searchMulti) {
      const multiPage = await this.tmdb.searchMulti({
        query: query.q,
        page: query.page,
      });
      const movieIds = multiPage.items.filter((i) => i.mediaType === "movie").map((i) => i.tmdbId);
      const localMap = await this.findLocalMovieMap(movieIds);

      return {
        items: multiPage.items.map((item) => ({
          ...item,
          localMediaItemId: item.mediaType === "movie" ? (localMap.get(item.tmdbId) ?? null) : null,
        })),
        pagination: {
          page: multiPage.page,
          pageSize: 20,
          totalItems: multiPage.totalResults,
          totalPages: multiPage.totalPages,
        },
        attribution: this.tmdb.attribution,
      };
    }

    // Fallback if adapter only supports movies
    const fallback = await this.searchTmdbMovies({
      q: query.q,
      page: query.page,
      year: query.year,
    });
    return {
      items: fallback.items.map((item) => ({ ...item, mediaType: "movie" as const })),
      pagination: fallback.pagination,
      attribution: fallback.attribution,
    };
  }

  async getTrendingDiscover(query: {
    type: DiscoverMediaTypeFilter;
    page: number;
  }): Promise<DiscoverSearchResponse> {
    if (!this.tmdb.getTrending) {
      return {
        items: [],
        pagination: { page: query.page, pageSize: 20, totalItems: 0, totalPages: 0 },
        attribution: this.tmdb.attribution,
      };
    }

    const trendingPage = await this.tmdb.getTrending({
      type: query.type,
      page: query.page,
    });
    const movieIds = trendingPage.items.filter((i) => i.mediaType === "movie").map((i) => i.tmdbId);
    const localMap = await this.findLocalMovieMap(movieIds);

    return {
      items: trendingPage.items.map((item) => ({
        ...item,
        localMediaItemId: item.mediaType === "movie" ? (localMap.get(item.tmdbId) ?? null) : null,
      })),
      pagination: {
        page: trendingPage.page,
        pageSize: 20,
        totalItems: trendingPage.totalResults,
        totalPages: trendingPage.totalPages,
      },
      attribution: this.tmdb.attribution,
    };
  }

  async getTvShowPreview(tmdbId: string): Promise<TmdbTvShowPreview> {
    if (!this.tmdb.getTvShowDetails) {
      throw new HTTPException(503, {
        message: "TV show preview is not supported by the active metadata adapter",
      });
    }
    const details = await this.tmdb.getTvShowDetails(tmdbId);
    if (!details) {
      throw new HTTPException(404, { message: `TV show with TMDB ID ${tmdbId} was not found` });
    }
    return {
      ...details,
      attribution: this.tmdb.attribution,
    };
  }

  async getTmdbPreview(tmdbId: string): Promise<TmdbMoviePreview> {
    const details = await this.tmdb.getMovieDetails(tmdbId);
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

  async importTmdbMovie(tmdbId: string, userId: string): Promise<MovieDetailResponse> {
    const data = await this.tmdb.getMovieDetails(tmdbId);
    if (!data) {
      throw new HTTPException(404, { message: `Movie with TMDB ID ${tmdbId} was not found` });
    }

    const mediaItemId = await this.upsertTmdbMovie(data);
    const detail = await this.getLocalMovieDetails(mediaItemId, userId);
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

      // Upsert genres
      await tx.delete(mediaItemGenres).where(eq(mediaItemGenres.mediaItemId, mediaItemId));
      for (const genre of data.genres) {
        await tx
          .insert(mediaGenres)
          .values({ slug: genre.slug, name: genre.name })
          .onConflictDoNothing();
        const genreRow = await tx
          .select({ id: mediaGenres.id })
          .from(mediaGenres)
          .where(eq(mediaGenres.slug, genre.slug))
          .limit(1);
        if (genreRow[0]) {
          await tx
            .insert(mediaItemGenres)
            .values({ mediaItemId, genreId: genreRow[0].id })
            .onConflictDoNothing();
        }
      }

      // Upsert directors & cast
      await tx.delete(mediaCredits).where(eq(mediaCredits.mediaItemId, mediaItemId));
      const allCredits = [...data.directors, ...data.cast];
      for (const credit of allCredits) {
        await tx
          .insert(mediaPeople)
          .values({
            name: credit.name,
            externalProvider: "tmdb",
            externalId: credit.externalId,
            profileUrl: credit.profileUrl,
          })
          .onConflictDoUpdate({
            target: [mediaPeople.externalProvider, mediaPeople.externalId],
            set: {
              name: credit.name,
              profileUrl: credit.profileUrl,
            },
          });

        const personRow = await tx
          .select({ id: mediaPeople.id })
          .from(mediaPeople)
          .where(
            and(
              eq(mediaPeople.externalProvider, "tmdb"),
              eq(mediaPeople.externalId, credit.externalId),
            ),
          )
          .limit(1);

        if (personRow[0]) {
          await tx.insert(mediaCredits).values({
            mediaItemId,
            personId: personRow[0].id,
            role: credit.role,
            characterName: credit.characterName,
            orderIndex: credit.orderIndex,
          });
        }
      }

      return mediaItemId;
    });
  }

  async getLocalMovieDetails(
    mediaItemId: string,
    userId: string,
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

    const [extRows, movieRows, genreRows, creditRows] = await Promise.all([
      this.db.select().from(mediaExternalIds).where(eq(mediaExternalIds.mediaItemId, item.id)),
      this.db.select().from(movieDetails).where(eq(movieDetails.mediaItemId, item.id)).limit(1),
      this.db
        .select({ slug: mediaGenres.slug, name: mediaGenres.name })
        .from(mediaItemGenres)
        .innerJoin(mediaGenres, eq(mediaItemGenres.genreId, mediaGenres.id))
        .where(eq(mediaItemGenres.mediaItemId, item.id))
        .orderBy(asc(mediaGenres.name)),
      this.db
        .select({
          id: mediaPeople.id,
          name: mediaPeople.name,
          profileUrl: mediaPeople.profileUrl,
          role: mediaCredits.role,
          characterName: mediaCredits.characterName,
          orderIndex: mediaCredits.orderIndex,
        })
        .from(mediaCredits)
        .innerJoin(mediaPeople, eq(mediaCredits.personId, mediaPeople.id))
        .where(eq(mediaCredits.mediaItemId, item.id))
        .orderBy(asc(mediaCredits.orderIndex)),
    ]);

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
      item: toCatalogItemDto(item, extRows, movieRows[0] ?? null),
      genres,
      directors,
      cast,
      libraryEntry: lib
        ? {
            id: lib.id,
            userId: lib.userId,
            mediaItemId: lib.mediaItemId,
            status: lib.status,
            inWatchlist: lib.inWatchlist,
            rating: lib.rating !== null ? Number(lib.rating) : null,
            notes: lib.notes,
            createdAt: lib.createdAt.toISOString(),
            updatedAt: lib.updatedAt.toISOString(),
          }
        : null,
      watchCount: userScoped.watchCount,
      recentActivities: userScoped.activities.map((act) => ({
        id: act.id,
        watchedAt: act.watchedAt.toISOString(),
        isRewatch: act.isRewatch,
        notes: act.notes,
        createdAt: act.createdAt.toISOString(),
      })),
      attribution: TMDB_ATTRIBUTION_TEXT,
    };
  }
}
