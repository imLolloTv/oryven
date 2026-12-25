import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger } from "@oryven/config";
import {
  createDatabase,
  instanceState,
  mediaActivity,
  mediaCredits,
  mediaExternalIds,
  mediaGenres,
  mediaItemGenres,
  mediaItems,
  mediaPeople,
  movieDetails,
  oidcAuthStates,
  runMigrations,
  userIdentities,
  userMedia,
  userSessions,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { TMDB_ATTRIBUTION_TEXT } from "@oryven/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { ensureInstanceBootstrapState } from "../modules/auth/bootstrap.ts";
import type { OidcIdentityClaims, OidcProviderClient } from "../modules/auth/oidc.ts";
import type { TmdbAdapterClient, TmdbMovieData, TmdbSearchPage } from "../modules/movies/tmdb.ts";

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

class TestOidcProvider implements OidcProviderClient {
  readonly isConfigured = true;
  private counter = 0;
  private readonly codeToClaims = new Map<string, OidcIdentityClaims>();

  queueNextIdentity(code: string, claims: OidcIdentityClaims): void {
    this.codeToClaims.set(code, claims);
  }

  async createAuthorizationRequest() {
    this.counter += 1;
    const state = `m2_state_${this.counter}_${crypto.randomUUID()}`;
    const nonce = `m2_nonce_${this.counter}_${crypto.randomUUID()}`;
    const codeVerifier = `m2_verifier_${this.counter}_${crypto.randomUUID()}`;
    return {
      authorizationUrl: `https://idp.example.test/authorize?state=${state}&nonce=${nonce}`,
      state,
      nonce,
      codeVerifier,
    };
  }

  async exchangeCode(params: {
    callbackUrl: URL;
    expectedState: string;
    expectedNonce: string;
    codeVerifier: string;
  }): Promise<OidcIdentityClaims> {
    const code = params.callbackUrl.searchParams.get("code") ?? "";
    const claims = this.codeToClaims.get(code);
    if (!claims) {
      throw new Error(`Unknown authorization code: ${code}`);
    }
    return claims;
  }
}

class FakeTmdbAdapter implements TmdbAdapterClient {
  readonly providerId = "tmdb";
  readonly supportedMediaTypes = ["movie"] as const;
  readonly isConfigured = true;
  readonly attribution = TMDB_ATTRIBUTION_TEXT;

  async search() {
    return [];
  }

  async getDetails() {
    return null;
  }

  async searchMovies(query: {
    query: string;
    page?: number;
    year?: number;
  }): Promise<TmdbSearchPage> {
    if (query.query.toLowerCase().includes("empty")) {
      return { items: [], page: query.page ?? 1, totalPages: 0, totalResults: 0 };
    }
    return {
      page: query.page ?? 1,
      totalPages: 1,
      totalResults: 2,
      items: [
        {
          tmdbId: "27205",
          title: "Inception",
          originalTitle: "Inception",
          overview: "A mind-bending sci-fi heist.",
          releaseDate: "2010-07-16",
          posterUrl: "https://image.tmdb.org/t/p/w500/inception.jpg",
          backdropUrl: "https://image.tmdb.org/t/p/w1280/inception-bg.jpg",
          voteAverage: 8.4,
        },
        {
          tmdbId: "329865",
          title: "Arrival",
          originalTitle: "Arrival",
          overview: "Linguistics meets first contact.",
          releaseDate: "2016-11-11",
          posterUrl: "https://image.tmdb.org/t/p/w500/arrival.jpg",
          backdropUrl: "https://image.tmdb.org/t/p/w1280/arrival-bg.jpg",
          voteAverage: 7.6,
        },
      ],
    };
  }

  async getMovieDetails(tmdbId: string): Promise<TmdbMovieData | null> {
    if (tmdbId === "27205") {
      return {
        tmdbId: "27205",
        imdbId: "tt1375666",
        title: "Inception",
        originalTitle: "Inception",
        overview: "A thief enters dreams.",
        releaseDate: "2010-07-16",
        runtimeMinutes: 148,
        tagline: "Your mind is the scene of the crime.",
        status: "Released",
        posterUrl: "https://image.tmdb.org/t/p/w500/inception.jpg",
        backdropUrl: "https://image.tmdb.org/t/p/w1280/inception-bg.jpg",
        genres: [
          { slug: "action", name: "Action" },
          { slug: "science-fiction", name: "Science Fiction" },
        ],
        directors: [
          {
            externalId: "525",
            name: "Christopher Nolan",
            role: "director",
            characterName: null,
            profileUrl: "https://image.tmdb.org/t/p/w185/nolan.jpg",
            orderIndex: 0,
          },
        ],
        cast: [
          {
            externalId: "6193",
            name: "Leonardo DiCaprio",
            role: "cast",
            characterName: "Dom Cobb",
            profileUrl: "https://image.tmdb.org/t/p/w185/leo.jpg",
            orderIndex: 0,
          },
        ],
      };
    }
    if (tmdbId === "329865") {
      return {
        tmdbId: "329865",
        imdbId: "tt2543164",
        title: "Arrival",
        originalTitle: "Arrival",
        overview: "A linguist decodes alien language.",
        releaseDate: "2016-11-11",
        runtimeMinutes: 116,
        tagline: "Why are they here?",
        status: "Released",
        posterUrl: "https://image.tmdb.org/t/p/w500/arrival.jpg",
        backdropUrl: "https://image.tmdb.org/t/p/w1280/arrival-bg.jpg",
        genres: [{ slug: "drama", name: "Drama" }],
        directors: [
          {
            externalId: "137427",
            name: "Denis Villeneuve",
            role: "director",
            characterName: null,
            profileUrl: null,
            orderIndex: 0,
          },
        ],
        cast: [
          {
            externalId: "9273",
            name: "Amy Adams",
            role: "cast",
            characterName: "Louise Banks",
            profileUrl: null,
            orderIndex: 0,
          },
        ],
      };
    }
    return null;
  }
}

function extractCookieValue(setCookieHeader: string | null, cookieName: string): string {
  if (!setCookieHeader) {
    throw new Error("Missing Set-Cookie header");
  }
  const match = new RegExp(`${cookieName}=([^;]+)`).exec(setCookieHeader);
  if (!match?.[1]) {
    throw new Error(`Cookie ${cookieName} not found`);
  }
  return match[1];
}

describe("Milestone 2 — TMDB Movies Catalog, Personal Library, Watch History & RLS Isolation", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 5 },
  );
  const oidcProvider = new TestOidcProvider();
  const tmdbAdapter = new FakeTmdbAdapter();
  const logger = createLogger({
    service: "oryven-api-m2-test",
    level: "error",
    sink: () => {},
  });

  let tempDataDir = "";

  function buildApp() {
    return createApp({
      version: "0.1.0-m2-test",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:5173",
      publicRegistrationEnabled: true,
      rateLimitMax: 500,
      authRateLimitMax: 50,
      rateLimitWindowMs: 60_000,
      logger,
      checkDatabase: appConn.checkConnection,
      db: appConn.db,
      oidcProvider,
      oidcRedirectUri: "http://localhost:8080/api/v1/auth/callback",
      tmdbAdapter,
      dataDir: tempDataDir,
      sessionCookieName: "oryven_session",
      sessionCookieSecure: false,
      sessionTtlSeconds: 3600,
    });
  }

  async function cleanDatabase(): Promise<string> {
    await withSystemBypassRls(ownerConn.db, async (tx) => {
      await tx.delete(mediaActivity);
      await tx.delete(userMedia);
      await tx.delete(mediaCredits);
      await tx.delete(mediaItemGenres);
      await tx.delete(mediaExternalIds);
      await tx.delete(movieDetails);
      await tx.delete(mediaGenres);
      await tx.delete(mediaPeople);
      await tx.delete(mediaItems);
      await tx.delete(userSessions);
      await tx.delete(userIdentities);
      await tx.delete(oidcAuthStates);
      await tx.delete(instanceState);
      await tx.delete(users);
    });

    await ensureInstanceBootstrapState({
      db: appConn.db,
      dataDir: tempDataDir,
      logger,
    });

    const tokenContent = await readFile(join(tempDataDir, "setup-token.txt"), "utf8");
    return tokenContent.trim();
  }

  async function bootstrapAdmin(app: ReturnType<typeof buildApp>, setupToken: string) {
    const code = `admin_${crypto.randomUUID()}`;
    oidcProvider.queueNextIdentity(code, {
      issuer: "https://idp.example.test",
      subject: `sub_admin_${code}`,
      preferredUsername: "admin_cinephile",
      email: "admin@example.test",
      displayName: "Admin Cinephile",
      avatarUrl: null,
    });

    const startRes = await app.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupToken, redirectTo: "/" }),
    });
    expect(startRes.status).toBe(200);
    const { authorizationUrl } = (await startRes.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get("state") ?? "";

    const cbRes = await app.request(
      `/api/v1/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
    );
    expect(cbRes.status).toBe(302);
    return `oryven_session=${extractCookieValue(cbRes.headers.get("set-cookie"), "oryven_session")}`;
  }

  async function loginUser(app: ReturnType<typeof buildApp>, username: string) {
    const code = `user_${crypto.randomUUID()}`;
    oidcProvider.queueNextIdentity(code, {
      issuer: "https://idp.example.test",
      subject: `sub_${username}`,
      preferredUsername: username,
      email: `${username}@example.test`,
      displayName: username,
      avatarUrl: null,
    });

    const loginRes = await app.request("/api/v1/auth/login?redirectTo=/");
    expect(loginRes.status).toBe(302);
    const state = new URL(loginRes.headers.get("location") ?? "").searchParams.get("state") ?? "";

    const cbRes = await app.request(
      `/api/v1/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
    );
    expect(cbRes.status).toBe(302);
    return `oryven_session=${extractCookieValue(cbRes.headers.get("set-cookie"), "oryven_session")}`;
  }

  const sameOriginHeaders = (cookie: string) => ({
    Cookie: cookie,
    Origin: "http://localhost:8080",
    "Content-Type": "application/json",
  });

  beforeAll(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), "oryven-m2-test-"));
    await runMigrations(OWNER_DATABASE_URL, {
      appRoleName: "oryven_app",
      appRolePassword: APP_ROLE_PASSWORD,
    });
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await withSystemBypassRls(ownerConn.db, async (tx) => {
      await tx.delete(mediaActivity);
      await tx.delete(userMedia);
      await tx.delete(mediaCredits);
      await tx.delete(mediaItemGenres);
      await tx.delete(mediaExternalIds);
      await tx.delete(movieDetails);
      await tx.delete(mediaGenres);
      await tx.delete(mediaPeople);
      await tx.delete(mediaItems);
      await tx.delete(userSessions);
      await tx.delete(userIdentities);
      await tx.delete(oidcAuthStates);
      await tx.delete(instanceState);
      await tx.delete(users);
    });
    await appConn.close();
    await ownerConn.close();
    if (tempDataDir) {
      await rm(tempDataDir, { recursive: true, force: true });
    }
  });

  it("requires authentication on movies and activity endpoints", async () => {
    const app = buildApp();
    expect((await app.request("/api/v1/movies/search?q=Inception")).status).toBe(401);
    expect((await app.request("/api/v1/movies/tmdb/27205")).status).toBe(401);
    expect(
      (
        await app.request("/api/v1/movies/tmdb/27205/import", {
          method: "POST",
          headers: { Origin: "http://localhost:8080" },
        })
      ).status,
    ).toBe(401);
    expect((await app.request("/api/v1/activity")).status).toBe(401);
  });

  it("searches TMDB, deduplicates concurrent/repeated movie imports, and links local media in subsequent searches", async () => {
    const app = buildApp();
    const setupToken = await cleanDatabase();
    const adminCookie = await bootstrapAdmin(app, setupToken);

    const previewRes = await app.request("/api/v1/movies/tmdb/27205", {
      headers: { Cookie: adminCookie },
    });
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as {
      title: string;
      localMediaItemId: string | null;
      attribution: string;
    };
    expect(previewBody.title).toBe("Inception");
    expect(previewBody.localMediaItemId).toBeNull();
    expect(previewBody.attribution).toBe(TMDB_ATTRIBUTION_TEXT);

    // Concurrent + repeat import must produce exactly ONE canonical media_items record
    const [imp1, imp2] = await Promise.all([
      app.request("/api/v1/movies/tmdb/27205/import", {
        method: "POST",
        headers: sameOriginHeaders(adminCookie),
      }),
      app.request("/api/v1/movies/tmdb/27205/import", {
        method: "POST",
        headers: sameOriginHeaders(adminCookie),
      }),
    ]);

    expect(imp1.status).toBe(200);
    expect(imp2.status).toBe(200);
    const body1 = (await imp1.json()) as {
      item: { id: string; title: string };
      directors: Array<{ name: string }>;
      cast: Array<{ name: string }>;
      genres: Array<{ name: string }>;
    };
    const body2 = (await imp2.json()) as { item: { id: string } };
    expect(body1.item.id).toBe(body2.item.id);
    expect(body1.directors[0]?.name).toBe("Christopher Nolan");
    expect(body1.cast[0]?.name).toBe("Leonardo DiCaprio");
    expect(body1.genres.map((g) => g.name)).toEqual(["Action", "Science Fiction"]);

    const rows = await ownerConn.db.select().from(mediaItems);
    expect(rows).toHaveLength(1);

    const searchAfterImport = await app.request("/api/v1/movies/search?q=Inception", {
      headers: { Cookie: adminCookie },
    });
    expect(searchAfterImport.status).toBe(200);
    const searchJson = (await searchAfterImport.json()) as {
      items: Array<{ tmdbId: string; localMediaItemId: string | null }>;
      attribution: string;
    };
    expect(searchJson.attribution).toBe(TMDB_ATTRIBUTION_TEXT);
    expect(searchJson.items.find((i) => i.tmdbId === "27205")?.localMediaItemId).toBe(
      body1.item.id,
    );
  });

  it("supports personal library search/sorting, append-only watches & rewatches, and idempotency", async () => {
    const app = buildApp();
    const setupToken = await cleanDatabase();
    const userCookie = await bootstrapAdmin(app, setupToken);

    const incRes = await app.request("/api/v1/movies/tmdb/27205/import", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
    });
    const incId = ((await incRes.json()) as { item: { id: string } }).item.id;

    const arrRes = await app.request("/api/v1/movies/tmdb/329865/import", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
    });
    const arrId = ((await arrRes.json()) as { item: { id: string } }).item.id;

    // Add both to library
    const addInc = await app.request("/api/v1/library", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
      body: JSON.stringify({
        mediaItemId: incId,
        status: "planned",
        inWatchlist: true,
        rating: 9.5,
        notes: "Theater rewatch plan",
      }),
    });
    expect(addInc.status).toBe(201);

    const addArr = await app.request("/api/v1/library", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
      body: JSON.stringify({
        mediaItemId: arrId,
        status: "completed",
        inWatchlist: false,
        rating: 8.0,
      }),
    });
    expect(addArr.status).toBe(201);

    // Search & sort library
    const sortedRes = await app.request("/api/v1/library?sort=title_asc", {
      headers: { Cookie: userCookie },
    });
    expect(sortedRes.status).toBe(200);
    const sortedBody = (await sortedRes.json()) as {
      items: Array<{ mediaItem?: { title: string } }>;
    };
    expect(sortedBody.items.map((item) => item.mediaItem?.title)).toEqual(["Arrival", "Inception"]);

    const queryRes = await app.request("/api/v1/library?q=Incept", {
      headers: { Cookie: userCookie },
    });
    const queryBody = (await queryRes.json()) as { items: Array<{ mediaItemId: string }> };
    expect(queryBody.items).toHaveLength(1);
    expect(queryBody.items[0]?.mediaItemId).toBe(incId);

    // Log first watch with idempotencyKey -> auto sets library to completed
    const idempotencyKey = `watch-${crypto.randomUUID()}`;
    const firstWatch = await app.request("/api/v1/activity", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
      body: JSON.stringify({
        mediaItemId: incId,
        watchedAt: "2026-02-01T20:00:00Z",
        notes: "First watch",
        idempotencyKey,
        markCompleted: true,
      }),
    });
    expect(firstWatch.status).toBe(201);
    const firstJson = (await firstWatch.json()) as { id: string; isRewatch: boolean };
    expect(firstJson.isRewatch).toBe(false);

    // Repeat with same idempotencyKey returns existing row (201) without creating a duplicate
    const dupWatch = await app.request("/api/v1/activity", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
      body: JSON.stringify({
        mediaItemId: incId,
        watchedAt: "2026-02-01T20:00:00Z",
        notes: "First watch",
        idempotencyKey,
      }),
    });
    expect(dupWatch.status).toBe(201);
    expect(((await dupWatch.json()) as { id: string }).id).toBe(firstJson.id);

    const midHistoryRes = await app.request(`/api/v1/activity?mediaItemId=${incId}`, {
      headers: { Cookie: userCookie },
    });
    expect(((await midHistoryRes.json()) as { items: unknown[] }).items).toHaveLength(1);

    // Log rewatch -> distinct historical entry with isRewatch: true
    const secondWatch = await app.request("/api/v1/activity", {
      method: "POST",
      headers: sameOriginHeaders(userCookie),
      body: JSON.stringify({
        mediaItemId: incId,
        watchedAt: "2026-03-10T21:00:00Z",
        notes: "IMAX anniversary screening",
      }),
    });
    expect(secondWatch.status).toBe(201);
    const secondJson = (await secondWatch.json()) as { id: string; isRewatch: boolean };
    expect(secondJson.id).not.toBe(firstJson.id);
    expect(secondJson.isRewatch).toBe(true);

    // Movie details reflect watchCount = 2 and completed status
    const detailRes = await app.request(`/api/v1/movies/${incId}`, {
      headers: { Cookie: userCookie },
    });
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as {
      watchCount: number;
      libraryEntry: { status: string } | null;
      recentActivities: Array<{ id: string }>;
    };
    expect(detailBody.watchCount).toBe(2);
    expect(detailBody.libraryEntry?.status).toBe("completed");
    expect(detailBody.recentActivities).toHaveLength(2);

    // Patch & delete watch log
    const patchRes = await app.request(`/api/v1/activity/${secondJson.id}`, {
      method: "PATCH",
      headers: sameOriginHeaders(userCookie),
      body: JSON.stringify({ notes: "Updated screening note" }),
    });
    expect(patchRes.status).toBe(200);
    expect(((await patchRes.json()) as { notes: string | null }).notes).toBe(
      "Updated screening note",
    );

    const deleteRes = await app.request(`/api/v1/activity/${firstJson.id}`, {
      method: "DELETE",
      headers: sameOriginHeaders(userCookie),
    });
    expect(deleteRes.status).toBe(204);

    // ON DELETE RESTRICT protects canonical media_item while remaining activity exists
    let fkError: unknown;
    try {
      await withSystemBypassRls(ownerConn.db, async (tx) => {
        await tx.delete(mediaItems).where(eq(mediaItems.id, incId));
      });
    } catch (err) {
      fkError = err;
    }
    expect(fkError).toBeDefined();
    const fkErrObj = fkError as { message?: string; cause?: { message?: string } };
    expect(`${fkErrObj.message ?? ""} ${fkErrObj.cause?.message ?? ""}`).toMatch(
      /foreign key constraint|violates/i,
    );
  });

  it("enforces strict multi-user isolation, ADMIN boundaries, CSRF, and anti-forged userId on M2 routes", async () => {
    const app = buildApp();
    const setupToken = await cleanDatabase();
    const adminCookie = await bootstrapAdmin(app, setupToken);
    const bobCookie = await loginUser(app, "bob_viewer");

    const importRes = await app.request("/api/v1/movies/tmdb/27205/import", {
      method: "POST",
      headers: sameOriginHeaders(bobCookie),
    });
    const movieId = ((await importRes.json()) as { item: { id: string } }).item.id;

    // Cross-origin CSRF blocked on M2 mutating endpoints
    const csrfImport = await app.request("/api/v1/movies/tmdb/329865/import", {
      method: "POST",
      headers: { Cookie: bobCookie, Origin: "https://evil.example.test" },
    });
    expect(csrfImport.status).toBe(403);

    const csrfActivity = await app.request("/api/v1/activity", {
      method: "POST",
      headers: {
        Cookie: bobCookie,
        Origin: "https://evil.example.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mediaItemId: movieId }),
    });
    expect(csrfActivity.status).toBe(403);

    // Forged userId rejected by strict Zod schema
    const forgedActivity = await app.request("/api/v1/activity", {
      method: "POST",
      headers: sameOriginHeaders(bobCookie),
      body: JSON.stringify({
        mediaItemId: movieId,
        userId: "00000000-0000-0000-0000-000000000000",
      }),
    });
    expect(forgedActivity.status).toBe(400);

    // Bob creates private library & watch activity
    await app.request("/api/v1/library", {
      method: "POST",
      headers: sameOriginHeaders(bobCookie),
      body: JSON.stringify({
        mediaItemId: movieId,
        status: "completed",
        notes: "Bob private note",
      }),
    });

    const bobActRes = await app.request("/api/v1/activity", {
      method: "POST",
      headers: sameOriginHeaders(bobCookie),
      body: JSON.stringify({ mediaItemId: movieId, notes: "Bob private watch" }),
    });
    expect(bobActRes.status).toBe(201);
    const bobActId = ((await bobActRes.json()) as { id: string }).id;

    // ADMIN inspecting same shared mediaItem sees zero watches & null libraryEntry, and gets 404 on Bob's activity
    const adminMovieView = await app.request(`/api/v1/movies/${movieId}`, {
      headers: { Cookie: adminCookie },
    });
    expect(adminMovieView.status).toBe(200);
    const adminMovieBody = (await adminMovieView.json()) as {
      watchCount: number;
      libraryEntry: unknown;
      recentActivities: unknown[];
    };
    expect(adminMovieBody.watchCount).toBe(0);
    expect(adminMovieBody.libraryEntry).toBeNull();
    expect(adminMovieBody.recentActivities).toHaveLength(0);

    const adminActivityList = await app.request("/api/v1/activity", {
      headers: { Cookie: adminCookie },
    });
    expect(((await adminActivityList.json()) as { items: unknown[] }).items).toHaveLength(0);

    const adminPatchBobAct = await app.request(`/api/v1/activity/${bobActId}`, {
      method: "PATCH",
      headers: sameOriginHeaders(adminCookie),
      body: JSON.stringify({ notes: "hijacked" }),
    });
    expect(adminPatchBobAct.status).toBe(404);

    const adminDeleteBobAct = await app.request(`/api/v1/activity/${bobActId}`, {
      method: "DELETE",
      headers: sameOriginHeaders(adminCookie),
    });
    expect(adminDeleteBobAct.status).toBe(404);
  });

  it("handles concurrent idempotent watches and library inserts without 500s, and rejects mismatched idempotency keys with 409", async () => {
    const app = buildApp();
    const setupToken = await cleanDatabase();
    const adminCookie = await bootstrapAdmin(app, setupToken);

    const import1 = await app.request("/api/v1/movies/tmdb/27205/import", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
    });
    const movie1Id = ((await import1.json()) as { mediaItem: { id: string } }).mediaItem.id;

    const import2 = await app.request("/api/v1/movies/tmdb/329865/import", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
    });
    const movie2Id = ((await import2.json()) as { mediaItem: { id: string } }).mediaItem.id;

    // 10 parallel POST /watches with same idempotencyKey -> zero 500s, 1 DB row
    const key = `idem-${crypto.randomUUID()}`;
    const watchResponses = await Promise.all(
      Array.from({ length: 10 }, () =>
        app.request("/api/v1/watches", {
          method: "POST",
          headers: sameOriginHeaders(adminCookie),
          body: JSON.stringify({
            mediaItemId: movie1Id,
            idempotencyKey: key,
            notes: "concurrent watch",
          }),
        }),
      ),
    );
    for (const res of watchResponses) {
      expect(res.status).toBe(201);
    }
    const watchIds = new Set(
      await Promise.all(watchResponses.map(async (r) => ((await r.json()) as { id: string }).id)),
    );
    expect(watchIds.size).toBe(1);

    // Reusing same idempotencyKey on a different movie -> 409 CONFLICT
    const conflictRes = await app.request("/api/v1/watches", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
      body: JSON.stringify({
        mediaItemId: movie2Id,
        idempotencyKey: key,
      }),
    });
    expect(conflictRes.status).toBe(409);

    // 10 parallel POST /library for same movie -> 1x201, 9x409, zero 500s
    const libResponses = await Promise.all(
      Array.from({ length: 10 }, () =>
        app.request("/api/v1/library", {
          method: "POST",
          headers: sameOriginHeaders(adminCookie),
          body: JSON.stringify({
            mediaItemId: movie2Id,
            status: "planned",
            inWatchlist: true,
          }),
        }),
      ),
    );
    const libStatuses = libResponses.map((r) => r.status).sort();
    expect(libStatuses.filter((s) => s === 201)).toHaveLength(1);
    expect(libStatuses.filter((s) => s === 409)).toHaveLength(9);
    expect(libStatuses.filter((s) => s >= 500)).toHaveLength(0);
  });

  it("validates batch activity episode/media consistency, clears movie watchlist, enforces watchedAt constraints, and resyncs status on delete", async () => {
    const app = buildApp();
    const setupToken = await cleanDatabase();
    const adminCookie = await bootstrapAdmin(app, setupToken);

    const import1 = await app.request("/api/v1/movies/tmdb/27205/import", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
    });
    const movieId = ((await import1.json()) as { mediaItem: { id: string } }).mediaItem.id;

    // Add movie to watchlist first
    const addLibRes = await app.request("/api/v1/library", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
      body: JSON.stringify({ mediaItemId: movieId, status: "planned", inWatchlist: true }),
    });
    expect(addLibRes.status).toBe(201);
    const libEntryId = ((await addLibRes.json()) as { id: string }).id;

    // Batch with movie + bogus tvEpisodeId -> skipped; valid movie -> inserted + watchlist cleared
    const batchRes = await app.request("/api/v1/watches/batch", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
      body: JSON.stringify({
        items: [
          { mediaItemId: movieId, tvEpisodeId: crypto.randomUUID(), markCompleted: true },
          { mediaItemId: movieId, markCompleted: true },
        ],
      }),
    });
    expect(batchRes.status).toBe(200);
    expect(await batchRes.json()).toEqual({ inserted: 1, skipped: 1 });

    const libAfterBatch = (await (
      await app.request(`/api/v1/library/${libEntryId}`, {
        headers: { Cookie: adminCookie },
      })
    ).json()) as { status: string; inWatchlist: boolean };
    expect(libAfterBatch.status).toBe("completed");
    expect(libAfterBatch.inWatchlist).toBe(false);

    // Future watchedAt rejected with 400
    const futureRes = await app.request("/api/v1/watches", {
      method: "POST",
      headers: sameOriginHeaders(adminCookie),
      body: JSON.stringify({
        mediaItemId: movieId,
        watchedAt: "2099-01-01T00:00:00.000Z",
      }),
    });
    expect(futureRes.status).toBe(400);

    // PATCH watchedAt=null + watchedTimeKnown=true -> forces watchedTimeKnown=false
    const listRes = await app.request(`/api/v1/watches?mediaItemId=${movieId}`, {
      headers: { Cookie: adminCookie },
    });
    const watchId = ((await listRes.json()) as { items: Array<{ id: string }> }).items[0]?.id;
    expect(watchId).toBeTruthy();

    const patchRes = await app.request(`/api/v1/watches/${watchId}`, {
      method: "PATCH",
      headers: sameOriginHeaders(adminCookie),
      body: JSON.stringify({ watchedAt: null, watchedTimeKnown: true }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      watchedAt: string | null;
      watchedTimeKnown: boolean;
    };
    expect(patched.watchedAt).toBeNull();
    expect(patched.watchedTimeKnown).toBe(false);

    // DELETE last watch -> downgrades movie status from completed to planned
    const delRes = await app.request(`/api/v1/watches/${watchId}`, {
      method: "DELETE",
      headers: sameOriginHeaders(adminCookie),
    });
    expect(delRes.status).toBe(204);

    const libAfterDelete = (await (
      await app.request(`/api/v1/library/${libEntryId}`, {
        headers: { Cookie: adminCookie },
      })
    ).json()) as { status: string };
    expect(libAfterDelete.status).toBe("planned");
  });
});
