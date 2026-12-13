import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../client.ts";
import { runMigrations } from "../migrate.ts";
import { withUserContext } from "../rls.ts";
import {
  collectionItems,
  collections,
  importErrors,
  importJobs,
  mediaActivity,
  mediaItems,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
  userGoals,
  userMedia,
  userMutes,
  users,
} from "../schema/index.ts";

const OWNER_DATABASE_URL =
  process.env.DATABASE_MIGRATE_URL ??
  process.env.DATABASE_URL ??
  "postgres://oryven:oryven@127.0.0.1:5432/oryven";

const APP_ROLE_PASSWORD = process.env.POSTGRES_APP_PASSWORD ?? "oryven_app_dev";

function buildAppRoleUrl(ownerUrl: string, appUser: string, appPassword: string): string {
  const parsed = new URL(ownerUrl);
  parsed.username = appUser;
  parsed.password = appPassword;
  return parsed.toString();
}

async function expectPgError(promise: Promise<unknown>, pattern: RegExp): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  const errObj = caught as { message?: string; cause?: { message?: string } };
  const combined = `${errObj.message ?? ""} ${errObj.cause?.message ?? ""}`;
  expect(combined).toMatch(pattern);
}

describe("PostgreSQL Row Level Security enforcement (non-superuser runtime role)", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    {
      maxConnections: 1, // Force single physical PostgreSQL connection reuse across all checks
    },
  );

  let userAId = "";
  let userBId = "";
  let mediaId = "";
  let tvMediaId = "";
  let tvSeasonId = "";
  let tvEpisodeId = "";
  let collectionAId = "";
  let collectionBId = "";
  let importJobAId = "";
  let importJobBId = "";

  beforeAll(async () => {
    await runMigrations(OWNER_DATABASE_URL, {
      appRoleName: "oryven_app",
      appRolePassword: APP_ROLE_PASSWORD,
    });

    const insertedUsers = await ownerConn.db
      .insert(users)
      .values([
        { username: `rls_a_${crypto.randomUUID().slice(0, 8)}`, role: "USER" },
        { username: `rls_b_${crypto.randomUUID().slice(0, 8)}`, role: "USER" },
      ])
      .returning({ id: users.id });

    userAId = insertedUsers[0]?.id ?? "";
    userBId = insertedUsers[1]?.id ?? "";

    const insertedMedia = await ownerConn.db
      .insert(mediaItems)
      .values([
        { mediaType: "movie", title: "RLS Test Film" },
        { mediaType: "tv_show", title: "RLS Test Series" },
      ])
      .returning({ id: mediaItems.id });

    mediaId = insertedMedia[0]?.id ?? "";
    tvMediaId = insertedMedia[1]?.id ?? "";

    await ownerConn.db.insert(tvShowDetails).values({
      mediaItemId: tvMediaId,
      numberOfSeasons: 1,
      numberOfEpisodes: 1,
      inProduction: false,
    });

    const [insertedSeason] = await ownerConn.db
      .insert(tvSeasons)
      .values({
        mediaItemId: tvMediaId,
        seasonNumber: 1,
        name: "Season 1",
        episodeCount: 1,
        syncedAt: new Date(),
      })
      .returning({ id: tvSeasons.id });
    tvSeasonId = insertedSeason?.id ?? "";

    const [insertedEpisode] = await ownerConn.db
      .insert(tvEpisodes)
      .values({
        seasonId: tvSeasonId,
        mediaItemId: tvMediaId,
        seasonNumber: 1,
        episodeNumber: 1,
        name: "Pilot",
      })
      .returning({ id: tvEpisodes.id });
    tvEpisodeId = insertedEpisode?.id ?? "";

    await ownerConn.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
      await tx.insert(userMedia).values([
        { userId: userAId, mediaItemId: mediaId, status: "completed", notes: "A secret" },
        { userId: userBId, mediaItemId: mediaId, status: "planned", notes: "B secret" },
      ]);
      await tx.insert(mediaActivity).values([
        {
          userId: userAId,
          mediaItemId: mediaId,
          watchedAt: new Date("2026-01-10T20:00:00Z"),
          isRewatch: false,
          notes: "User A viewing",
        },
        {
          userId: userBId,
          mediaItemId: mediaId,
          watchedAt: new Date("2026-01-11T20:00:00Z"),
          isRewatch: true,
          notes: "User B viewing",
        },
        {
          userId: userAId,
          mediaItemId: tvMediaId,
          tvEpisodeId,
          watchedAt: new Date("2026-01-12T20:00:00Z"),
          isRewatch: false,
          notes: "User A episode watch",
        },
        {
          userId: userBId,
          mediaItemId: tvMediaId,
          tvEpisodeId,
          watchedAt: new Date("2026-01-13T20:00:00Z"),
          isRewatch: false,
          notes: "User B episode watch",
        },
      ]);

      const insertedCollections = await tx
        .insert(collections)
        .values([
          { userId: userAId, name: "User A Private List", visibility: "private" },
          { userId: userBId, name: "User B Private List", visibility: "private" },
        ])
        .returning({ id: collections.id });

      collectionAId = insertedCollections[0]?.id ?? "";
      collectionBId = insertedCollections[1]?.id ?? "";

      await tx.insert(collectionItems).values([
        { collectionId: collectionAId, userId: userAId, mediaItemId: mediaId, position: 0 },
        { collectionId: collectionBId, userId: userBId, mediaItemId: tvMediaId, position: 0 },
      ]);

      await tx.insert(userGoals).values([
        {
          userId: userAId,
          title: "User A Goal",
          metric: "movies_watched",
          period: "yearly",
          targetValue: 20,
          periodYear: 2026,
        },
        {
          userId: userBId,
          title: "User B Goal",
          metric: "episodes_watched",
          period: "yearly",
          targetValue: 50,
          periodYear: 2026,
        },
      ]);

      await tx.insert(userMutes).values([
        { muterId: userAId, mutedId: userBId },
        { muterId: userBId, mutedId: userAId },
      ]);

      const insertedJobs = await tx
        .insert(importJobs)
        .values([
          { userId: userAId, source: "external-importer", status: "completed", totalItems: 2 },
          { userId: userBId, source: "external-importer", status: "completed", totalItems: 3 },
        ])
        .returning({ id: importJobs.id });
      importJobAId = insertedJobs[0]?.id ?? "";
      importJobBId = insertedJobs[1]?.id ?? "";

      await tx.insert(importErrors).values([
        {
          jobId: importJobAId,
          userId: userAId,
          itemIndex: 0,
          itemTitle: "Bad A",
          errorMessage: "A error",
        },
        {
          jobId: importJobBId,
          userId: userBId,
          itemIndex: 0,
          itemTitle: "Bad B",
          errorMessage: "B error",
        },
      ]);
    });
  });

  afterAll(async () => {
    if (mediaId && tvMediaId && userAId && userBId) {
      await ownerConn.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
        await tx.execute(sql`DELETE FROM import_errors WHERE user_id IN (${userAId}, ${userBId})`);
        await tx.execute(sql`DELETE FROM import_jobs WHERE user_id IN (${userAId}, ${userBId})`);
        await tx.execute(sql`DELETE FROM user_mutes WHERE muter_id IN (${userAId}, ${userBId})`);
        await tx.execute(sql`DELETE FROM user_goals WHERE user_id IN (${userAId}, ${userBId})`);
        await tx.execute(
          sql`DELETE FROM collection_items WHERE user_id IN (${userAId}, ${userBId})`,
        );
        await tx.execute(sql`DELETE FROM collections WHERE user_id IN (${userAId}, ${userBId})`);
        await tx.execute(
          sql`DELETE FROM media_activity WHERE media_item_id IN (${mediaId}, ${tvMediaId})`,
        );
        await tx.execute(sql`DELETE FROM tv_episodes WHERE media_item_id = ${tvMediaId}`);
        await tx.execute(sql`DELETE FROM tv_seasons WHERE media_item_id = ${tvMediaId}`);
        await tx.execute(sql`DELETE FROM tv_show_details WHERE media_item_id = ${tvMediaId}`);
        await tx.execute(
          sql`DELETE FROM user_media WHERE media_item_id IN (${mediaId}, ${tvMediaId})`,
        );
        await tx.execute(sql`DELETE FROM media_items WHERE id IN (${mediaId}, ${tvMediaId})`);
        await tx.execute(sql`DELETE FROM users WHERE id IN (${userAId}, ${userBId})`);
      });
    }
    await appConn.close();
    await ownerConn.close();
  });

  it("verifies runtime role oryven_app has no superuser and no BYPASSRLS", async () => {
    const rows = await appConn.sql<
      Array<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>
    >`
      SELECT current_user, rolsuper, rolbypassrls
      FROM pg_roles
      WHERE rolname = current_user
    `;
    expect(rows[0]?.current_user).toBe("oryven_app");
    expect(rows[0]?.rolsuper).toBe(false);
    expect(rows[0]?.rolbypassrls).toBe(false);
  });

  it("isolates User A and User B on the same reused physical connection and clears context after commit/rollback", async () => {
    // 1. User A reads only User A's rows on connection #1
    const rowsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx.select({ userId: userMedia.userId, notes: userMedia.notes }).from(userMedia);
    });
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]?.userId).toBe(userAId);
    expect(rowsA[0]?.notes).toBe("A secret");

    // 2. Immediately after commit, same physical connection without user context sees 0 rows
    const rowsNoContextAfterCommit = await appConn.db
      .select({ userId: userMedia.userId })
      .from(userMedia);
    expect(rowsNoContextAfterCommit).toHaveLength(0);

    // 3. Same physical connection reused by User B sees only User B's rows
    const rowsB = await withUserContext(appConn.db, userBId, async (tx) => {
      return tx.select({ userId: userMedia.userId, notes: userMedia.notes }).from(userMedia);
    });
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0]?.userId).toBe(userBId);
    expect(rowsB[0]?.notes).toBe("B secret");

    // 4. Transaction rollback under User A does NOT leak context onto subsequent queries on the same connection
    await expect(
      withUserContext(appConn.db, userAId, async () => {
        throw new Error("force rollback");
      }),
    ).rejects.toThrow("force rollback");

    const rowsAfterRollback = await appConn.db.select({ userId: userMedia.userId }).from(userMedia);
    expect(rowsAfterRollback).toHaveLength(0);

    // 5. Query/insert without user context is rejected by PostgreSQL RLS
    await expectPgError(
      appConn.db.insert(userMedia).values({
        userId: userAId,
        mediaItemId: mediaId,
        status: "dropped",
      }),
      /row-level security policy/i,
    );

    // 6. Cross-user INSERT inside User A context is rejected by PostgreSQL RLS WITH CHECK
    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(userMedia).values({
          userId: userBId,
          mediaItemId: mediaId,
          status: "dropped",
        });
      }),
      /row-level security policy/i,
    );
  });

  it("enforces PostgreSQL RLS identically on media_activity including episodic logs (read isolation, context clear, and cross-user INSERT reject)", async () => {
    const rowsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx
        .select({
          userId: mediaActivity.userId,
          notes: mediaActivity.notes,
          tvEpisodeId: mediaActivity.tvEpisodeId,
        })
        .from(mediaActivity);
    });
    expect(rowsA).toHaveLength(2);
    expect(rowsA.every((row) => row.userId === userAId)).toBe(true);
    expect(rowsA.some((row) => row.notes === "User A viewing")).toBe(true);
    expect(
      rowsA.some((row) => row.notes === "User A episode watch" && row.tvEpisodeId === tvEpisodeId),
    ).toBe(true);

    const rowsNoContext = await appConn.db
      .select({ userId: mediaActivity.userId })
      .from(mediaActivity);
    expect(rowsNoContext).toHaveLength(0);

    const rowsB = await withUserContext(appConn.db, userBId, async (tx) => {
      return tx
        .select({ userId: mediaActivity.userId, notes: mediaActivity.notes })
        .from(mediaActivity);
    });
    expect(rowsB).toHaveLength(2);
    expect(rowsB.every((row) => row.userId === userBId)).toBe(true);
    expect(rowsB.some((row) => row.notes === "User B viewing")).toBe(true);
    expect(rowsB.some((row) => row.notes === "User B episode watch")).toBe(true);

    await expectPgError(
      appConn.db.insert(mediaActivity).values({
        userId: userAId,
        mediaItemId: mediaId,
        watchedAt: new Date(),
        isRewatch: false,
      }),
      /row-level security policy/i,
    );

    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(mediaActivity).values({
          userId: userBId,
          mediaItemId: mediaId,
          watchedAt: new Date(),
          isRewatch: false,
        });
      }),
      /row-level security policy/i,
    );
  });

  it("enforces PostgreSQL RLS on collections and collection_items across users and without context", async () => {
    const colA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx.select({ id: collections.id, userId: collections.userId }).from(collections);
    });
    expect(colA).toHaveLength(1);
    expect(colA[0]?.id).toBe(collectionAId);
    expect(colA[0]?.userId).toBe(userAId);

    const itemsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx
        .select({ collectionId: collectionItems.collectionId, userId: collectionItems.userId })
        .from(collectionItems);
    });
    expect(itemsA).toHaveLength(1);
    expect(itemsA[0]?.collectionId).toBe(collectionAId);

    expect(await appConn.db.select({ id: collections.id }).from(collections)).toHaveLength(0);
    expect(await appConn.db.select({ id: collectionItems.id }).from(collectionItems)).toHaveLength(
      0,
    );

    const colB = await withUserContext(appConn.db, userBId, async (tx) => {
      return tx.select({ id: collections.id }).from(collections);
    });
    expect(colB).toHaveLength(1);
    expect(colB[0]?.id).toBe(collectionBId);

    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(collections).values({
          userId: userBId,
          name: "Forged collection",
          visibility: "private",
        });
      }),
      /row-level security policy/i,
    );

    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(collectionItems).values({
          collectionId: collectionBId,
          userId: userBId,
          mediaItemId: mediaId,
          position: 1,
        });
      }),
      /row-level security policy/i,
    );
  });

  it("enforces PostgreSQL RLS on user_goals across users and without context", async () => {
    const goalsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx.select({ userId: userGoals.userId, title: userGoals.title }).from(userGoals);
    });
    expect(goalsA).toHaveLength(1);
    expect(goalsA[0]?.userId).toBe(userAId);
    expect(goalsA[0]?.title).toBe("User A Goal");

    expect(await appConn.db.select({ id: userGoals.id }).from(userGoals)).toHaveLength(0);

    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(userGoals).values({
          userId: userBId,
          title: "Forged goal",
          metric: "movies_watched",
          period: "yearly",
          targetValue: 10,
          periodYear: 2026,
        });
      }),
      /row-level security policy/i,
    );
  });

  it("enforces PostgreSQL RLS on user_mutes, import_jobs, and import_errors across users and without context", async () => {
    const mutesA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx.select({ muterId: userMutes.muterId, mutedId: userMutes.mutedId }).from(userMutes);
    });
    expect(mutesA).toHaveLength(1);
    expect(mutesA[0]?.muterId).toBe(userAId);
    expect(await appConn.db.select({ id: userMutes.id }).from(userMutes)).toHaveLength(0);

    const jobsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx.select({ id: importJobs.id, userId: importJobs.userId }).from(importJobs);
    });
    expect(jobsA).toHaveLength(1);
    expect(jobsA[0]?.id).toBe(importJobAId);
    expect(await appConn.db.select({ id: importJobs.id }).from(importJobs)).toHaveLength(0);

    const errorsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx
        .select({ userId: importErrors.userId, jobId: importErrors.jobId })
        .from(importErrors);
    });
    expect(errorsA).toHaveLength(1);
    expect(errorsA[0]?.userId).toBe(userAId);
    expect(errorsA[0]?.jobId).toBe(importJobAId);
    expect(await appConn.db.select({ id: importErrors.id }).from(importErrors)).toHaveLength(0);

    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(importJobs).values({
          userId: userBId,
          source: "external-importer",
          status: "completed",
        });
      }),
      /row-level security policy/i,
    );

    await expectPgError(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(importErrors).values({
          jobId: importJobBId,
          userId: userBId,
          itemIndex: 1,
          errorMessage: "Forged error",
        });
      }),
      /row-level security policy/i,
    );
  });
});
