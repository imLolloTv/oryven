import type { OryvenDatabase } from "@oryven/database";
import { isSensitivePluginPermission, PLUGIN_PERMISSIONS } from "@oryven/plugin-sdk";
import { describe, expect, it } from "vitest";
import {
  assertSafePluginFetchUrl,
  buildPluginScopedIssuer,
  createPluginAuthApi,
  extractSanitizedPluginHeaders,
  matchPluginRoutePath,
} from "../runtime.ts";

describe("Plugin runtime route matching & SSRF guard (#137)", () => {
  it("matches static and parameterized plugin routes", () => {
    expect(matchPluginRoutePath("/feed.ics", "/feed.ics")).toEqual({});
    expect(matchPluginRoutePath("/items/:id", "/items/42")).toEqual({ id: "42" });
    expect(matchPluginRoutePath("/users/:uid/sync/:slot", "/users/u1/sync/daily")).toEqual({
      uid: "u1",
      slot: "daily",
    });
    expect(matchPluginRoutePath("/items/:id", "/items/42/extra")).toBeNull();
    expect(matchPluginRoutePath("/feed.ics", "/other.ics")).toBeNull();
  });

  it("blocks private/local hosts and domains outside manifest.allowedDomains", () => {
    expect(
      assertSafePluginFetchUrl("https://api.example.com/v1/test", ["api.example.com"]).hostname,
    ).toBe("api.example.com");
    expect(assertSafePluginFetchUrl("https://sub.example.com/data", ["example.com"]).hostname).toBe(
      "sub.example.com",
    );

    expect(() => assertSafePluginFetchUrl("http://127.0.0.1:5432/", ["127.0.0.1"])).toThrow(
      /blocked/i,
    );
    expect(() => assertSafePluginFetchUrl("http://localhost:8080/admin", ["localhost"])).toThrow(
      /blocked/i,
    );
    expect(() =>
      assertSafePluginFetchUrl("http://169.254.169.254/latest/meta-data/", ["169.254.169.254"]),
    ).toThrow(/blocked/i);
    expect(() => assertSafePluginFetchUrl("http://10.0.0.5/internal", ["10.0.0.5"])).toThrow(
      /blocked/i,
    );
    expect(() => assertSafePluginFetchUrl("https://evil.org/steal", ["api.example.com"])).toThrow(
      /allowedDomains/i,
    );
    expect(() => assertSafePluginFetchUrl("file:///etc/passwd", ["example.com"])).toThrow(
      /Only http/i,
    );
  });
});

describe("Plugin auth.session capability", () => {
  it("registers auth.session as a sensitive plugin permission", () => {
    expect(PLUGIN_PERMISSIONS).toContain("auth.session");
    expect(isSensitivePluginPermission("auth.session")).toBe(true);
  });

  it("namespaces plugin issuers and rejects unsafe issuer suffixes", () => {
    expect(buildPluginScopedIssuer("oryven-plugin-sso")).toBe("plugin:oryven-plugin-sso");
    expect(buildPluginScopedIssuer("oryven-plugin-sso", "Proxy-1")).toBe(
      "plugin:oryven-plugin-sso:proxy-1",
    );
    expect(() => buildPluginScopedIssuer("oryven-plugin-sso", "../oidc")).toThrow(/issuerSuffix/i);
  });

  it("strips credential headers while forwarding proxy headers only when auth.session is approved", () => {
    const headers = new Headers({
      Accept: "application/json",
      "Accept-Language": "it-IT",
      "Remote-User-Id": "user-42",
      "Remote-Email": "alice@example.com",
      "X-Proxy-Secret": "top-secret",
      Cookie: "oryven_session=should-never-leak",
      Authorization: "Bearer ory_pat_secret",
      "Proxy-Authorization": "Basic abc",
    });

    const withoutPerm = extractSanitizedPluginHeaders(headers, false);
    expect(withoutPerm).toEqual({
      accept: "application/json",
      "accept-language": "it-IT",
    });

    const withPerm = extractSanitizedPluginHeaders(headers, true);
    expect(withPerm["remote-user-id"]).toBe("user-42");
    expect(withPerm["remote-email"]).toBe("alice@example.com");
    expect(withPerm["x-proxy-secret"]).toBe("top-secret");
    expect(withPerm.cookie).toBeUndefined();
    expect(withPerm.authorization).toBeUndefined();
    expect(withPerm["proxy-authorization"]).toBeUndefined();
  });

  it("blocks ctx.auth calls when auth.session permission is not approved", async () => {
    const authApi = createPluginAuthApi({
      db: {} as OryvenDatabase,
      pluginId: "oryven-plugin-sso",
      userId: null,
      approvedPermissions: new Set(["api.routes"]),
      sessionTtlSeconds: 3600,
      userAgent: null,
      ipAddress: null,
      acceptLanguage: null,
      onSessionIssued: () => {},
    });

    await expect(
      authApi.resolveOrProvisionIdentity({ subject: "sub-1", email: "a@b.com" }),
    ).rejects.toThrow(/auth\.session/i);
    await expect(authApi.bindIdentityToCurrentUser({ subject: "sub-1" })).rejects.toThrow(
      /auth\.session/i,
    );
    await expect(authApi.getCurrentIdentityStatus()).rejects.toThrow(/auth\.session/i);
    await expect(authApi.unbindIdentityFromCurrentUser()).rejects.toThrow(/auth\.session/i);
  });
});
