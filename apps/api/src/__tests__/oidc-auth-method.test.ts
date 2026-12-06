import type * as client from "openid-client";
import { describe, expect, it } from "vitest";
import { createAdaptiveOidcClientAuth, selectOidcClientAuthMethod } from "../modules/auth/oidc.ts";

describe("OIDC client authentication method selection", () => {
  it("respects provider order in token_endpoint_auth_methods_supported when confidential client is configured", () => {
    expect(selectOidcClientAuthMethod(["client_secret_post", "client_secret_basic"], true)).toBe(
      "client_secret_post",
    );
    expect(selectOidcClientAuthMethod(["client_secret_basic", "client_secret_post"], true)).toBe(
      "client_secret_basic",
    );
  });

  it("selects client_secret_post when provider supports only client_secret_post", () => {
    expect(selectOidcClientAuthMethod(["client_secret_post"], true)).toBe("client_secret_post");
  });

  it("defaults to client_secret_basic when token_endpoint_auth_methods_supported is omitted (OIDC spec)", () => {
    expect(selectOidcClientAuthMethod(undefined, true)).toBe("client_secret_basic");
  });

  it("rejects unsupported methods when client_secret is configured without downgrading to none", () => {
    expect(() => selectOidcClientAuthMethod(["private_key_jwt"], true)).toThrow(
      /does not support client_secret_basic or client_secret_post/,
    );
    expect(() => selectOidcClientAuthMethod(["none"], true)).toThrow(
      /does not support client_secret_basic or client_secret_post/,
    );
    expect(() => selectOidcClientAuthMethod([], true)).toThrow(
      /does not support client_secret_basic or client_secret_post/,
    );
  });

  it("selects none only for public clients when explicitly supported, and rejects otherwise", () => {
    expect(selectOidcClientAuthMethod(["none", "client_secret_basic"], false)).toBe("none");
    expect(() => selectOidcClientAuthMethod(["client_secret_basic"], false)).toThrow(
      /does not allow 'none'/,
    );
    expect(() => selectOidcClientAuthMethod(undefined, false)).toThrow(/does not allow 'none'/);
  });

  it("applies the selected authentication mechanism to token request headers and body", () => {
    const clientMetadata: client.ClientMetadata = {
      client_id: "oryven-client",
      client_secret: "top-secret-value",
    };

    const basicHeaders = new Headers();
    const basicBody = new URLSearchParams();
    createAdaptiveOidcClientAuth("top-secret-value")(
      {
        issuer: "https://idp.example",
        token_endpoint_auth_methods_supported: ["client_secret_basic"],
      },
      clientMetadata,
      basicBody,
      basicHeaders,
    );
    expect(basicHeaders.get("authorization")).toMatch(/^Basic /);
    expect(basicBody.get("client_secret")).toBeNull();

    const postHeaders = new Headers();
    const postBody = new URLSearchParams();
    createAdaptiveOidcClientAuth("top-secret-value")(
      {
        issuer: "https://idp.example",
        token_endpoint_auth_methods_supported: ["client_secret_post"],
      },
      clientMetadata,
      postBody,
      postHeaders,
    );
    expect(postHeaders.get("authorization")).toBeNull();
    expect(postBody.get("client_secret")).toBe("top-secret-value");
  });
});
