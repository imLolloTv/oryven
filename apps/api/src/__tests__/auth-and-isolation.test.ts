import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger } from "@oryven/config";
import {
  createDatabase,
  instanceState,
  mediaItems,
  oidcAuthStates,
  runMigrations,
  userIdentities,
  userMedia,
  userSessions,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { ensureInstanceBootstrapState } from "../modules/auth/bootstrap.ts";
import { sanitizeRedirectPath } from "../modules/auth/crypto.ts";
import type { OidcIdentityClaims, OidcProviderClient } from "../modules/auth/oidc.ts";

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
    const state = `test_state_${this.counter}_${crypto.randomUUID()}`;
    const nonce = `test_nonce_${this.counter}_${crypto.randomUUID()}`;
    const codeVerifier = `test_verifier_${this.counter}_${crypto.randomUUID()}`;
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

function extractCookieValue(setCookieHeader: string | null, cookieName: string): string {
  if (!setCookieHeader) {
    throw new Error("Missing Set-Cookie header");
  }
  const match = new RegExp(`${cookieName}=([^;]+)`).exec(setCookieHeader);
  if (!match?.[1]) {
    throw new Error(`Cookie ${cookieName} not found in Set-Cookie: ${setCookieHeader}`);
  }
  return match[1];
}

describe("Milestone 1 — Protected Bootstrap, OIDC Auth, CSRF, RBAC & Multi-User Isolation", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 5 },
  );
  const oidcProvider = new TestOidcProvider();
  const logger = createLogger({
    service: "oryven-api-m1-test",
    level: "error",
    sink: () => {},
  });

  let tempDataDir = "";

  function buildApp(options?: {
    publicRegistrationEnabled?: boolean;
    sessionCookieSecure?: boolean;
    authRateLimitMax?: number;
  }) {
    return createApp({
      version: "0.1.0-m1-test",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:5173",
      publicRegistrationEnabled: options?.publicRegistrationEnabled ?? false,
      telemetryEnabled: true,
      rateLimitMax: 500,
      authRateLimitMax: options?.authRateLimitMax ?? 50,
      rateLimitWindowMs: 60_000,
      logger,
      checkDatabase: appConn.checkConnection,
      db: appConn.db,
      oidcProvider,
      oidcRedirectUri: "http://localhost:8080/api/v1/auth/callback",
      dataDir: tempDataDir,
      sessionCookieName: "oryven_session",
      sessionCookieSecure: options?.sessionCookieSecure ?? false,
      sessionTtlSeconds: 3600,
    });
  }

  async function resetToUninitialized(configuredSetupToken?: string): Promise<string> {
    await withSystemBypassRls(ownerConn.db, async (tx) => {
      await tx.delete(userMedia);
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
      configuredSetupToken,
      logger,
    });

    if (configuredSetupToken) {
      return configuredSetupToken;
    }

    const tokenContent = await readFile(join(tempDataDir, "setup-token.txt"), "utf8");
    return tokenContent.trim();
  }

  async function bootstrapAdmin(
    app: ReturnType<typeof buildApp>,
    setupToken: string,
    code: string,
    claims: OidcIdentityClaims,
  ): Promise<{ cookie: string; setCookieHeader: string | null; callbackRes: Response }> {
    oidcProvider.queueNextIdentity(code, claims);

    const startRes = await app.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupToken, redirectTo: "/library" }),
    });
    expect(startRes.status).toBe(200);
    const startBody = (await startRes.json()) as { authorizationUrl: string };
    const state = new URL(startBody.authorizationUrl).searchParams.get("state") ?? "";

    const callbackRes = await app.request(
      `/api/v1/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
    );

    const setCookieHeader = callbackRes.headers.get("set-cookie");
    const cookie = setCookieHeader
      ? `oryven_session=${extractCookieValue(setCookieHeader, "oryven_session")}`
      : "";
    return { cookie, setCookieHeader, callbackRes };
  }

  async function loginViaOidc(
    app: ReturnType<typeof buildApp>,
    code: string,
    claims: OidcIdentityClaims,
  ): Promise<{ cookie: string; callbackRes: Response }> {
    oidcProvider.queueNextIdentity(code, claims);

    const loginRes = await app.request("/api/v1/auth/login?redirectTo=/library");
    expect(loginRes.status).toBe(302);
    const location = loginRes.headers.get("location") ?? "";
    const state = new URL(location).searchParams.get("state");
    expect(state).toBeTruthy();

    const callbackRes = await app.request(
      `/api/v1/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state ?? "")}`,
    );

    const setCookie = callbackRes.headers.get("set-cookie");
    const cookie = setCookie
      ? `oryven_session=${extractCookieValue(setCookie, "oryven_session")}`
      : "";
    return { cookie, callbackRes };
  }

  beforeAll(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), "oryven-m1-test-"));
    await runMigrations(OWNER_DATABASE_URL, {
      appRoleName: "oryven_app",
      appRolePassword: APP_ROLE_PASSWORD,
    });
  });

  beforeEach(async () => {
    await resetToUninitialized("oryven-test-setup-token-minimum-24-chars");
  });

  afterAll(async () => {
    await withSystemBypassRls(ownerConn.db, async (tx) => {
      await tx.delete(userMedia);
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

  it("blocks unauthorized public login while UNINITIALIZED and rejects invalid setup tokens", async () => {
    const app = buildApp({ publicRegistrationEnabled: true });

    const statusRes = await app.request("/api/v1/bootstrap/status");
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({ status: "UNINITIALIZED", oidcConfigured: true });

    // Public user cannot become ADMIN by calling /auth/login while UNINITIALIZED
    const publicLoginAttempt = await app.request("/api/v1/auth/login");
    expect(publicLoginAttempt.status).toBe(403);

    // Wrong setup token is rejected with 403
    const badBootstrap = await app.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupToken: "wrong-setup-token-at-least-16-chars" }),
    });
    expect(badBootstrap.status).toBe(403);

    // Confirm no user was created
    const userRows = await appConn.db.select({ id: users.id }).from(users);
    expect(userRows).toHaveLength(0);
  });

  it("completes atomic one-time bootstrap, prevents concurrent race & repeat bootstrap, and binds identities by (issuer, subject)", async () => {
    // Test auto-generated 0600 file setup token
    const generatedToken = await resetToUninitialized();
    expect(generatedToken.length).toBeGreaterThanOrEqual(32);

    const closedApp = buildApp({ publicRegistrationEnabled: false, sessionCookieSecure: true });

    // Start two concurrent bootstrap flows with the same setup token before either finishes
    oidcProvider.queueNextIdentity("race-1", {
      issuer: "https://idp.example.test",
      subject: "sub-admin-race-1",
      email: "shared@example.com",
      preferredUsername: "alice",
      displayName: "Alice Admin",
      avatarUrl: null,
    });
    oidcProvider.queueNextIdentity("race-2", {
      issuer: "https://idp.example.test",
      subject: "sub-admin-race-2",
      email: "attacker@example.com",
      preferredUsername: "eve",
      displayName: "Eve Attacker",
      avatarUrl: null,
    });

    const start1 = await closedApp.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupToken: generatedToken, redirectTo: "/library" }),
    });
    const start2 = await closedApp.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupToken: generatedToken, redirectTo: "/library" }),
    });
    expect(start1.status).toBe(200);
    expect(start2.status).toBe(200);

    const state1 =
      new URL(
        ((await start1.json()) as { authorizationUrl: string }).authorizationUrl,
      ).searchParams.get("state") ?? "";
    const state2 =
      new URL(
        ((await start2.json()) as { authorizationUrl: string }).authorizationUrl,
      ).searchParams.get("state") ?? "";

    // Fire both callbacks concurrently -> exactly ONE wins (302), the other fails (409)
    const [cb1, cb2] = await Promise.all([
      closedApp.request(`/api/v1/auth/callback?code=race-1&state=${encodeURIComponent(state1)}`),
      closedApp.request(`/api/v1/auth/callback?code=race-2&state=${encodeURIComponent(state2)}`),
    ]);

    const statuses = [cb1.status, cb2.status].sort();
    expect(statuses).toEqual([302, 409]);

    const winner = cb1.status === 302 ? cb1 : cb2;
    const setCookieHeader = winner.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("SameSite=Lax");
    expect(setCookieHeader).toContain("Secure");

    const adminCookie = `oryven_session=${extractCookieValue(setCookieHeader, "oryven_session")}`;

    // State is now INITIALIZED and setup_token_hash is cleared
    const statusAfter = await closedApp.request("/api/v1/bootstrap/status");
    expect(await statusAfter.json()).toEqual({ status: "INITIALIZED", oidcConfigured: true });

    const dbState = await appConn.db
      .select()
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    expect(dbState[0]?.status).toBe("INITIALIZED");
    expect(dbState[0]?.setupTokenHash).toBeNull();

    // Repeat bootstrap attempt is permanently rejected with 409 CONFLICT
    const repeatBootstrap = await closedApp.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupToken: generatedToken }),
    });
    expect(repeatBootstrap.status).toBe(409);

    // Public registration disabled blocks new (issuer, subject)
    const blockedLogin = await loginViaOidc(closedApp, "code-blocked", {
      issuer: "https://idp.example.test",
      subject: "sub-user-2",
      email: "shared@example.com",
      preferredUsername: "bob",
      displayName: "Bob User",
      avatarUrl: null,
    });
    expect(blockedLogin.callbackRes.status).toBe(403);

    // Same email with different (issuer, subject) under PUBLIC_REGISTRATION_ENABLED=true creates separate USER
    const openApp = buildApp({ publicRegistrationEnabled: true });
    const user2Login = await loginViaOidc(openApp, "code-user2", {
      issuer: "https://idp.example.test",
      subject: "sub-user-2",
      email: "shared@example.com",
      preferredUsername: "alice",
      displayName: "Bob User",
      avatarUrl: null,
    });
    expect(user2Login.callbackRes.status).toBe(302);

    const adminMe = (await (
      await openApp.request("/api/v1/auth/me", { headers: { Cookie: adminCookie } })
    ).json()) as { user: { id: string; role: string } };
    const user2Me = (await (
      await openApp.request("/api/v1/auth/me", { headers: { Cookie: user2Login.cookie } })
    ).json()) as { user: { id: string; role: string } };

    expect(adminMe.user.role).toBe("OWNER");
    expect(user2Me.user.role).toBe("USER");
    expect(user2Me.user.id).not.toBe(adminMe.user.id);
  });

  it("rejects unauthenticated access, enforces CSRF on cookie mutations, and rate-limits auth/bootstrap routes", async () => {
    const app = buildApp({ publicRegistrationEnabled: true, authRateLimitMax: 5 });

    for (const path of [
      "/api/v1/auth/me",
      "/api/v1/users/me",
      "/api/v1/catalog",
      "/api/v1/library",
      "/api/v1/admin/users",
    ]) {
      const res = await app.request(path);
      expect(res.status).toBe(401);
    }

    // bootstrapAdmin consumes 2 auth-bucket requests (/bootstrap/start + /auth/callback)
    const admin = await bootstrapAdmin(
      app,
      "oryven-test-setup-token-minimum-24-chars",
      "adm-csrf",
      {
        issuer: "https://idp.example.test",
        subject: "sub-adm-csrf",
        email: "adm@example.com",
        preferredUsername: "admin",
        displayName: "Admin",
        avatarUrl: null,
      },
    );

    // Cross-origin mutative cookie request is rejected with 403 by CSRF middleware
    const csrfBlocked = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        Cookie: admin.cookie,
        Origin: "https://evil.attacker.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ displayName: "Hacked" }),
    });
    expect(csrfBlocked.status).toBe(403);

    // Same-origin mutative cookie request succeeds
    const csrfAllowed = await app.request("/api/v1/users/me", {
      method: "PATCH",
      headers: {
        Cookie: admin.cookie,
        Origin: "http://localhost:8080",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ displayName: "Admin Updated" }),
    });
    expect(csrfAllowed.status).toBe(200);

    // Auth rate limit triggers 429 after authRateLimitMax requests
    const r1 = await app.request("/api/v1/auth/login");
    const r2 = await app.request("/api/v1/auth/login");
    const r3 = await app.request("/api/v1/auth/login");
    const r4 = await app.request("/api/v1/auth/login");
    expect([r1.status, r2.status, r3.status]).toEqual([302, 302, 302]);
    expect(r4.status).toBe(429);
  });

  it("prevents ADMIN from reading or modifying another user's personal library and blocks IDOR / forged headers", async () => {
    const app = buildApp({ publicRegistrationEnabled: true });

    const admin = await bootstrapAdmin(app, "oryven-test-setup-token-minimum-24-chars", "adm-1", {
      issuer: "https://idp.example.test",
      subject: "sub-adm-1",
      email: "adm@example.com",
      preferredUsername: "admin",
      displayName: "Admin",
      avatarUrl: null,
    });

    const userB = await loginViaOidc(app, "ub-1", {
      issuer: "https://idp.example.test",
      subject: "sub-b-1",
      email: "b@example.com",
      preferredUsername: "user_b",
      displayName: "User B",
      avatarUrl: null,
    });

    const catalogRes = await app.request("/api/v1/catalog", {
      method: "POST",
      headers: {
        Cookie: userB.cookie,
        Origin: "http://localhost:8080",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mediaType: "movie",
        title: "Arrival",
        releaseDate: "2016-11-11",
        externalIds: [{ provider: "tmdb", namespace: "movie", externalId: "329865" }],
      }),
    });
    expect(catalogRes.status).toBe(201);
    const catalogItem = (await catalogRes.json()) as { id: string };

    const addB = await app.request("/api/v1/library", {
      method: "POST",
      headers: {
        Cookie: userB.cookie,
        Origin: "http://localhost:8080",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mediaItemId: catalogItem.id,
        status: "completed",
        rating: 9.0,
        notes: "User B private personal note",
      }),
    });
    expect(addB.status).toBe(201);
    const entryB = (await addB.json()) as { id: string; userId: string };

    // ADMIN cannot see User B's personal library entries (even with forged headers)
    const adminListLib = await app.request("/api/v1/library", {
      headers: {
        Cookie: admin.cookie,
        "X-User-Id": entryB.userId,
        "X-Bypass-Rls": "on",
      },
    });
    expect(adminListLib.status).toBe(200);
    const adminLibBody = (await adminListLib.json()) as { items: unknown[] };
    expect(adminLibBody.items).toHaveLength(0);

    // ADMIN cannot GET, PATCH, or DELETE User B's library entry -> 404
    expect(
      (await app.request(`/api/v1/library/${entryB.id}`, { headers: { Cookie: admin.cookie } }))
        .status,
    ).toBe(404);
    expect(
      (
        await app.request(`/api/v1/library/${entryB.id}`, {
          method: "PATCH",
          headers: {
            Cookie: admin.cookie,
            Origin: "http://localhost:8080",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ notes: "admin overwrite" }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await app.request(`/api/v1/library/${entryB.id}`, {
          method: "DELETE",
          headers: { Cookie: admin.cookie, Origin: "http://localhost:8080" },
        })
      ).status,
    ).toBe(404);

    // Forged userId in body is rejected by strict Zod schema
    const forgedRes = await app.request("/api/v1/library", {
      method: "POST",
      headers: {
        Cookie: admin.cookie,
        Origin: "http://localhost:8080",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId: entryB.userId,
        mediaItemId: catalogItem.id,
        status: "planned",
      }),
    });
    expect(forgedRes.status).toBe(400);
  });

  it("rejects replayed OIDC state, revokes sessions, protects last ADMIN, and sanitizes redirects", async () => {
    const app = buildApp({ publicRegistrationEnabled: true });

    expect(sanitizeRedirectPath("https://evil.example/steal")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeRedirectPath("\\evil")).toBe("/");
    expect(sanitizeRedirectPath("/library?tab=movies")).toBe("/library?tab=movies");

    const admin = await bootstrapAdmin(
      app,
      "oryven-test-setup-token-minimum-24-chars",
      "adm-sess",
      {
        issuer: "https://idp.example.test",
        subject: "sub-adm-sess",
        email: "adm@example.com",
        preferredUsername: "admin",
        displayName: "Admin",
        avatarUrl: null,
      },
    );

    // Replay check on login state
    oidcProvider.queueNextIdentity("u1-code", {
      issuer: "https://idp.example.test",
      subject: "sub-u1",
      email: "u1@example.com",
      preferredUsername: "u1",
      displayName: "User 1",
      avatarUrl: null,
    });
    const loginRes = await app.request("/api/v1/auth/login");
    const state = new URL(loginRes.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const cb1 = await app.request(`/api/v1/auth/callback?code=u1-code&state=${state}`);
    expect(cb1.status).toBe(302);
    const cookieU1 = `oryven_session=${extractCookieValue(cb1.headers.get("set-cookie"), "oryven_session")}`;

    const replay = await app.request(`/api/v1/auth/callback?code=u1-code&state=${state}`);
    expect(replay.status).toBe(400);

    // Non-admin blocked from /api/v1/admin/users
    expect(
      (await app.request("/api/v1/admin/users", { headers: { Cookie: cookieU1 } })).status,
    ).toBe(403);

    // Bootstrap OWNER cannot be demoted or deactivated (403)
    const listRes = await app.request("/api/v1/admin/users", {
      headers: { Cookie: admin.cookie },
    });
    const listBody = (await listRes.json()) as { items: Array<{ id: string; role: string }> };
    const ownerUser = listBody.items.find((u) => u.role === "OWNER");
    const regularUser = listBody.items.find((u) => u.role === "USER");

    expect(
      (
        await app.request(`/api/v1/admin/users/${ownerUser?.id}`, {
          method: "PATCH",
          headers: {
            Cookie: admin.cookie,
            Origin: "http://localhost:8080",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ role: "USER" }),
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await app.request(`/api/v1/admin/users/${ownerUser?.id}`, {
          method: "PATCH",
          headers: {
            Cookie: admin.cookie,
            Origin: "http://localhost:8080",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ isActive: false }),
        })
      ).status,
    ).toBe(403);

    // Deactivating regularUser immediately invalidates their active session
    expect(
      (
        await app.request(`/api/v1/admin/users/${regularUser?.id}`, {
          method: "PATCH",
          headers: {
            Cookie: admin.cookie,
            Origin: "http://localhost:8080",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ isActive: false }),
        })
      ).status,
    ).toBe(200);
    expect((await app.request("/api/v1/auth/me", { headers: { Cookie: cookieU1 } })).status).toBe(
      401,
    );

    // Logout revokes admin session
    expect(
      (
        await app.request("/api/v1/auth/logout", {
          method: "POST",
          headers: { Cookie: admin.cookie, Origin: "http://localhost:8080" },
        })
      ).status,
    ).toBe(204);
    expect(
      (await app.request("/api/v1/auth/me", { headers: { Cookie: admin.cookie } })).status,
    ).toBe(401);
  });
});
