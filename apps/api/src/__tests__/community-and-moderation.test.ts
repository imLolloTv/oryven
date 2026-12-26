import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger } from "@oryven/config";
import {
  collectionCollaborators,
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
  moderationActions,
  moderationAppeals,
  moderationReports,
  movieDetails,
  oidcAuthStates,
  pollOptions,
  polls,
  pollVotes,
  registrationInvites,
  reviews,
  runMigrations,
  socialComments,
  socialReactions,
  tvEpisodes,
  tvSeasons,
  tvShowDetails,
  userBlocks,
  userFollows,
  userFriendships,
  userGoals,
  userIdentities,
  userMedia,
  userMutes,
  userPrivacySettings,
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
    const state = `m5_state_${this.counter}_${crypto.randomUUID()}`;
    return {
      authorizationUrl: `https://idp.example.test/authorize?state=${state}`,
      state,
      nonce: `m5_nonce_${this.counter}`,
      codeVerifier: `m5_verifier_${this.counter}`,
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
      genres: [],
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

describe("Milestone 5 — Community, Privacy, Strict Reciprocal Block, Polls & Moderation", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 5 },
  );
  const oidcProvider = new TestOidcProvider();
  const tmdbAdapter = new FakeTmdbAdapter();
  const logger = createLogger({ service: "oryven-api-m5-test", level: "error", sink: () => {} });
  let tempDataDir = "";

  function buildApp() {
    return createApp({
      version: "0.1.0-m5-test",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:5173",
      publicRegistrationEnabled: true,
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
      await tx.delete(moderationAppeals);
      await tx.delete(moderationActions);
      await tx.delete(moderationReports);
      await tx.delete(pollVotes);
      await tx.delete(pollOptions);
      await tx.delete(polls);
      await tx.delete(socialReactions);
      await tx.delete(socialComments);
      await tx.delete(reviews);
      await tx.delete(collectionCollaborators);
      await tx.delete(userMutes);
      await tx.delete(userBlocks);
      await tx.delete(userFriendships);
      await tx.delete(userFollows);
      await tx.delete(userPrivacySettings);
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

  async function loginAs(
    app: ReturnType<typeof buildApp>,
    code: string,
    username: string,
    setupToken?: string,
  ): Promise<{ cookie: string; userId: string }> {
    oidcProvider.queueNextIdentity(code, {
      issuer: "https://idp.example.test",
      subject: `sub-${username}`,
      preferredUsername: username,
      displayName: username,
      email: null,
      avatarUrl: null,
    });
    let cbRes: Response;
    if (setupToken) {
      const startRes = await app.request("/api/v1/bootstrap/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ setupToken }),
      });
      const state =
        new URL(
          ((await startRes.json()) as { authorizationUrl: string }).authorizationUrl,
        ).searchParams.get("state") ?? "";
      cbRes = await app.request(`/api/v1/auth/callback?code=${code}&state=${state}`);
    } else {
      const loginRes = await app.request("/api/v1/auth/login");
      const state = new URL(loginRes.headers.get("location") ?? "").searchParams.get("state") ?? "";
      cbRes = await app.request(`/api/v1/auth/callback?code=${code}&state=${state}`);
    }
    const cookie = extractCookieValue(cbRes.headers.get("set-cookie"), "oryven_session");
    const me = (await (
      await app.request("/api/v1/auth/me", { headers: { cookie: `oryven_session=${cookie}` } })
    ).json()) as { user: { id: string } };
    return { cookie, userId: me.user.id };
  }

  const hdrs = (cookie: string, json = true) => ({
    cookie: `oryven_session=${cookie}`,
    origin: "http://localhost:8080",
    ...(json ? { "content-type": "application/json" } : {}),
  });

  beforeAll(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), "oryven-m5-test-"));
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

  it("enforces X-Robots-Tag, zero anonymous access, section privacy, strict reciprocal block, polls, ranked feed, and moderation", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp();

    // Zero anonymous access & X-Robots-Tag header (PD-028)
    const anonFeed = await app.request("/api/v1/community/feed");
    expect(anonFeed.status).toBe(401);
    expect(anonFeed.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");

    const alice = await loginAs(app, "m5_alice", "alice_m5", setupToken);
    const bob = await loginAs(app, "m5_bob", "bob_m5");

    // 1. Default privacy (#36): profile/activity/reviews=community, library=followers, lists=friends, autoPublishActivity=false
    const privRes = await app.request("/api/v1/community/privacy", {
      headers: { cookie: `oryven_session=${bob.cookie}` },
    });
    const priv = (await privRes.json()) as {
      profileVisibility: string;
      libraryVisibility: string;
      activityVisibility: string;
      reviewsVisibility: string;
      listsVisibility: string;
      autoPublishActivity: boolean;
    };
    expect(priv.profileVisibility).toBe("community");
    expect(priv.libraryVisibility).toBe("followers");
    expect(priv.activityVisibility).toBe("community");
    expect(priv.reviewsVisibility).toBe("community");
    expect(priv.listsVisibility).toBe("friends");
    expect(priv.autoPublishActivity).toBe(false);

    // 2. Bob enables community reviews + follow approval (PD-030), publishes review + poll
    await app.request("/api/v1/community/privacy", {
      method: "PATCH",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({ reviewsVisibility: "community", requireFollowApproval: true }),
    });

    const followRes = await app.request(`/api/v1/community/users/${bob.userId}/follow`, {
      method: "POST",
      headers: hdrs(alice.cookie, false),
    });
    const initialFollow = (await followRes.json()) as { id: string; status: string };
    expect(initialFollow.status).toBe("pending");

    const imp = await app.request("/api/v1/movies/tmdb/27205/import", {
      method: "POST",
      headers: hdrs(bob.cookie, false),
    });
    const movieId = ((await imp.json()) as { item: { id: string } }).item.id;

    const revRes = await app.request("/api/v1/community/reviews", {
      method: "POST",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({
        mediaItemId: movieId,
        rating: 9.0,
        body: "Brilliant puzzle-box cinema.",
        visibility: "community",
      }),
    });
    expect(revRes.status).toBe(200);
    const reviewId = ((await revRes.json()) as { id: string }).id;

    // Ranked feed returns explainable rankReason (PD-032)
    const feedRes = await app.request("/api/v1/community/feed?mode=ranked&scope=discover", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    const feedJson = (await feedRes.json()) as {
      items: Array<{ targetId: string; rankReason: string | null }>;
    };
    expect(feedJson.items.some((i) => i.targetId === reviewId && Boolean(i.rankReason))).toBe(true);

    // 3. Polls removed from Community (#73)
    const pollRes = await app.request("/api/v1/community/polls", {
      method: "GET",
      headers: hdrs(bob.cookie),
    });
    expect(pollRes.status).toBe(404);

    // 4. Moderation (PD-038): Alice reports Bob's review -> Admin hides review & logs audit -> Bob appeals
    const repRes = await app.request("/api/v1/moderation/reports", {
      method: "POST",
      headers: hdrs(alice.cookie),
      body: JSON.stringify({
        targetType: "review",
        targetId: reviewId,
        category: "spoilers",
        reason: "Unmarked ending spoiler",
      }),
    });
    expect(repRes.status).toBe(201);
    const reportId = ((await repRes.json()) as { id: string }).id;

    const resolveRes = await app.request(`/api/v1/moderation/reports/${reportId}/resolve`, {
      method: "POST",
      headers: hdrs(alice.cookie),
      body: JSON.stringify({ action: "hide_content", reason: "Confirmed unmarked spoiler" }),
    });
    expect(resolveRes.status).toBe(200);
    const actionId = ((await resolveRes.json()) as { actionId: string }).actionId;

    const appealRes = await app.request("/api/v1/moderation/appeals", {
      method: "POST",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({ actionId, reason: "I will add spoiler tag" }),
    });
    expect(appealRes.status).toBe(201);

    // 4b. Privacy regression checks (v1.1.0 audit):
    // - reviewsVisibility=followers hides community reviews from non-followers in list & feed
    await app.request("/api/v1/community/privacy", {
      method: "PATCH",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({
        reviewsVisibility: "followers",
        listsVisibility: "community",
      }),
    });

    const revListNonFollower = await app.request("/api/v1/community/reviews", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    const revListJson = (await revListNonFollower.json()) as {
      items: Array<{ id: string }>;
    };
    expect(revListJson.items.some((r) => r.id === reviewId)).toBe(false);

    const feedNonFollower = await app.request(
      "/api/v1/community/feed?mode=chronological&scope=discover",
      {
        headers: { cookie: `oryven_session=${alice.cookie}` },
      },
    );
    const feedNonFollowerJson = (await feedNonFollower.json()) as {
      items: Array<{ targetId: string }>;
    };
    expect(feedNonFollowerJson.items.some((i) => i.targetId === reviewId)).toBe(false);

    const acceptFollow = await app.request(`/api/v1/community/follows/${initialFollow.id}/accept`, {
      method: "POST",
      headers: hdrs(bob.cookie),
    });
    expect(acceptFollow.status).toBe(200);
    const repeatedFollow = await app.request(`/api/v1/community/users/${bob.userId}/follow`, {
      method: "POST",
      headers: hdrs(alice.cookie, false),
    });
    expect(((await repeatedFollow.json()) as { status: string }).status).toBe("accepted");

    // - friends-visibility collection is not exposed on profile to non-friends
    const friendsColRes = await app.request("/api/v1/collections", {
      method: "POST",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({
        name: "Friends Only List",
        visibility: "friends",
      }),
    });
    expect(friendsColRes.status).toBe(201);
    const friendsColId = ((await friendsColRes.json()) as { id: string }).id;

    const aliceViewsBobBeforeBlock = await app.request("/api/v1/community/profiles/bob_m5", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(aliceViewsBobBeforeBlock.status).toBe(200);
    const bobProfileBeforeBlock = (await aliceViewsBobBeforeBlock.json()) as {
      collections: Array<{ id: string }>;
    };
    expect(bobProfileBeforeBlock.collections.some((col) => col.id === friendsColId)).toBe(false);

    const friendRequest = await app.request(`/api/v1/community/users/${bob.userId}/friend`, {
      method: "POST",
      headers: hdrs(alice.cookie),
    });
    expect(friendRequest.status).toBe(200);
    const friendAccept = await app.request(`/api/v1/community/users/${alice.userId}/friend`, {
      method: "POST",
      headers: hdrs(bob.cookie),
    });
    expect(((await friendAccept.json()) as { status: string }).status).toBe("accepted");
    const repeatedFriend = await app.request(`/api/v1/community/users/${bob.userId}/friend`, {
      method: "POST",
      headers: hdrs(alice.cookie),
    });
    expect(((await repeatedFriend.json()) as { status: string }).status).toBe("accepted");

    // - shared private collection collaboration is severed when owner blocks collaborator
    const sharedColRes = await app.request("/api/v1/collections", {
      method: "POST",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({
        name: "Shared Private List",
        visibility: "private",
      }),
    });
    expect(sharedColRes.status).toBe(201);
    const sharedColId = ((await sharedColRes.json()) as { id: string }).id;

    const addCollabRes = await app.request(`/api/v1/collections/${sharedColId}/collaborators`, {
      method: "POST",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({ username: "alice_m5", role: "editor" }),
    });
    expect(addCollabRes.status).toBe(201);

    const aliceReadsSharedBefore = await app.request(`/api/v1/collections/${sharedColId}`, {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(aliceReadsSharedBefore.status).toBe(200);

    // 5. Strict reciprocal block (PD-031): Bob blocks Alice -> mutual invisibility & severed collaboration
    await app.request(`/api/v1/community/users/${alice.userId}/block`, {
      method: "POST",
      headers: hdrs(bob.cookie, false),
    });

    const aliceReadsSharedAfter = await app.request(`/api/v1/collections/${sharedColId}`, {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(aliceReadsSharedAfter.status).toBe(404);

    const aliceViewsBob = await app.request("/api/v1/community/profiles/bob_m5", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(aliceViewsBob.status).toBe(404);

    const bobViewsAlice = await app.request("/api/v1/community/profiles/alice_m5", {
      headers: { cookie: `oryven_session=${bob.cookie}` },
    });
    expect(bobViewsAlice.status).toBe(404);
  });

  it("handles protected profiles (#215), concurrent cross friend requests (#217), and following feed without global limit starvation (#223)", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp();

    const alice = await loginAs(app, "m5_reg_alice", "alice_reg", setupToken);
    const bob = await loginAs(app, "m5_reg_bob", "bob_reg");
    const charlie = await loginAs(app, "m5_reg_charlie", "charlie_reg");

    // #215: followers-only profile is discoverable as a minimal card so follow requests can be sent
    await app.request("/api/v1/community/privacy", {
      method: "PATCH",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({
        profileVisibility: "followers",
        requireFollowApproval: true,
        bio: "Hidden bio until followed",
      }),
    });

    const minimalProfileRes = await app.request("/api/v1/community/profiles/bob_reg", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(minimalProfileRes.status).toBe(200);
    const minimalProfile = (await minimalProfileRes.json()) as {
      member: { bio: string | null };
      visibleSections: { library: boolean; activity: boolean; reviews: boolean; lists: boolean };
    };
    expect(minimalProfile.member.bio).toBeNull();
    expect(minimalProfile.visibleSections).toEqual({
      library: false,
      activity: false,
      reviews: false,
      lists: false,
    });

    // #215: strictly private profile returns 404 and rejects API follow/friend with 403
    await app.request("/api/v1/community/privacy", {
      method: "PATCH",
      headers: hdrs(charlie.cookie),
      body: JSON.stringify({ profileVisibility: "private" }),
    });
    const privateProfileRes = await app.request("/api/v1/community/profiles/charlie_reg", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(privateProfileRes.status).toBe(404);
    const privateFollowRes = await app.request(`/api/v1/community/users/${charlie.userId}/follow`, {
      method: "POST",
      headers: hdrs(alice.cookie, false),
    });
    expect(privateFollowRes.status).toBe(403);

    // #217: simultaneous cross friend requests resolve to one accepted friendship row
    const [reqAB, reqBA] = await Promise.all([
      app.request(`/api/v1/community/users/${bob.userId}/friend`, {
        method: "POST",
        headers: hdrs(alice.cookie, false),
      }),
      app.request(`/api/v1/community/users/${alice.userId}/friend`, {
        method: "POST",
        headers: hdrs(bob.cookie, false),
      }),
    ]);
    expect(reqAB.status).toBe(200);
    expect(reqBA.status).toBe(200);
    const friendshipRows = await withSystemBypassRls(ownerConn.db, (tx) =>
      tx.select().from(userFriendships),
    );
    expect(friendshipRows).toHaveLength(1);
    expect(friendshipRows[0]?.status).toBe("accepted");

    // #223: following feed filters by allowed authors before limit(30)
    const [media] = await withSystemBypassRls(ownerConn.db, (tx) =>
      tx
        .insert(mediaItems)
        .values({ mediaType: "movie", title: "Feed Starvation Test Movie" })
        .returning({ id: mediaItems.id }),
    );
    const mediaId = media?.id ?? "";
    expect(mediaId).toBeTruthy();

    const bobReviewRes = await app.request("/api/v1/community/reviews", {
      method: "POST",
      headers: hdrs(bob.cookie),
      body: JSON.stringify({
        mediaItemId: mediaId,
        rating: 8.5,
        body: "Bob's older review that must still appear in Alice's following feed",
        visibility: "community",
      }),
    });
    expect(bobReviewRes.status).toBe(200);
    const bobReviewId = ((await bobReviewRes.json()) as { id: string }).id;

    // Insert 35 newer reviews from Charlie (not followed by Alice) on distinct media items
    await withSystemBypassRls(ownerConn.db, async (tx) => {
      const now = Date.now();
      for (let i = 0; i < 35; i += 1) {
        const [charlieMedia] = await tx
          .insert(mediaItems)
          .values({ mediaType: "movie", title: `Charlie Movie ${i}` })
          .returning({ id: mediaItems.id });
        if (!charlieMedia) continue;
        await tx.insert(reviews).values({
          userId: charlie.userId,
          mediaItemId: charlieMedia.id,
          body: `Charlie global review ${i}`,
          visibility: "community",
          createdAt: new Date(now + (i + 1) * 1000),
          updatedAt: new Date(now + (i + 1) * 1000),
        });
      }
    });

    const followingFeedRes = await app.request("/api/v1/community/feed?scope=following", {
      headers: { cookie: `oryven_session=${alice.cookie}` },
    });
    expect(followingFeedRes.status).toBe(200);
    const followingFeed = (await followingFeedRes.json()) as {
      items: Array<{ targetId: string }>;
    };
    expect(followingFeed.items.some((item) => item.targetId === bobReviewId)).toBe(true);
  });
});
