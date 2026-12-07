import { selectOidcClientAuthMethod } from "./oidc.ts";

export interface OidcDiscoveryProbeResult {
  ok: boolean;
  issuer: string | null;
  authorizationEndpoint: string | null;
  tokenEndpoint: string | null;
  jwksUri: string | null;
  pkceS256Supported: boolean;
  recommendedClientAuthMethod: string | null;
  warnings: string[];
  error: string | null;
}

function validateIssuerUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Issuer URL must be a valid URL (e.g. https://auth.example.com).");
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalDev = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalDev)) {
    throw new Error("OIDC Issuer URL must use HTTPS (HTTP is only allowed for localhost).");
  }

  // Block cloud metadata link-local addresses
  if (host.startsWith("169.254.") || host === "metadata.google.internal") {
    throw new Error("Link-local metadata addresses are not allowed.");
  }

  return parsed;
}

/**
 * Probes an OIDC provider's `/.well-known/openid-configuration` endpoint and validates
 * compatibility with Oryven's Authorization Code + PKCE S256 + adaptive client auth flow.
 */
export async function probeOidcDiscovery(
  issuerUrl: string,
  hasClientSecret: boolean,
  fetchImpl: typeof fetch = fetch,
): Promise<OidcDiscoveryProbeResult> {
  const warnings: string[] = [];

  let parsedIssuer: URL;
  try {
    parsedIssuer = validateIssuerUrl(issuerUrl);
  } catch (err) {
    return {
      ok: false,
      issuer: null,
      authorizationEndpoint: null,
      tokenEndpoint: null,
      jwksUri: null,
      pkceS256Supported: false,
      recommendedClientAuthMethod: null,
      warnings,
      error: err instanceof Error ? err.message : "Invalid Issuer URL.",
    };
  }

  const base = parsedIssuer.toString().replace(/\/+$/, "");
  const discoveryUrl = base.endsWith("/.well-known/openid-configuration")
    ? base
    : `${base}/.well-known/openid-configuration`;

  let res: Response;
  try {
    res = await fetchImpl(discoveryUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    return {
      ok: false,
      issuer: null,
      authorizationEndpoint: null,
      tokenEndpoint: null,
      jwksUri: null,
      pkceS256Supported: false,
      recommendedClientAuthMethod: null,
      warnings,
      error: `Could not reach ${discoveryUrl}: ${err instanceof Error ? err.message : "network error"}`,
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      issuer: null,
      authorizationEndpoint: null,
      tokenEndpoint: null,
      jwksUri: null,
      pkceS256Supported: false,
      recommendedClientAuthMethod: null,
      warnings,
      error: `Discovery endpoint returned HTTP ${res.status} (${discoveryUrl}).`,
    };
  }

  let doc: Record<string, unknown>;
  try {
    doc = (await res.json()) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      issuer: null,
      authorizationEndpoint: null,
      tokenEndpoint: null,
      jwksUri: null,
      pkceS256Supported: false,
      recommendedClientAuthMethod: null,
      warnings,
      error: "Discovery document is not valid JSON.",
    };
  }

  const issuer = typeof doc.issuer === "string" ? doc.issuer : null;
  const authorizationEndpoint =
    typeof doc.authorization_endpoint === "string" ? doc.authorization_endpoint : null;
  const tokenEndpoint = typeof doc.token_endpoint === "string" ? doc.token_endpoint : null;
  const jwksUri = typeof doc.jwks_uri === "string" ? doc.jwks_uri : null;

  if (!issuer || !authorizationEndpoint || !tokenEndpoint || !jwksUri) {
    return {
      ok: false,
      issuer,
      authorizationEndpoint,
      tokenEndpoint,
      jwksUri,
      pkceS256Supported: false,
      recommendedClientAuthMethod: null,
      warnings,
      error:
        "Discovery document is missing required OIDC fields (issuer, authorization_endpoint, token_endpoint, or jwks_uri).",
    };
  }

  const challengeMethods = Array.isArray(doc.code_challenge_methods_supported)
    ? doc.code_challenge_methods_supported.filter((m): m is string => typeof m === "string")
    : [];
  const pkceS256Supported = challengeMethods.length === 0 || challengeMethods.includes("S256");
  if (!pkceS256Supported) {
    warnings.push("Provider did not advertise PKCE S256 in code_challenge_methods_supported.");
  }

  const supportedAuthMethods = Array.isArray(doc.token_endpoint_auth_methods_supported)
    ? doc.token_endpoint_auth_methods_supported.filter((m): m is string => typeof m === "string")
    : undefined;

  let recommendedClientAuthMethod: string | null = null;
  try {
    recommendedClientAuthMethod = selectOidcClientAuthMethod(supportedAuthMethods, hasClientSecret);
  } catch (err) {
    return {
      ok: false,
      issuer,
      authorizationEndpoint,
      tokenEndpoint,
      jwksUri,
      pkceS256Supported,
      recommendedClientAuthMethod: null,
      warnings,
      error: err instanceof Error ? err.message : "Incompatible client authentication method.",
    };
  }

  return {
    ok: true,
    issuer,
    authorizationEndpoint,
    tokenEndpoint,
    jwksUri,
    pkceS256Supported,
    recommendedClientAuthMethod,
    warnings,
    error: null,
  };
}
