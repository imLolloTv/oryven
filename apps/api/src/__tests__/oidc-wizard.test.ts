import { describe, expect, it } from "vitest";
import { probeOidcDiscovery } from "../modules/auth/oidc-wizard.ts";

describe("OIDC Configuration Wizard discovery probe (#2)", () => {
  it("validates a compliant OIDC discovery document and detects client auth method", async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          issuer: "https://auth.example.com/application/o/oryven/",
          authorization_endpoint: "https://auth.example.com/application/o/authorize/",
          token_endpoint: "https://auth.example.com/application/o/token/",
          jwks_uri: "https://auth.example.com/application/o/oryven/jwks/",
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const result = await probeOidcDiscovery(
      "https://auth.example.com/application/o/oryven/",
      true,
      mockFetch,
    );

    expect(result.ok).toBe(true);
    expect(result.pkceS256Supported).toBe(true);
    expect(result.recommendedClientAuthMethod).toBe("client_secret_basic");
    expect(result.error).toBeNull();
  });

  it("reports incompatibility when client secret is missing and provider disallows 'none'", async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          issuer: "https://sso.example.com",
          authorization_endpoint: "https://sso.example.com/authorize",
          token_endpoint: "https://sso.example.com/token",
          jwks_uri: "https://sso.example.com/jwks",
          token_endpoint_auth_methods_supported: ["client_secret_basic"],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const result = await probeOidcDiscovery("https://sso.example.com", false, mockFetch);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/does not allow 'none'/i);
  });

  it("rejects non-HTTPS external issuers and link-local metadata IPs", async () => {
    const nonHttps = await probeOidcDiscovery("http://auth.example.com", true);
    expect(nonHttps.ok).toBe(false);
    expect(nonHttps.error).toMatch(/HTTPS/i);

    const metadataIp = await probeOidcDiscovery("https://169.254.169.254/latest", true);
    expect(metadataIp.ok).toBe(false);
    expect(metadataIp.error).toMatch(/metadata/i);
  });
});
