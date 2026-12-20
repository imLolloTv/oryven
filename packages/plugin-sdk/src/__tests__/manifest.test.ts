import { describe, expect, it } from "vitest";
import { findUnknownManifestFields, validatePluginManifest } from "../manifest.ts";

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

  it("validates custom API routes, allowedDomains, and declarative UI (#137, #139)", () => {
    const parsed = validatePluginManifest({
      ...validManifest,
      id: "oryven-plugin-ics-calendar",
      permissions: ["api.routes", "calendar.read", "storage.read", "storage.write", "ui.register"],
      allowedDomains: ["api.example.com"],
      routes: [
        {
          id: "ics.feed",
          method: "GET",
          path: "/feed.ics",
          auth: "token",
          handler: "server/feed.js",
          rateLimitPerMinute: 30,
        },
      ],
      uiExtensions: [
        {
          id: "ics.settings",
          point: "settings.page",
          title: "ICS Calendar",
          declarativeUi: {
            schemaVersion: 1,
            root: {
              type: "page",
              title: "ICS Calendar",
              children: [
                {
                  type: "card",
                  title: "Subscription",
                  children: [
                    { type: "code", label: "Feed URL", value: "{{data.feedUrl}}", copyable: true },
                    {
                      type: "button",
                      label: "Regenerate",
                      variant: "primary",
                      action: { type: "route", method: "POST", path: "/regenerate" },
                    },
                  ],
                },
              ],
            },
          },
        },
      ],
    });

    expect(parsed.routes).toHaveLength(1);
    expect(parsed.routes[0]?.path).toBe("/feed.ics");
    expect(parsed.routes[0]?.auth).toBe("token");
    expect(parsed.uiExtensions[0]?.declarativeUi?.schemaVersion).toBe(1);

    // Rejects route traversal and missing handler/upstreamPath
    expect(() =>
      validatePluginManifest({
        ...validManifest,
        routes: [{ id: "bad", method: "GET", path: "/../etc/passwd", handler: "server/a.js" }],
      }),
    ).toThrow();

    expect(() =>
      validatePluginManifest({
        ...validManifest,
        routes: [{ id: "no-handler", method: "GET", path: "/ping" }],
      }),
    ).toThrow();
  });

  it("detects unrecognized top-level manifest fields (#175)", () => {
    expect(findUnknownManifestFields(validManifest)).toEqual([]);
    expect(
      findUnknownManifestFields({
        ...validManifest,
        customLegacyKey: true,
        unsupportedSection: { foo: "bar" },
      }),
    ).toEqual(["customLegacyKey", "unsupportedSection"]);
  });
});
