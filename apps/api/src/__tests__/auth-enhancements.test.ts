import { createLogger } from "@oryven/config";
import { detectOidcProviderBranding, isAdminRole } from "@oryven/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";

describe("Auth & RBAC enhancements (#32, #47, #48)", () => {
  it("detects common OIDC providers from issuer URL and falls back to generic (#32)", () => {
    expect(detectOidcProviderBranding("https://auth.example.com/application/o/oryven/")).toEqual({
      id: "authentik",
      displayName: "Authentik",
    });
    expect(detectOidcProviderBranding("https://authelia.example.com")).toEqual({
      id: "authelia",
      displayName: "Authelia",
    });
    expect(detectOidcProviderBranding("https://pocket-id.home.arpa")).toEqual({
      id: "pocket_id",
      displayName: "Pocket ID",
    });
    expect(detectOidcProviderBranding("https://sso.corp.io/realms/main")).toEqual({
      id: "keycloak",
      displayName: "Keycloak",
    });
    expect(detectOidcProviderBranding("https://accounts.google.com")).toEqual({
      id: "google",
      displayName: "Google",
    });
    expect(detectOidcProviderBranding("https://login.microsoftonline.com/common/v2.0")).toEqual({
      id: "microsoft",
      displayName: "Microsoft",
    });
    expect(detectOidcProviderBranding("https://acme.okta.com/oauth2/default")).toEqual({
      id: "okta",
      displayName: "Okta",
    });
    expect(detectOidcProviderBranding("https://acme.us.auth0.com/")).toEqual({
      id: "auth0",
      displayName: "Auth0",
    });
    expect(detectOidcProviderBranding("https://id.zitadel.cloud")).toEqual({
      id: "zitadel",
      displayName: "Zitadel",
    });
    expect(detectOidcProviderBranding("https://sso.custom-domain.org")).toEqual({
      id: "generic",
      displayName: "OIDC",
    });
    expect(detectOidcProviderBranding(null)).toEqual({
      id: "generic",
      displayName: "OIDC",
    });
  });

  it("treats both OWNER and ADMIN as admin roles (#48)", () => {
    expect(isAdminRole("OWNER")).toBe(true);
    expect(isAdminRole("ADMIN")).toBe(true);
    expect(isAdminRole("USER")).toBe(false);
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });

  it("redirects browser HTML navigations on unknown API routes instead of returning raw JSON (#47)", async () => {
    const app = createApp({
      version: "1.0.0-test",
      appUrl: "https://oryven.example.com",
      corsOrigin: "https://oryven.example.com",
      publicRegistrationEnabled: false,
      telemetryEnabled: false,
      rateLimitMax: 1000,
      rateLimitWindowMs: 60_000,
      checkDatabase: async () => ({ ok: true, latencyMs: 1 }),
      logger: createLogger({ level: "error", service: "oryven-test" }),
    });

    const browserRes = await app.request("/api/v1/does-not-exist", {
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Sec-Fetch-Mode": "navigate",
      },
    });
    expect(browserRes.status).toBe(302);
    const location = browserRes.headers.get("location") ?? "";
    expect(location).toContain("https://oryven.example.com/error?code=404");

    const apiRes = await app.request("/api/v1/does-not-exist", {
      headers: { Accept: "application/json" },
    });
    expect(apiRes.status).toBe(404);
    const body = (await apiRes.json()) as { error: { code: string } };
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
