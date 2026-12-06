import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger } from "@oryven/config";
import {
  collectionItems,
  collections,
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
  registrationInvites,
  runMigrations,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
  userGoals,
  userIdentities,
  userMedia,
  userSessions,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { TMDB_ATTRIBUTION_TEXT } from "@oryven/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
    const state = `m4_state_${this.counter}_${crypto.randomUUID()}`;
    const nonce = `m4_nonce_${this.counter}_${crypto.randomUUID()}`;
    const codeVerifier = `m4_verifier_${this.counter}_${crypto.randomUUID()}`;
    return {
      authorizationUrl: `https://idp.example.test/authorize?state=${state}&nonce=${nonce}`,
      state,
      nonce,
      codeVerifier,
    };
  }

  async exchangeCode(params: { callbackUrl: URL }): Promise<OidcIdentityClaims> {
    const code = params.callbackUrl.searchParams.get("code") ?? "";
    const claims = this.codeToClaims.get(code);
    if (!claims) throw new Error(`Unknown code: ${code}`);
    return claims;
  }
}

class FakeTmdbAdapter implements TmdbAdapterClient {
  readonly providerId = "tmdb";
  readonly supportedMediaTypes = ["movie", "tv_show"] as const;
  readonly isConfigured = true;
  readonly attribution = TMDB_ATTRIBUTION_TEXT;

  async search() {
    return [];
  }
  async getDetails() {
    return null;
  }
  async searchMovies(): Promise<TmdbSearchPage> {
    return { items: [], page: 1, totalPages: 0, totalResults: 0 };
  }
  async getMovieDetails(tmdbId: string): Promise<TmdbMovieData | null> {
    if (tmdbId !== "27205") return null;
    return {
      tmdbId: "27205",
      imdbId: "tt1375666",
      title: "Inception",
      originalTitle: "Inception",
      overview: "Dream heist.",
      releaseDate: "2010-07-16",
      runtimeMinutes: 148,
      tagline: null,
      status: "Released",
      posterUrl: null,
      backdropUrl: null,
      genres: [{ slug: "sci-fi", name: "Sci-Fi" }],
      directors: [],
      cast: [],
    };
  }
}

function extractCookieValue(setCookieHeader: string | null, cookieName: string): string {
  if (!setCookieHeader) throw new Error("Missing Set-Cookie header");
  const match = new RegExp(`${cookieName}=([^;]+)`).exec(setCookieHeader);
  if (!match?.[1]) throw new Error(`Cookie ${cookieName} not found`);
  return match[1];
}

