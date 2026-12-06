import {
  type OryvenDatabase,
  type UserMediaRow,
  mediaCredits,
  mediaExternalIds,
  mediaGenres,
  mediaItemGenres,
  mediaPeople,
} from "@oryven/database";
import type { LibraryEntry, MovieGenre } from "@oryven/shared";
import { and, asc, eq, inArray } from "drizzle-orm";

export type CatalogTransaction = Parameters<Parameters<OryvenDatabase["transaction"]>[0]>[0];

export interface CatalogCreditInput {
  externalId?: string;
  name: string;
  role: string;
  characterName: string | null;
  profileUrl: string | null;
  orderIndex: number;
}

/**
 * Resolves existing local `media_items.id` UUIDs for a batch of TMDB IDs in `"movie"` or `"tv"` namespace.
 */
export async function findLocalExternalMap(
  db: OryvenDatabase,
  tmdbIds: string[],
  namespace: "movie" | "tv",
): Promise<Map<string, string>> {
  const localMap = new Map<string, string>();
  if (tmdbIds.length === 0) {
    return localMap;
  }
  const existing = await db
    .select({
      externalId: mediaExternalIds.externalId,
      mediaItemId: mediaExternalIds.mediaItemId,
    })
    .from(mediaExternalIds)
    .where(
      and(
        eq(mediaExternalIds.provider, "tmdb"),
        eq(mediaExternalIds.namespace, namespace),
        inArray(mediaExternalIds.externalId, tmdbIds),
      ),
    );
  for (const row of existing) {
    localMap.set(row.externalId, row.mediaItemId);
  }
  return localMap;
}

export async function upsertCatalogGenres(
  tx: CatalogTransaction,
  mediaItemId: string,
  genres: MovieGenre[],
): Promise<void> {
  await tx.delete(mediaItemGenres).where(eq(mediaItemGenres.mediaItemId, mediaItemId));
  for (const genre of genres) {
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
}

export async function upsertCatalogCredits(
  tx: CatalogTransaction,
  mediaItemId: string,
  credits: CatalogCreditInput[],
): Promise<void> {
  await tx.delete(mediaCredits).where(eq(mediaCredits.mediaItemId, mediaItemId));
  for (const credit of credits) {
    let personId: string | undefined;

    if (credit.externalId) {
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
      personId = personRow[0]?.id;
    } else {
      const insertedPerson = await tx
        .insert(mediaPeople)
        .values({
          name: credit.name,
          externalProvider: null,
          externalId: null,
          profileUrl: credit.profileUrl,
        })
        .returning({ id: mediaPeople.id });
      personId = insertedPerson[0]?.id;
    }

    if (personId) {
      await tx.insert(mediaCredits).values({
        mediaItemId,
        personId,
        role: credit.role,
        characterName: credit.characterName,
        orderIndex: credit.orderIndex,
      });
    }
  }
}

export async function loadCatalogRelations(db: OryvenDatabase, mediaItemId: string) {
  const [extRows, genreRows, creditRows] = await Promise.all([
    db.select().from(mediaExternalIds).where(eq(mediaExternalIds.mediaItemId, mediaItemId)),
    db
      .select({ slug: mediaGenres.slug, name: mediaGenres.name })
      .from(mediaItemGenres)
      .innerJoin(mediaGenres, eq(mediaItemGenres.genreId, mediaGenres.id))
      .where(eq(mediaItemGenres.mediaItemId, mediaItemId))
      .orderBy(asc(mediaGenres.name)),
    db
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
      .where(eq(mediaCredits.mediaItemId, mediaItemId))
      .orderBy(asc(mediaCredits.orderIndex)),
  ]);

  return { extRows, genreRows, creditRows };
}

export function mapUserMediaRowToEntry(row: UserMediaRow): LibraryEntry {
  return {
    id: row.id,
    userId: row.userId,
    mediaItemId: row.mediaItemId,
    status: row.status,
    inWatchlist: row.inWatchlist,
    rating: row.rating !== null ? Number(row.rating) : null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
