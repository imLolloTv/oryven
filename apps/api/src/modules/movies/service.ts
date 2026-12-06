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
  type MovieDetailResponse,
  type MovieGenre,
  type MoviePersonCredit,
  TMDB_ATTRIBUTION_TEXT,
  type TmdbMoviePreview,
  type TmdbSearchResponse,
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

    const tmdbIds = tmdbPage.items.map((item) => item.tmdbId);
    const localMap = new Map<string, string>();
    if (tmdbIds.length > 0) {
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
    }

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
