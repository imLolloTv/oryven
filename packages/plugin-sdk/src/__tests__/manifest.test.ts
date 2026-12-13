import { describe, expect, it } from "vitest";
import { validatePluginManifest } from "../manifest.ts";

describe("validatePluginManifest", () => {
  const validManifest = {
    id: "oryven-plugin-streamvault",
    name: "StreamVault Sync",
    description: "Syncs movie watch events from a self-hosted StreamVault instance.",
    version: "0.1.0",
    author: { name: "Oryven Contributors" },
    oryvenVersion: { min: "0.1.0" },
    sdkVersion: "0.1.0",
    permissions: ["media.read", "activity.write", "jobs.schedule"],
    events: ["activity.created"],
    jobs: [
      {
        id: "sync.watch-history",
        description: "Incremental watch history sync",
        schedule: "*/15 * * * *",
        timeoutMs: 30000,
        maxRetries: 3,
      },
    ],
    uiExtensions: [
      {
        id: "streamvault.settings",
        point: "settings.page",
        title: "StreamVault",
        route: "/settings/plugins/streamvault",
      },
    ],
  };

  it("accepts a valid manifest", () => {
    const parsed = validatePluginManifest(validManifest);
    expect(parsed.id).toBe("oryven-plugin-streamvault");
    expect(parsed.permissions).toContain("activity.write");
  });

  it("rejects invalid plugin IDs and undeclared permissions", () => {
    expect(() => validatePluginManifest({ ...validManifest, id: "Invalid_ID" })).toThrow();

    expect(() =>
      validatePluginManifest({
        ...validManifest,
        permissions: ["database.raw_sql"],
      }),
    ).toThrow();

    expect(() =>
      validatePluginManifest({
        ...validManifest,
        uiExtensions: [{ id: "bad", point: "dom.inject", title: "Bad" }],
      }),
    ).toThrow();
  });

  it("validates clientScripts and rejects unsafe paths", () => {
    const parsed = validatePluginManifest({
      ...validManifest,
      permissions: ["ui.register", "ui.script"],
      uiExtensions: [
        {
          id: "pangolin-guard-settings",
          point: "settings.page",
          title: "Pangolin Guard",
          entryPath: "ui/index.html",
          adminOnly: true,
        },
      ],
      clientScripts: [
        {
          id: "pangolin-guard-loader",
          entryPath: "public/loader.js",
          publicAssets: ["public/pangolin-guard.js", "public/auth-callback.html"],
        },
      ],
    });
    expect(parsed.uiExtensions[0]?.adminOnly).toBe(true);
    expect(parsed.clientScripts).toHaveLength(1);
    expect(parsed.clientScripts[0]?.entryPath).toBe("public/loader.js");

    expect(() =>
      validatePluginManifest({
        ...validManifest,
        permissions: ["ui.script"],
        clientScripts: [{ id: "bad-script", entryPath: "../secrets.js" }],
      }),
    ).toThrow();
  });
});
