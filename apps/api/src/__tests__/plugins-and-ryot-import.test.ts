import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger } from "@oryven/config";
import {
  collectionItems,
  collections,
  createDatabase,
  importErrors,
  importJobs,
  installedPlugins,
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
  pluginAuditLogs,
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
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { ensureInstanceBootstrapState } from "../modules/auth/bootstrap.ts";
import type { OidcIdentityClaims, OidcProviderClient } from "../modules/auth/oidc.ts";
import type { TmdbAdapterClient, TmdbMovieData, TmdbSearchPage } from "../modules/movies/tmdb.ts";
import { RYOT_IMPORTER_MANIFEST } from "../modules/plugins/ryot-importer.ts";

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
    const state = `m6_state_${this.counter}_${crypto.randomUUID()}`;
    return {
      authorizationUrl: `https://idp.example.test/authorize?state=${state}`,
      state,
      nonce: `m6_nonce_${this.counter}`,
      codeVerifier: `m6_verifier_${this.counter}`,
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

describe("Milestone 6 — Out-of-Process Plugin Host, Scoped Tokens & Dedicated Ryot Importer (PD-042)", () => {
  const ownerConn = createDatabase(OWNER_DATABASE_URL, { maxConnections: 2 });
  const appConn = createDatabase(
    buildAppRoleUrl(OWNER_DATABASE_URL, "oryven_app", APP_ROLE_PASSWORD),
    { maxConnections: 5 },
  );
  const oidcProvider = new TestOidcProvider();
  const tmdbAdapter = new FakeTmdbAdapter();
  const logger = createLogger({ service: "oryven-api-m6-test", level: "error", sink: () => {} });
  let tempDataDir = "";

  function buildApp() {
    return createApp({
      version: "1.0.0-rc.1",
      appUrl: "http://localhost:8080",
      corsOrigin: "http://localhost:5173",
      publicRegistrationEnabled: true,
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
      await tx.delete(importErrors);
      await tx.delete(importJobs);
      await tx.delete(pluginAuditLogs);
      await tx.delete(installedPlugins);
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
    oidcProvider.queueNextIdentity("m6_admin", {
      issuer: "https://idp.example.test",
      subject: "m6-admin-sub",
      preferredUsername: "admin_m6",
      displayName: "Admin M6",
      email: null,
      avatarUrl: null,
    });
    const startRes = await app.request("/api/v1/bootstrap/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setupToken }),
    });
    const state =
      new URL(
        ((await startRes.json()) as { authorizationUrl: string }).authorizationUrl,
      ).searchParams.get("state") ?? "";
    const cbRes = await app.request(`/api/v1/auth/callback?code=m6_admin&state=${state}`);
    return extractCookieValue(cbRes.headers.get("set-cookie"), "oryven_session");
  }

  const hdrs = (cookie: string, json = true) => ({
    cookie: `oryven_session=${cookie}`,
    origin: "http://localhost:8080",
    ...(json ? { "content-type": "application/json" } : {}),
  });

  beforeAll(async () => {
    tempDataDir = await mkdtemp(join(tmpdir(), "oryven-m6-test-"));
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

  it("enforces manifest validation, explicit permission approval, revocable scoped tokens, idempotent Ryot import, and data preservation on uninstall", async () => {
    const setupToken = await cleanDatabase();
    const app = buildApp();
    const adminCookie = await bootstrapAdmin(app, setupToken);

    // 1. Invalid manifest rejected
    const badInstall = await app.request("/api/v1/admin/plugins/install", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ manifest: { id: "INVALID ID!" } }),
    });
    expect(badInstall.status).toBe(400);

    // 2. Ryot import blocked before plugin is installed & activated (PD-042)
    const ryotPayload = {
      media: [
        {
          source_id: "27205",
          lot: "movie",
          title: "Inception",
          seen_history: [
            { ended_on: "2024-05-01T20:00:00Z" },
            { ended_on: "2025-02-14T21:00:00Z" },
          ],
          reviews: [{ rating: 90, review: { text: "Imported from Ryot" } }],
          collections: ["Watchlist", "Mind Benders"],
        },
      ],
    };

    const blockedImport = await app.request("/api/v1/imports/ryot", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ payload: ryotPayload, dryRun: false }),
    });
    expect(blockedImport.status).toBe(403);

    // 3. Install Ryot importer -> requires explicit permission approval before activation
    const installRes = await app.request("/api/v1/admin/plugins/install", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ builtinId: RYOT_IMPORTER_MANIFEST.id }),
    });
    expect(installRes.status).toBe(201);

    const partialApprove = await app.request(
      `/api/v1/admin/plugins/${RYOT_IMPORTER_MANIFEST.id}/activate`,
      {
        method: "POST",
        headers: hdrs(adminCookie),
        body: JSON.stringify({ approvedPermissions: ["media.read"] }),
      },
    );
    expect(partialApprove.status).toBe(400);

    const activateRes = await app.request(
      `/api/v1/admin/plugins/${RYOT_IMPORTER_MANIFEST.id}/activate`,
      {
        method: "POST",
        headers: hdrs(adminCookie),
        body: JSON.stringify({ approvedPermissions: RYOT_IMPORTER_MANIFEST.permissions }),
      },
    );
    expect(activateRes.status).toBe(200);
    const { scopedToken } = (await activateRes.json()) as { scopedToken: string };
    expect(scopedToken.startsWith("oryven_plg_")).toBe(true);

    // 4. Scoped plugin token authenticates against /api/v1/plugins/self and UI extension is exposed
    const selfRes = await app.request("/api/v1/plugins/self", {
      headers: { authorization: `Bearer ${scopedToken}` },
    });
    expect(selfRes.status).toBe(200);

    const uiExtRes = await app.request("/api/v1/plugins/ui-extensions", {
      headers: { cookie: `oryven_session=${adminCookie}` },
    });
    expect(uiExtRes.status).toBe(200);
    const uiExts = (await uiExtRes.json()) as { items: Array<{ pluginId: string; point: string }> };
    expect(
      uiExts.items.some(
        (e) => e.pluginId === RYOT_IMPORTER_MANIFEST.id && e.point === "settings.page",
      ),
    ).toBe(true);

    // 5. Dry-run preview followed by TWO real imports -> 100% idempotent (2 watches, not 4!)
    const dryRes = await app.request("/api/v1/imports/ryot", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ payload: ryotPayload, dryRun: true }),
    });
    expect(dryRes.status).toBe(200);
    expect(((await dryRes.json()) as { importedItems: number }).importedItems).toBe(1);

    const run1 = await app.request("/api/v1/imports/ryot", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ payload: ryotPayload, dryRun: false }),
    });
    expect(run1.status).toBe(200);

    const run2 = await app.request("/api/v1/imports/ryot", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ payload: ryotPayload, dryRun: false }),
    });
    expect(run2.status).toBe(200);

    const acts = (await (
      await app.request("/api/v1/activity", {
        headers: { cookie: `oryven_session=${adminCookie}` },
      })
    ).json()) as { items: unknown[] };
    expect(acts.items).toHaveLength(2);

    // 6. Deactivate revokes scoped token immediately; uninstall preserves imported user data
    await app.request(`/api/v1/admin/plugins/${RYOT_IMPORTER_MANIFEST.id}/deactivate`, {
      method: "POST",
      headers: hdrs(adminCookie, false),
    });
    const revokedRes = await app.request("/api/v1/plugins/self", {
      headers: { authorization: `Bearer ${scopedToken}` },
    });
    expect(revokedRes.status).toBe(401);

    const uninstallRes = await app.request(`/api/v1/admin/plugins/${RYOT_IMPORTER_MANIFEST.id}`, {
      method: "DELETE",
      headers: hdrs(adminCookie, false),
    });
    expect(uninstallRes.status).toBe(204);

    // Imported user library & watch history remain intact after uninstall
    const actsAfterUninstall = (await (
      await app.request("/api/v1/activity", {
        headers: { cookie: `oryven_session=${adminCookie}` },
      })
    ).json()) as { items: unknown[] };
    expect(actsAfterUninstall.items).toHaveLength(2);
  });
});