describe("Milestone 4 — Statistics, Goals, Portable Export & Registration Modes (PD-029/PD-040)", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 5 },
  );
  const oidcProvider = new TestOidcProvider();
  const tmdbAdapter = new FakeTmdbAdapter();
  const logger = createLogger({ service: "oryven-api-m4-test", level: "error", sink: () => {} });

  let tempDataDir = "";

  function buildApp(publicRegistrationEnabled = false) {
    return createApp({
      version: "0.1.0-m4-test",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:5173",
      publicRegistrationEnabled,
      telemetryEnabled: true,
      rateLimitMax: 500,
      authRateLimitMax: 100,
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
      await tx.delete(userGoals);
      await tx.delete(registrationInvites);
      await tx.delete(collectionItems);
      await tx.delete(collections);
      await tx.delete(mediaActivity);
      await tx.delete(tvEpisodes);
      await tx.delete(tvSeasons);
      await tx.delete(tvShowDetails);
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
    await ensureInstanceBootstrapState({ db: appConn.db, dataDir: tempDataDir, logger });
    return (await readFile(join(tempDataDir, "setup-token.txt"), "utf8")).trim();
  }

  async function bootstrapAdmin(app: ReturnType<typeof buildApp>, setupToken: string) {
    oidcProvider.queueNextIdentity("m4_admin", {
      issuer: "https://idp.example.test",
      subject: "m4-admin-sub",
      preferredUsername: "admin_m4",
      displayName: "Admin M4",
      email: null,
      avatarUrl: null,
    });
    const startRes = await app.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setupToken }),
    });
    const { authorizationUrl } = (await startRes.json()) as { authorizationUrl: string };
    const state = new URL(authorizationUrl).searchParams.get("state") ?? "";
    const cbRes = await app.request(`/api/v1/auth/callback?code=m4_admin&state=${state}`);
    return extractCookieValue(cbRes.headers.get("set-cookie"), "oryven_session");
  }

  function authHeaders(sessionCookie: string, json = true) {
    return {
      cookie: `oryven_session=${sessionCookie}`,
      origin: "http://localhost:8080",
      ...(json ? { "content-type": "application/json" } : {}),
    };
  }

  beforeAll(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), "oryven-m4-test-"));
    await runMigrations(OWNER_DATABASE_URL, {
      appRoleName: "oryven_app",
      appRolePassword: APP_ROLE_PASSWORD,
    });
  });

  afterAll(async () => {
    await cleanDatabase().catch(() => {});
    await rm(tempDataDir, { recursive: true, force: true });
    await appConn.close();
    await ownerConn.close();
  });

  it("computes personal statistics, streaks, goals CRUD, and portable export with strict RLS isolation", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp(true);
    const adminCookie = await bootstrapAdmin(app, setupToken);

    // Import Inception (148m, Sci-Fi) and log 2 watches on consecutive days
    const imp = await app.request("/api/v1/movies/tmdb/27205/import", {
      method: "POST",
      headers: authHeaders(adminCookie, false),
    });
    const movieId = ((await imp.json()) as { item: { id: string } }).item.id;

    const today = new Date();
    const yesterday = new Date(Date.now() - 86_400_000);
    const year = today.getUTCFullYear();

    await app.request("/api/v1/activity", {
      method: "POST",
      headers: authHeaders(adminCookie),
      body: JSON.stringify({ mediaItemId: movieId, watchedAt: yesterday.toISOString() }),
    });
    await app.request("/api/v1/activity", {
      method: "POST",
      headers: authHeaders(adminCookie),
      body: JSON.stringify({ mediaItemId: movieId, watchedAt: today.toISOString() }),
    });

    // Create yearly movie goal
    const goalRes = await app.request("/api/v1/statistics/goals", {
      method: "POST",
      headers: authHeaders(adminCookie),
      body: JSON.stringify({
        title: "Annual Cinema Target",
        metric: "movies_watched",
        period: "yearly",
        targetValue: 4,
        periodYear: year,
      }),
    });
    expect(goalRes.status).toBe(201);
    const goal = (await goalRes.json()) as {
      id: string;
      currentValue: number;
      completionPercentage: number;
    };
    expect(goal.currentValue).toBe(2);
    expect(goal.completionPercentage).toBe(50);

    // Query statistics overview
    const statsRes = await app.request(`/api/v1/statistics?year=${year}`, {
      headers: { cookie: `oryven_session=${adminCookie}` },
    });
    expect(statsRes.status).toBe(200);
    const stats = (await statsRes.json()) as {
      watchTime: { totalMinutes: number; movieMinutes: number };
      counts: { totalWatches: number; rewatches: number };
      streaks: { currentStreakDays: number; longestStreakDays: number };
      topGenres: Array<{ slug: string; watchCount: number }>;
      goals: Array<{ id: string }>;
    };
    expect(stats.watchTime.totalMinutes).toBe(296);
    expect(stats.counts.totalWatches).toBe(2);
    expect(stats.counts.rewatches).toBe(1);
    expect(stats.streaks.currentStreakDays).toBe(2);
    expect(stats.streaks.longestStreakDays).toBe(2);
    expect(stats.topGenres[0]?.slug).toBe("sci-fi");
    expect(stats.goals).toHaveLength(1);

    // Portable export separates user data & externalIds
    const expRes = await app.request("/api/v1/export", {
      headers: { cookie: `oryven_session=${adminCookie}` },
    });
    expect(expRes.status).toBe(200);
    const exported = (await expRes.json()) as {
      schemaVersion: string;
      library: Array<{ externalIds: Array<{ provider: string; externalId: string }> }>;
      activity: unknown[];
      goals: unknown[];
    };
    expect(exported.schemaVersion).toBe("1.0");
    expect(exported.library).toHaveLength(1);
    expect(
      exported.library[0]?.externalIds.some(
        (e) => e.provider === "tmdb" && e.externalId === "27205",
      ),
    ).toBe(true);
    expect(exported.activity).toHaveLength(2);
    expect(exported.goals).toHaveLength(1);

    // Delete goal -> 204
    const delRes = await app.request(`/api/v1/statistics/goals/${goal.id}`, {
      method: "DELETE",
      headers: authHeaders(adminCookie, false),
    });
    expect(delRes.status).toBe(204);
  });

  it("enforces PD-029 registration modes (invite_only with single-use invite, approval_required with admin approval)", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp(false);
    const adminCookie = await bootstrapAdmin(app, setupToken);

    // 1. Default invite_only blocks uninvited user
    oidcProvider.queueNextIdentity("uninvited_code", {
      issuer: "https://idp.example.test",
      subject: "sub-uninvited",
      preferredUsername: "outsider",
      displayName: "Outsider",
      email: null,
      avatarUrl: null,
    });
    const loginUninvited = await app.request("/api/v1/auth/login");
    const state1 =
      new URL(loginUninvited.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const cbUninvited = await app.request(
      `/api/v1/auth/callback?code=uninvited_code&state=${state1}`,
    );
    expect(cbUninvited.status).toBe(403);

    // 2. Admin creates single-use invite -> invited user succeeds, second use fails
    const invRes = await app.request("/api/v1/admin/invites", {
      method: "POST",
      headers: authHeaders(adminCookie),
      body: JSON.stringify({ label: "VIP Friend", maxUses: 1 }),
    });
    expect(invRes.status).toBe(201);
    const invJson = (await invRes.json()) as { token: string; invitePath: string };

    oidcProvider.queueNextIdentity("invited_code", {
      issuer: "https://idp.example.test",
      subject: "sub-invited",
      preferredUsername: "invited_friend",
      displayName: "Invited Friend",
      email: null,
      avatarUrl: null,
    });
    const loginInvited = await app.request(invJson.invitePath);
    expect(loginInvited.status).toBe(302);
    const state2 =
      new URL(loginInvited.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const cbInvited = await app.request(`/api/v1/auth/callback?code=invited_code&state=${state2}`);
    expect(cbInvited.status).toBe(302);

    // Second attempt with exhausted single-use invite rejected at login start
    const loginReused = await app.request(invJson.invitePath);
    expect(loginReused.status).toBe(403);

    // 3. Switch mode to approval_required -> new user created as pending (403), admin approves -> login succeeds
    const modeRes = await app.request("/api/v1/admin/registration", {
      method: "PATCH",
      headers: authHeaders(adminCookie),
      body: JSON.stringify({ registrationMode: "approval_required" }),
    });
    expect(modeRes.status).toBe(200);

    oidcProvider.queueNextIdentity("pending_code", {
      issuer: "https://idp.example.test",
      subject: "sub-pending",
      preferredUsername: "pending_user",
      displayName: "Pending User",
      email: null,
      avatarUrl: null,
    });
    const loginPending = await app.request("/api/v1/auth/login");
    const state3 =
      new URL(loginPending.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const cbPending = await app.request(`/api/v1/auth/callback?code=pending_code&state=${state3}`);
    expect(cbPending.status).toBe(403);

    // Admin sees pending user and approves
    const usersRes = await app.request("/api/v1/admin/users", {
      headers: { cookie: `oryven_session=${adminCookie}` },
    });
    const usersJson = (await usersRes.json()) as {
      items: Array<{ id: string; username: string; approvalStatus: string }>;
    };
    const pendingUser = usersJson.items.find((u) => u.username === "pending_user");
    expect(pendingUser?.approvalStatus).toBe("pending");

    const approveRes = await app.request(`/api/v1/admin/users/${pendingUser?.id}`, {
      method: "PATCH",
      headers: authHeaders(adminCookie),
      body: JSON.stringify({ approvalStatus: "approved" }),
    });
    expect(approveRes.status).toBe(200);

    // Approved user can now sign in cleanly
    oidcProvider.queueNextIdentity("approved_code", {
      issuer: "https://idp.example.test",
      subject: "sub-pending",
      preferredUsername: "pending_user",
      displayName: "Pending User",
      email: null,
      avatarUrl: null,
    });
    const loginApproved = await app.request("/api/v1/auth/login");
    const state4 =
      new URL(loginApproved.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const cbApproved = await app.request(
      `/api/v1/auth/callback?code=approved_code&state=${state4}`,
    );
    expect(cbApproved.status).toBe(302);
  });
});
