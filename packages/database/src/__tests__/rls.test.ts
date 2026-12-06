import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../client.ts";
import { runMigrations } from "../migrate.ts";
import { withUserContext } from "../rls.ts";
import { mediaActivity, mediaItems, userMedia, users } from "../schema/index.ts";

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
      .values({ mediaType: "movie", title: "RLS Test Film" })
      .returning({ id: mediaItems.id });

    mediaId = insertedMedia[0]?.id ?? "";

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
      ]);
    });
  });

  afterAll(async () => {
    if (mediaId && userAId && userBId) {
      await ownerConn.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
        await tx.execute(sql`DELETE FROM media_activity WHERE media_item_id = ${mediaId}`);
        await tx.execute(sql`DELETE FROM user_media WHERE media_item_id = ${mediaId}`);
        await tx.execute(sql`DELETE FROM media_items WHERE id = ${mediaId}`);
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
    await expect(
      appConn.db.insert(userMedia).values({
        userId: userAId,
        mediaItemId: mediaId,
        status: "dropped",
      }),
    ).rejects.toThrow(/row-level security policy/i);

    // 6. Cross-user INSERT inside User A context is rejected by PostgreSQL RLS WITH CHECK
    await expect(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(userMedia).values({
          userId: userBId,
          mediaItemId: mediaId,
          status: "dropped",
        });
      }),
    ).rejects.toThrow(/row-level security policy/i);
  });

  it("enforces PostgreSQL RLS identically on media_activity (read isolation, context clear, and cross-user INSERT reject)", async () => {
    const rowsA = await withUserContext(appConn.db, userAId, async (tx) => {
      return tx
        .select({ userId: mediaActivity.userId, notes: mediaActivity.notes })
        .from(mediaActivity);
    });
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]?.userId).toBe(userAId);
    expect(rowsA[0]?.notes).toBe("User A viewing");

    const rowsNoContext = await appConn.db
      .select({ userId: mediaActivity.userId })
      .from(mediaActivity);
    expect(rowsNoContext).toHaveLength(0);

    const rowsB = await withUserContext(appConn.db, userBId, async (tx) => {
      return tx
        .select({ userId: mediaActivity.userId, notes: mediaActivity.notes })
        .from(mediaActivity);
    });
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0]?.userId).toBe(userBId);
    expect(rowsB[0]?.notes).toBe("User B viewing");

    await expect(
      appConn.db.insert(mediaActivity).values({
        userId: userAId,
        mediaItemId: mediaId,
        watchedAt: new Date(),
        isRewatch: false,
      }),
    ).rejects.toThrow(/row-level security policy/i);

    await expect(
      withUserContext(appConn.db, userAId, async (tx) => {
        await tx.insert(mediaActivity).values({
          userId: userBId,
          mediaItemId: mediaId,
          watchedAt: new Date(),
          isRewatch: false,
        });
      }),
    ).rejects.toThrow(/row-level security policy/i);
  });
});
