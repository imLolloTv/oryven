import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { OryvenDatabase } from "@oryven/database";
import {
  findUnknownManifestFields,
  PLUGIN_SDK_VERSION,
  validatePluginManifest,
} from "@oryven/plugin-sdk";
import { describe, expect, it } from "vitest";
import { buildPluginScaffoldFiles } from "../../../../../../packages/create-oryven-plugin/src/index.ts";
import type { AppEnv } from "../../../types.ts";
import type { TmdbAdapterClient } from "../../movies/tmdb.ts";
import { createPluginZipArchive, extractPluginBundleFromZip } from "../installer.ts";
import { registerPluginsRoutes } from "../routes.ts";

describe("Plugin SDK version alignment & scaffold installability", () => {
  it("keeps packages/plugin-sdk/package.json version aligned with PLUGIN_SDK_VERSION", () => {
    const pkgPath = fileURLToPath(
      new URL("../../../../../../packages/plugin-sdk/package.json", import.meta.url),
    );
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string };
    expect(pkg.version).toBe(PLUGIN_SDK_VERSION);
    expect(PLUGIN_SDK_VERSION).toBe("0.2.0");
  });

  it("exposes PLUGIN_SDK_VERSION from GET /api/v1/plugins/registry", async () => {
    const app = new OpenAPIHono<AppEnv>();
    registerPluginsRoutes(app, {
      db: {} as OryvenDatabase,
      tmdb: { isConfigured: () => false } as unknown as TmdbAdapterClient,
      requireAuth: async (_c, next) => {
        await next();
      },
    });

    const res = await app.request("/api/v1/plugins/registry");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sdkVersion: string; items: unknown[] };
    expect(body.sdkVersion).toBe(PLUGIN_SDK_VERSION);
    expect(body.sdkVersion).toBe("0.2.0");
  });

  it("extracts a ZIP packaged from create-oryven-plugin with zero unknown fields", () => {
    const files = buildPluginScaffoldFiles({
      id: "oryven-plugin-sample",
      name: "Sample Plugin",
      author: "Oryven Test",
    });
    const zipBytes = createPluginZipArchive(files);

    const extracted = extractPluginBundleFromZip(zipBytes);
    expect(extracted.unknownManifestFields).toEqual([]);
    const validated = validatePluginManifest(extracted.manifest);
    expect(validated.id).toBe("oryven-plugin-sample");
    expect(validated.sdkVersion).toBe(PLUGIN_SDK_VERSION);
    expect(
      findUnknownManifestFields(extracted.manifest as unknown as Record<string, unknown>),
    ).toEqual([]);
    expect(extracted.files.has("ui/index.html")).toBe(true);
  });
});
