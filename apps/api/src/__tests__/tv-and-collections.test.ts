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
  runMigrations,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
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
import type {
  TmdbAdapterClient,
  TmdbMovieData,
  TmdbSearchPage,
  TmdbTvSeasonData,
  TmdbTvShowData,
} from "../modules/movies/tmdb.ts";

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
    const state = `m3_state_${this.counter}_${crypto.randomUUID()}`;
    const nonce = `m3_nonce_${this.counter}_${crypto.randomUUID()}`;
    const codeVerifier = `m3_verifier_${this.counter}_${crypto.randomUUID()}`;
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

class FakeM3TmdbAdapter implements TmdbAdapterClient {
  readonly providerId = "tmdb";
  readonly supportedMediaTypes = ["movie", "tv_show"] as const;
  readonly isConfigured = true;
  readonly attribution = TMDB_ATTRIBUTION_TEXT;
  seasonSyncCalls = 0;

  async search() {
    return [];
  }

  async getDetails() {
    return null;
  }

  async searchMovies(query: { query: string; page?: number }): Promise<TmdbSearchPage> {
    return {
      page: query.page ?? 1,
      totalPages: 1,
      totalResults: 1,
      items: [
        {
          tmdbId: "27205",
          title: "Inception",
          originalTitle: "Inception",
          overview: "Dream heist.",
          releaseDate: "2010-07-16",
          posterUrl: "https://image.tmdb.org/t/p/w500/inception.jpg",
          backdropUrl: null,
          voteAverage: 8.4,
        },
      ],
    };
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
      tagline: "Your mind is the scene of the crime.",
      status: "Released",
      posterUrl: "https://image.tmdb.org/t/p/w500/inception.jpg",
      backdropUrl: null,
      genres: [{ slug: "science-fiction", name: "Science Fiction" }],
      directors: [],
      cast: [],
    };
  }

  async searchTvShows(query: { query: string; page?: number }) {
    return this.searchDiscover(query);
  }

  async searchDiscover(query: { page?: number }) {
    return {
      page: query.page ?? 1,
      totalPages: 1,
      totalResults: 1,
      items: [
        {
          mediaType: "tv_show" as const,
          tmdbId: "1396",
          title: "Breaking Bad",
          originalTitle: "Breaking Bad",
          overview: "High school chemistry teacher turns meth producer.",
          releaseDate: "2008-01-20",
          posterUrl: "https://image.tmdb.org/t/p/w500/bb.jpg",
          backdropUrl: null,
          voteAverage: 8.9,
        },
      ],
    };
  }

  async getTrendingDiscover(query: { page?: number }) {
    return this.searchDiscover(query);
  }

  async getTvShowDetails(tmdbId: string): Promise<TmdbTvShowData | null> {
    if (tmdbId !== "1396") return null;
    return {
      tmdbId: "1396",
      title: "Breaking Bad",
      originalTitle: "Breaking Bad",
      overview: "A chemistry teacher diagnosed with cancer turns to manufacturing.",
      firstAirDate: "2008-01-20",
      lastAirDate: "2013-09-29",
      numberOfSeasons: 2,
      numberOfEpisodes: 4,
      episodeRunTimeMinutes: 47,
      status: "Ended",
      tagline: "Remember my name.",
      inProduction: false,
      posterUrl: "https://image.tmdb.org/t/p/w500/bb.jpg",
      backdropUrl: "https://image.tmdb.org/t/p/w1280/bb-bg.jpg",
      networks: ["AMC"],
      voteAverage: 8.9,
      genres: [{ slug: "drama", name: "Drama" }],
      creators: [
        {
          externalId: "66633",
          name: "Vince Gilligan",
          profileUrl: null,
        },
      ],
      cast: [
        {
          externalId: "17419",
          name: "Bryan Cranston",
          role: "cast",
          characterName: "Walter White",
          profileUrl: null,
          orderIndex: 0,
        },
      ],
      seasons: [
        {
          tmdbSeasonId: "3577",
          seasonNumber: 0,
          name: "Specials",
          overview: "Behind the scenes.",
          airDate: "2009-02-17",
          posterUrl: null,
          episodeCount: 1,
        },
        {
          tmdbSeasonId: "3572",
          seasonNumber: 1,
          name: "Season 1",
          overview: "Season 1 overview.",
          airDate: "2008-01-20",
          posterUrl: null,
          episodeCount: 2,
        },
        {
          tmdbSeasonId: "3573",
          seasonNumber: 2,
          name: "Season 2",
          overview: "Season 2 overview.",
          airDate: "2009-03-08",
          posterUrl: null,
          episodeCount: 2,
        },
      ],
    };
  }

  async getTvSeasonDetails(tmdbId: string, seasonNumber: number): Promise<TmdbTvSeasonData | null> {
    if (tmdbId !== "1396") return null;
    this.seasonSyncCalls += 1;

    if (seasonNumber === 0) {
      return {
        tmdbId: "1396",
        tmdbSeasonId: "3577",
        seasonNumber: 0,
        name: "Specials",
        overview: "Behind the scenes.",
        airDate: "2009-02-17",
        posterUrl: null,
        episodes: [
          {
            tmdbEpisodeId: "62080",
            seasonNumber: 0,
            episodeNumber: 1,
            name: "Minisode: Good Cop, Bad Cop",
            overview: "Special short.",
            airDate: "2009-02-17",
            runtimeMinutes: 4,
            stillUrl: null,
          },
        ],
      };
    }

    if (seasonNumber === 1) {
      return {
        tmdbId: "1396",
        tmdbSeasonId: "3572",
        seasonNumber: 1,
        name: "Season 1",
        overview: "Season 1 overview.",
        airDate: "2008-01-20",
        posterUrl: null,
        episodes: [
          {
            tmdbEpisodeId: "62085",
            seasonNumber: 1,
            episodeNumber: 1,
            name: "Pilot",
            overview: "Diagnosed with terminal cancer.",
            airDate: "2008-01-20",
            runtimeMinutes: 58,
            stillUrl: null,
          },
          {
            tmdbEpisodeId: "62086",
            seasonNumber: 1,
            episodeNumber: 2,
            name: "Cat's in the Bag...",
            overview: "Cleanup begins.",
            airDate: "2008-01-27",
            runtimeMinutes: 48,
            stillUrl: null,
          },
        ],
      };
    }

    if (seasonNumber === 2) {
      return {
        tmdbId: "1396",
        tmdbSeasonId: "3573",
        seasonNumber: 2,
        name: "Season 2",
        overview: "Season 2 overview.",
        airDate: "2009-03-08",
        posterUrl: null,
        episodes: [
          {
            tmdbEpisodeId: "62092",
            seasonNumber: 2,
            episodeNumber: 1,
            name: "Seven Thirty-Seven",
            overview: "Tuco escalates.",
            airDate: "2009-03-08",
            runtimeMinutes: 47,
            stillUrl: null,
          },
          {
            tmdbEpisodeId: "62093",
            seasonNumber: 2,
            episodeNumber: 2,
            name: "Grilled",
            overview: "Desert showdown.",
            airDate: "2009-03-15",
            runtimeMinutes: 46,
            stillUrl: null,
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

describe("Milestone 3 — TV Shows, Episodic Tracking, Season 0 Rules, Next Up & Private Collections", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 5 },
  );
  const oidcProvider = new TestOidcProvider();
  const tmdbAdapter = new FakeM3TmdbAdapter();
  const logger = createLogger({
    service: "oryven-api-m3-test",
    level: "error",
    sink: () => {},
  });

  let tempDataDir = "";

  function buildApp() {
    return createApp({
      version: "0.1.0-m3-test",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:5173",
      publicRegistrationEnabled: true,
      telemetryEnabled: true,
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

    await ensureInstanceBootstrapState({
      db: appConn.db,
      dataDir: tempDataDir,
      logger,
    });

    const tokenContent = await readFile(join(tempDataDir, "setup-token.txt"), "utf8");
    return tokenContent.trim();
  }

  async function loginAs(
    app: ReturnType<typeof buildApp>,
    code: string,
    claims: OidcIdentityClaims,
    setupToken?: string,
  ): Promise<{ sessionCookie: string; userId: string }> {
    oidcProvider.queueNextIdentity(code, claims);

    let loginRes: Response;
    if (setupToken) {
      const startRes = await app.request("/api/v1/bootstrap/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ setupToken }),
      });
      const startJson = (await startRes.json()) as { authorizationUrl: string };
      const authUrl = new URL(startJson.authorizationUrl);
      const state = authUrl.searchParams.get("state") ?? "";
      loginRes = await app.request(`/api/v1/auth/callback?code=${code}&state=${state}`);
    } else {
      const startRes = await app.request("/api/v1/auth/login");
      const location = new URL(startRes.headers.get("location") ?? "");
      const state = location.searchParams.get("state") ?? "";
      loginRes = await app.request(`/api/v1/auth/callback?code=${code}&state=${state}`);
    }

    const sessionCookie = extractCookieValue(loginRes.headers.get("set-cookie"), "oryven_session");

    const meRes = await app.request("/api/v1/auth/me", {
      headers: { cookie: `oryven_session=${sessionCookie}` },
    });
    const me = (await meRes.json()) as { user: { id: string } };

    return { sessionCookie, userId: me.user.id };
  }

  function authHeaders(session: { sessionCookie: string }, json = true) {
    return {
      cookie: `oryven_session=${session.sessionCookie}`,
      origin: "http://localhost:8080",
      ...(json ? { "content-type": "application/json" } : {}),
    };
  }

  beforeAll(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), "oryven-m3-test-"));
    await runMigrations(OWNER_DATABASE_URL, {
      appRoleName: "oryven_app",
      appRolePassword: APP_ROLE_PASSWORD,
    });
  });

  beforeEach(() => {
    tmdbAdapter.seasonSyncCalls = 0;
  });

  afterAll(async () => {
    await cleanDatabase().catch(() => {});
    await rm(tempDataDir, { recursive: true, force: true });
    await appConn.close();
    await ownerConn.close();
  });

  it("imports TV shows with deduplication, syncs seasons on demand, excludes Season 0 from completion, and tracks episodic rewatches + Next Up", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp();

    const admin = await loginAs(
      app,
      "m3_admin_code",
      {
        issuer: "https://idp.example.test",
        subject: "m3-admin-sub",
        preferredUsername: "alice",
        displayName: "Alice",
        email: null,
        avatarUrl: null,
      },
      setupToken,
    );

    // 1. Concurrent TV imports deduplicate into a single media_items + tv_show_details record
    const [imp1, imp2] = await Promise.all([
      app.request("/api/v1/tv/tmdb/1396/import", {
        method: "POST",
        headers: authHeaders(admin, false),
      }),
      app.request("/api/v1/tv/tmdb/1396/import", {
        method: "POST",
        headers: authHeaders(admin, false),
      }),
    ]);

    expect(imp1.status).toBe(200);
    expect(imp2.status).toBe(200);
    const show1 = (await imp1.json()) as {
      item: { id: string };
      seasons: Array<{ seasonNumber: number; synced: boolean }>;
      progress: {
        watchedRegularEpisodes: number;
        totalRegularEpisodes: number;
        completionPercentage: number;
        nextEpisode: null | { seasonNumber: number; episodeNumber: number };
      };
    };
    const show2 = (await imp2.json()) as { item: { id: string } };
    expect(show1.item.id).toBe(show2.item.id);
    expect(show1.seasons.map((s) => s.seasonNumber)).toEqual([0, 1, 2]);
    expect(show1.seasons.every((s) => s.synced === false)).toBe(true);
    expect(show1.progress.totalRegularEpisodes).toBe(4);
    expect(show1.progress.watchedRegularEpisodes).toBe(0);
    expect(show1.progress.completionPercentage).toBe(0);

    // 2. Discover annotates localMediaItemId for already-imported TV show
    const discoverRes = await app.request("/api/v1/discover/search?q=Breaking&type=tv_show", {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(discoverRes.status).toBe(200);
    const discoverBody = (await discoverRes.json()) as {
      items: Array<{ tmdbId: string; localMediaItemId?: string | null }>;
    };
    expect(discoverBody.items[0]?.localMediaItemId).toBe(show1.item.id);

    // 3. On-demand season episode sync hits TMDB once then serves cached episodes
    expect(tmdbAdapter.seasonSyncCalls).toBe(0);
    const s0First = await app.request(`/api/v1/tv/${show1.item.id}/seasons/0`, {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(s0First.status).toBe(200);
    expect(tmdbAdapter.seasonSyncCalls).toBe(1);
    const s0FirstBody = (await s0First.json()) as {
      episodes: Array<{ id: string; episodeNumber: number; watchCount: number }>;
    };
    expect(s0FirstBody.episodes).toHaveLength(1);

    const s0Cached = await app.request(`/api/v1/tv/${show1.item.id}/seasons/0`, {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(s0Cached.status).toBe(200);
    expect(tmdbAdapter.seasonSyncCalls).toBe(1);

    // 4. Watching Season 0 (Specials) works manually, sets library in_progress, and does NOT count toward completionPercentage
    const specialEpId = s0FirstBody.episodes[0]?.id ?? "";
    const watchSpecial = await app.request("/api/v1/activity", {
      method: "POST",
      headers: authHeaders(admin),
      body: JSON.stringify({
        mediaItemId: show1.item.id,
        tvEpisodeId: specialEpId,
      }),
    });
    expect(watchSpecial.status).toBe(201);

    const showAfterSpecialRes = await app.request(`/api/v1/tv/${show1.item.id}`, {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    const showAfterSpecial = (await showAfterSpecialRes.json()) as {
      seasons: Array<{ seasonNumber: number; watchedEpisodes: number }>;
      progress: {
        watchedRegularEpisodes: number;
        totalRegularEpisodes: number;
        completionPercentage: number;
      };
      libraryEntry: { status: string } | null;
    };
    expect(showAfterSpecial.seasons.find((s) => s.seasonNumber === 0)?.watchedEpisodes).toBe(1);
    expect(showAfterSpecial.progress.watchedRegularEpisodes).toBe(0);
    expect(showAfterSpecial.progress.totalRegularEpisodes).toBe(4);
    expect(showAfterSpecial.progress.completionPercentage).toBe(0);
    expect(showAfterSpecial.libraryEntry?.status).toBe("planned");

    // 5. Load Season 1, log Episode 1 twice (rewatch), verify Next Up points to S01E02
    const s1Res = await app.request(`/api/v1/tv/${show1.item.id}/seasons/1`, {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    const s1Body = (await s1Res.json()) as {
      episodes: Array<{ id: string; episodeNumber: number; name: string }>;
    };
    const ep1Id = s1Body.episodes[0]?.id ?? "";

    const ep1First = await app.request("/api/v1/activity", {
      method: "POST",
      headers: authHeaders(admin),
      body: JSON.stringify({ mediaItemId: show1.item.id, tvEpisodeId: ep1Id }),
    });
    expect(ep1First.status).toBe(201);
    const ep1FirstJson = (await ep1First.json()) as { isRewatch: boolean };
    expect(ep1FirstJson.isRewatch).toBe(false);

    const ep1Rewatch = await app.request("/api/v1/activity", {
      method: "POST",
      headers: authHeaders(admin),
      body: JSON.stringify({ mediaItemId: show1.item.id, tvEpisodeId: ep1Id }),
    });
    expect(ep1Rewatch.status).toBe(201);
    const ep1RewatchJson = (await ep1Rewatch.json()) as { isRewatch: boolean };
    expect(ep1RewatchJson.isRewatch).toBe(true);

    const nextUpAfterEp1 = await app.request("/api/v1/activity/next-up", {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(nextUpAfterEp1.status).toBe(200);
    const nextUpBody = (await nextUpAfterEp1.json()) as {
      items: Array<{
        mediaItemId: string;
        watchedRegularEpisodes: number;
        totalRegularEpisodes: number;
        completionPercentage: number;
        nextEpisode: { seasonNumber: number; episodeNumber: number; name: string };
      }>;
    };
    expect(nextUpBody.items).toHaveLength(1);
    expect(nextUpBody.items[0]?.watchedRegularEpisodes).toBe(1);
    expect(nextUpBody.items[0]?.completionPercentage).toBe(25);
    expect(nextUpBody.items[0]?.nextEpisode.seasonNumber).toBe(1);
    expect(nextUpBody.items[0]?.nextEpisode.episodeNumber).toBe(2);

    // 6. Mark Season 1 watched (marks only S01E02 cleanly), check Library TV filter, then Mark Season 2 watched -> completed (100%)
    const markS1 = await app.request(`/api/v1/tv/${show1.item.id}/seasons/1/watch`, {
      method: "POST",
      headers: authHeaders(admin),
      body: JSON.stringify({}),
    });
    expect(markS1.status).toBe(200);
    const markS1Body = (await markS1.json()) as {
      season: { watchedEpisodes: number };
      episodes: Array<{ episodeNumber: number; watchCount: number }>;
    };
    expect(markS1Body.season.watchedEpisodes).toBe(2);
    expect(markS1Body.episodes.find((e) => e.episodeNumber === 1)?.watchCount).toBe(2);
    expect(markS1Body.episodes.find((e) => e.episodeNumber === 2)?.watchCount).toBe(1);

    const tvLibrary = await app.request("/api/v1/library?mediaType=tv_show", {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(tvLibrary.status).toBe(200);
    const tvLibraryJson = (await tvLibrary.json()) as {
      items: Array<{
        status: string;
        progress: { watchedEpisodes: number; totalEpisodes: number; completionPercentage: number };
      }>;
    };
    expect(tvLibraryJson.items).toHaveLength(1);
    expect(tvLibraryJson.items[0]?.status).toBe("in_progress");
    expect(tvLibraryJson.items[0]?.progress.watchedEpisodes).toBe(2);
    expect(tvLibraryJson.items[0]?.progress.totalEpisodes).toBe(4);
    expect(tvLibraryJson.items[0]?.progress.completionPercentage).toBe(50);

    // Sync Season 2 and mark Season 2 watched -> all regular episodes watched -> library becomes completed (100%)
    const markS2 = await app.request(`/api/v1/tv/${show1.item.id}/seasons/2/watch`, {
      method: "POST",
      headers: authHeaders(admin),
      body: JSON.stringify({}),
    });
    expect(markS2.status).toBe(200);

    const showCompletedRes = await app.request(`/api/v1/tv/${show1.item.id}`, {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    const showCompleted = (await showCompletedRes.json()) as {
      libraryEntry: { status: string } | null;
      progress: { completionPercentage: number; nextEpisode: null | unknown };
    };
    expect(showCompleted.progress.completionPercentage).toBe(100);
    expect(showCompleted.progress.nextEpisode).toBeNull();
    expect(showCompleted.libraryEntry?.status).toBe("completed");

    // 7. Timeline history returns episode summary metadata
    const historyRes = await app.request("/api/v1/activity", {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(historyRes.status).toBe(200);
    const historyBody = (await historyRes.json()) as {
      items: Array<{
        tvEpisodeId: string | null;
        episode?: { seasonNumber: number; episodeNumber: number; name: string } | null;
      }>;
    };
    expect(
      historyBody.items.some(
        (item) => item.episode?.seasonNumber === 2 && item.episode?.episodeNumber === 2,
      ),
    ).toBe(true);
    expect(
      historyBody.items.some(
        (item) => item.episode?.seasonNumber === 0 && item.episode?.episodeNumber === 1,
      ),
    ).toBe(true);
  });

  it("enforces private collections CRUD, ordering validation, ON DELETE RESTRICT, CSRF, and strict multi-user/ADMIN isolation", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp();

    const admin = await loginAs(
      app,
      "m3_admin_coll",
      {
        issuer: "https://idp.example.test",
        subject: "m3-admin-coll-sub",
        preferredUsername: "alice",
        displayName: "Alice",
        email: null,
        avatarUrl: null,
      },
      setupToken,
    );
    const bob = await loginAs(app, "m3_bob_coll", {
      issuer: "https://idp.example.test",
      subject: "m3-bob-coll-sub",
      preferredUsername: "bob",
      displayName: "Bob",
      email: null,
      avatarUrl: null,
    });

    // Import one movie and one TV show
    const [movieImp, tvImp] = await Promise.all([
      app.request("/api/v1/movies/tmdb/27205/import", {
        method: "POST",
        headers: authHeaders(bob, false),
      }),
      app.request("/api/v1/tv/tmdb/1396/import", {
        method: "POST",
        headers: authHeaders(bob, false),
      }),
    ]);
    const movieId = ((await movieImp.json()) as { item: { id: string } }).item.id;
    const tvId = ((await tvImp.json()) as { item: { id: string } }).item.id;

    // Verify M3 endpoints are exposed in OpenAPI 3.1 spec
    const specRes = await app.request("/api/v1/openapi.json");
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as { paths: Record<string, unknown> };
    expect(spec.paths["/api/v1/tv/{mediaItemId}"]).toBeDefined();
    expect(spec.paths["/api/v1/collections"]).toBeDefined();

    // CSRF rejection without Origin/Referer/Sec-Fetch-Site headers
    const csrfReject = await app.request("/api/v1/collections", {
      method: "POST",
      headers: {
        cookie: `oryven_session=${bob.sessionCookie}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "CSRF Blocked" }),
    });
    expect(csrfReject.status).toBe(403);

    // Create private collection as Bob
    const createRes = await app.request("/api/v1/collections", {
      method: "POST",
      headers: authHeaders(bob),
      body: JSON.stringify({ name: "Bob's Mixed Favorites", description: "Movies and series" }),
    });
    expect(createRes.status).toBe(201);
    const coll = (await createRes.json()) as { id: string; visibility: string };
    expect(coll.visibility).toBe("private");

    // Add both movie and TV show
    const add1 = await app.request(`/api/v1/collections/${coll.id}/items`, {
      method: "POST",
      headers: authHeaders(bob),
      body: JSON.stringify({ mediaItemId: movieId }),
    });
    expect(add1.status).toBe(201);
    const item1 = (await add1.json()) as { id: string; position: number };
    expect(item1.position).toBe(0);

    // Duplicate item -> 409 Conflict
    const dupAdd = await app.request(`/api/v1/collections/${coll.id}/items`, {
      method: "POST",
      headers: authHeaders(bob),
      body: JSON.stringify({ mediaItemId: movieId }),
    });
    expect(dupAdd.status).toBe(409);

    const add2 = await app.request(`/api/v1/collections/${coll.id}/items`, {
      method: "POST",
      headers: authHeaders(bob),
      body: JSON.stringify({ mediaItemId: tvId }),
    });
    expect(add2.status).toBe(201);
    const item2 = (await add2.json()) as { id: string; position: number };
    expect(item2.position).toBe(1);

    // Invalid reorder permutation -> 400
    const badReorder = await app.request(`/api/v1/collections/${coll.id}/items/reorder`, {
      method: "PATCH",
      headers: authHeaders(bob),
      body: JSON.stringify({ itemIds: [item1.id] }),
    });
    expect(badReorder.status).toBe(400);

    // Valid reorder swaps positions cleanly
    const goodReorder = await app.request(`/api/v1/collections/${coll.id}/items/reorder`, {
      method: "PATCH",
      headers: authHeaders(bob),
      body: JSON.stringify({ itemIds: [item2.id, item1.id] }),
    });
    expect(goodReorder.status).toBe(200);
    const reorderedDetail = (await goodReorder.json()) as {
      items: Array<{ id: string; mediaItemId: string; position: number }>;
    };
    expect(reorderedDetail.items.map((i) => i.mediaItemId)).toEqual([tvId, movieId]);
    expect(reorderedDetail.items.map((i) => i.position)).toEqual([0, 1]);

    // ADMIN isolation: Alice cannot see, read, edit, or delete Bob's private collection
    const adminList = await app.request("/api/v1/collections", {
      headers: { cookie: `oryven_session=${admin.sessionCookie}` },
    });
    expect(adminList.status).toBe(200);
    expect(((await adminList.json()) as { items: unknown[] }).items).toHaveLength(0);

    expect(
      (
        await app.request(`/api/v1/collections/${coll.id}`, {
          headers: { cookie: `oryven_session=${admin.sessionCookie}` },
        })
      ).status,
    ).toBe(404);

    expect(
      (
        await app.request(`/api/v1/collections/${coll.id}`, {
          method: "PATCH",
          headers: authHeaders(admin),
          body: JSON.stringify({ name: "Hijacked" }),
        })
      ).status,
    ).toBe(404);

    expect(
      (
        await app.request(`/api/v1/collections/${coll.id}`, {
          method: "DELETE",
          headers: authHeaders(admin, false),
        })
      ).status,
    ).toBe(404);

    // Forged userId rejected (400 .strict())
    const forgedCreate = await app.request("/api/v1/collections", {
      method: "POST",
      headers: authHeaders(bob),
      body: JSON.stringify({ name: "Forged", userId: admin.userId }),
    });
    expect(forgedCreate.status).toBe(400);

    // ON DELETE RESTRICT: deleting media_items referenced by collection_items fails at PostgreSQL FK layer
    await expect(
      withSystemBypassRls(ownerConn.db, async (tx) => {
        await tx.delete(mediaItems).where(eq(mediaItems.id, movieId));
      }),
    ).rejects.toThrow();

    // Removing item re-compacts positions, deleting collection returns 204
    const removeRes = await app.request(`/api/v1/collections/${coll.id}/items/${item2.id}`, {
      method: "DELETE",
      headers: authHeaders(bob, false),
    });
    expect(removeRes.status).toBe(204);

    const afterRemove = (await (
      await app.request(`/api/v1/collections/${coll.id}`, {
        headers: { cookie: `oryven_session=${bob.sessionCookie}` },
      })
    ).json()) as { items: Array<{ id: string; position: number }> };
    expect(afterRemove.items).toHaveLength(1);
    expect(afterRemove.items[0]?.id).toBe(item1.id);
    expect(afterRemove.items[0]?.position).toBe(0);

    const deleteColl = await app.request(`/api/v1/collections/${coll.id}`, {
      method: "DELETE",
      headers: authHeaders(bob, false),
    });
    expect(deleteColl.status).toBe(204);
  });
});
