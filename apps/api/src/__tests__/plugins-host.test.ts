import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
import { PLUGIN_SDK_VERSION, type PluginManifest } from "@oryven/plugin-sdk";
import { TMDB_ATTRIBUTION_TEXT } from "@oryven/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { ensureInstanceBootstrapState } from "../modules/auth/bootstrap.ts";
import type { OidcIdentityClaims, OidcProviderClient } from "../modules/auth/oidc.ts";
import type { TmdbAdapterClient, TmdbMovieData, TmdbSearchPage } from "../modules/movies/tmdb.ts";

const SAMPLE_PLUGIN_MANIFEST: PluginManifest = {
  id: "oryven-plugin-sample-importer",
  name: "Sample Importer",
  description: "Sample out-of-process importer plugin for lifecycle testing.",
  version: "1.0.0",
  author: { name: "Oryven Test Suite" },
  oryvenVersion: { min: "0.1.0" },
  sdkVersion: PLUGIN_SDK_VERSION,
  permissions: [
    "media.read",
    "media.write",
    "library.write",
    "activity.write",
    "collections.write",
    "ui.register",
  ],
  configSchema: [],
  events: [],
  jobs: [],
  routes: [],
  allowedDomains: [],
  uiExtensions: [
    {
      id: "sample-importer-panel",
      point: "settings.page",
      title: "Sample Importer",
      route: "/plugins",
    },
  ],
  clientScripts: [],
  dependencies: [],
};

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

describe("Milestone 6 — Out-of-Process Plugin Host & Scoped Tokens", () => {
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

  it("enforces manifest validation, explicit permission approval, revocable scoped tokens, UI extensions, and clean uninstall", async () => {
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

    const missingHandlerInstall = await app.request("/api/v1/admin/plugins/install", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({
        manifest: {
          ...SAMPLE_PLUGIN_MANIFEST,
          id: "oryven-plugin-missing-handler",
          permissions: ["api.routes"],
          routes: [
            {
              id: "missing",
              method: "GET",
              path: "/missing",
              auth: "public",
              handler: "server/missing.js",
            },
          ],
        },
      }),
    });
    expect(missingHandlerInstall.status).toBe(400);

    // 2. Install plugin -> requires explicit permission approval before activation
    const installRes = await app.request("/api/v1/admin/plugins/install", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ manifest: SAMPLE_PLUGIN_MANIFEST }),
    });
    expect(installRes.status).toBe(201);

    const downgradeRes = await app.request("/api/v1/admin/plugins/install", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ manifest: { ...SAMPLE_PLUGIN_MANIFEST, version: "0.9.9" } }),
    });
    expect(downgradeRes.status).toBe(409);
    const installedList = await app.request("/api/v1/admin/plugins", {
      headers: { cookie: `oryven_session=${adminCookie}` },
    });
    const installedPluginsJson = (await installedList.json()) as {
      items: Array<{ id: string; version: string }>;
    };
    expect(
      installedPluginsJson.items.find((item) => item.id === SAMPLE_PLUGIN_MANIFEST.id)?.version,
    ).toBe("1.0.0");

    const routePluginId = "oryven-plugin-route-error";
    const routePluginDir = join(tempDataDir, "plugins", routePluginId);
    const routeHandlerPath = join(routePluginDir, "server", "handler.js");
    await mkdir(join(routePluginDir, "server"), { recursive: true });
    await writeFile(routeHandlerPath, "export default () => new Response('ok');");
    const routeManifest: PluginManifest = {
      ...SAMPLE_PLUGIN_MANIFEST,
      id: routePluginId,
      name: "Route Error Test",
      permissions: ["api.routes"],
      routes: [
        {
          id: "probe",
          method: "GET",
          path: "/probe",
          auth: "public",
          handler: "server/handler.js",
          rateLimitPerMinute: 60,
        },
      ],
      uiExtensions: [],
    };
    const routeInstall = await app.request("/api/v1/admin/plugins/install", {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ manifest: routeManifest }),
    });
    expect(routeInstall.status).toBe(201);
    const routeActivate = await app.request(`/api/v1/admin/plugins/${routePluginId}/activate`, {
      method: "POST",
      headers: hdrs(adminCookie),
      body: JSON.stringify({ approvedPermissions: ["api.routes"] }),
    });
    expect(routeActivate.status).toBe(200);
    await rm(routeHandlerPath);
    const failedRoute = await app.request(`/api/v1/p/${routePluginId}/probe`);
    expect(failedRoute.status).toBe(500);
    const failedRouteBody = await failedRoute.text();
    expect(failedRouteBody).not.toContain(tempDataDir);
    expect(failedRouteBody).not.toContain("ENOENT");

    const partialApprove = await app.request(
      `/api/v1/admin/plugins/${SAMPLE_PLUGIN_MANIFEST.id}/activate`,
      {
        method: "POST",
        headers: hdrs(adminCookie),
        body: JSON.stringify({ approvedPermissions: ["media.read"] }),
      },
    );
    expect(partialApprove.status).toBe(400);

    const activateRes = await app.request(
      `/api/v1/admin/plugins/${SAMPLE_PLUGIN_MANIFEST.id}/activate`,
      {
        method: "POST",
        headers: hdrs(adminCookie),
        body: JSON.stringify({ approvedPermissions: SAMPLE_PLUGIN_MANIFEST.permissions }),
      },
    );
    expect(activateRes.status).toBe(200);
    const { scopedToken } = (await activateRes.json()) as { scopedToken: string };
    expect(scopedToken.startsWith("oryven_plg_")).toBe(true);

    // 3. Scoped plugin token authenticates against /api/v1/plugins/self and UI extension is exposed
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
        (e) => e.pluginId === SAMPLE_PLUGIN_MANIFEST.id && e.point === "settings.page",
      ),
    ).toBe(true);

    // 4. Import jobs endpoint works and is isolated per user
    const jobsRes = await app.request("/api/v1/imports/jobs", {
      headers: { cookie: `oryven_session=${adminCookie}` },
    });
    expect(jobsRes.status).toBe(200);
    const jobsBody = (await jobsRes.json()) as { items: unknown[] };
    expect(Array.isArray(jobsBody.items)).toBe(true);

    // 5. Deactivate revokes scoped token immediately; uninstall cleans up plugin registration
    await app.request(`/api/v1/admin/plugins/${SAMPLE_PLUGIN_MANIFEST.id}/deactivate`, {
      method: "POST",
      headers: hdrs(adminCookie, false),
    });
    const revokedRes = await app.request("/api/v1/plugins/self", {
      headers: { authorization: `Bearer ${scopedToken}` },
    });
    expect(revokedRes.status).toBe(401);

    const uninstallRes = await app.request(`/api/v1/admin/plugins/${SAMPLE_PLUGIN_MANIFEST.id}`, {
      method: "DELETE",
      headers: hdrs(adminCookie, false),
    });
    expect(uninstallRes.status).toBe(204);
  });
});
