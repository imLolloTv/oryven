import * as client from "openid-client";

export interface OidcIdentityClaims {
  issuer: string;
  subject: string;
  email: string | null;
  emailVerified?: boolean;
  preferredUsername: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface OidcAuthorizationRequest {
  authorizationUrl: string;
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface OidcProviderClient {
  readonly isConfigured: boolean;
  readonly issuerUrl?: string | null;
  createAuthorizationRequest(): Promise<OidcAuthorizationRequest>;
  exchangeCode(params: {
    callbackUrl: URL;
    expectedState: string;
    expectedNonce: string;
    codeVerifier: string;
  }): Promise<OidcIdentityClaims>;
}

export interface OpenIdClientConfig {
  issuerUrl?: string;
  clientId?: string;
  clientSecret?: string;
  redirectUri: string;
  scopes: string;
}

export type SupportedOidcClientAuthMethod = "client_secret_basic" | "client_secret_post" | "none";

/**
 * Thrown when the configured OIDC provider settings are invalid (e.g. non-HTTPS issuer URL).
 * Surfaced as an explicit 400 configuration error instead of an opaque 500 (#190).
 */
export class OidcConfigurationError extends Error {
  readonly code = "OIDC_CONFIGURATION_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "OidcConfigurationError";
  }
}

/**
 * Selects the OIDC token endpoint client authentication method based on the provider's
 * `token_endpoint_auth_methods_supported` discovery metadata (OIDC Discovery 1.0 §3 default: `client_secret_basic`).
 * Never silently downgrades a confidential client to `"none"`.
 */
export function selectOidcClientAuthMethod(
  supportedMethods: readonly string[] | undefined,
  hasClientSecret: boolean,
): SupportedOidcClientAuthMethod {
  const effectiveMethods = supportedMethods ?? ["client_secret_basic"];

  if (hasClientSecret) {
    for (const method of effectiveMethods) {
      if (method === "client_secret_basic" || method === "client_secret_post") {
        return method;
      }
    }
    throw new Error(
      `OIDC provider token_endpoint_auth_methods_supported [${effectiveMethods.join(", ")}] does not support client_secret_basic or client_secret_post`,
    );
  }

  if (effectiveMethods.includes("none")) {
    return "none";
  }

  throw new Error(
    `OIDC_CLIENT_SECRET is not configured, and provider token_endpoint_auth_methods_supported [${effectiveMethods.join(", ")}] does not allow 'none'`,
  );
}

/**
 * Adaptive `openid-client` ClientAuth strategy that delegates to `ClientSecretBasic`,
 * `ClientSecretPost`, or `None` according to the provider's discovery metadata.
 */
export function createAdaptiveOidcClientAuth(clientSecret?: string): client.ClientAuth {
  return (as, clientMetadata, body, headers) => {
    const method = selectOidcClientAuthMethod(
      as.token_endpoint_auth_methods_supported,
      Boolean(clientSecret),
    );

    if (method === "client_secret_basic") {
      client.ClientSecretBasic(clientSecret)(as, clientMetadata, body, headers);
      return;
    }

    if (method === "client_secret_post") {
      client.ClientSecretPost(clientSecret)(as, clientMetadata, body, headers);
      return;
    }

    client.None()(as, clientMetadata, body, headers);
  };
}

/**
 * Production OIDC client built on `openid-client` v6 with Authorization Code + PKCE + nonce verification.
 */
export class OpenIdClientProvider implements OidcProviderClient {
  private discoveredConfigPromise: Promise<client.Configuration> | null = null;

  constructor(private readonly options: OpenIdClientConfig) {}

  get isConfigured(): boolean {
    return Boolean(this.options.issuerUrl && this.options.clientId);
  }

  get issuerUrl(): string | null {
    return this.options.issuerUrl ?? null;
  }

  private async getConfig(): Promise<client.Configuration> {
    if (!this.options.issuerUrl || !this.options.clientId) {
      throw new Error(
        "OIDC provider is not configured (OIDC_ISSUER_URL and OIDC_CLIENT_ID required)",
      );
    }

    if (!this.discoveredConfigPromise) {
      let serverUrl: URL;
      try {
        serverUrl = new URL(this.options.issuerUrl);
      } catch {
        throw new OidcConfigurationError(
          "OIDC_ISSUER_URL is not a valid URL. Configure a valid https:// issuer URL.",
        );
      }
      if (serverUrl.protocol !== "https:") {
        throw new OidcConfigurationError(
          `OIDC_ISSUER_URL must use HTTPS (got "${serverUrl.protocol}"). Update OIDC_ISSUER_URL to an https:// endpoint.`,
        );
      }
      const clientAuth = createAdaptiveOidcClientAuth(this.options.clientSecret);

      this.discoveredConfigPromise = client
        .discovery(
          serverUrl,
          this.options.clientId,
          { redirect_uris: [this.options.redirectUri] },
          clientAuth,
        )
        .then((config) => {
          // Validate provider auth method compatibility eagerly at discovery time.
          selectOidcClientAuthMethod(
            config.serverMetadata().token_endpoint_auth_methods_supported,
            Boolean(this.options.clientSecret),
          );
          return config;
        })
        .catch((err) => {
          this.discoveredConfigPromise = null;
          throw err;
        });
    }

    return this.discoveredConfigPromise;
  }

  async createAuthorizationRequest(): Promise<OidcAuthorizationRequest> {
    const config = await this.getConfig();
    const codeVerifier = client.randomPKCECodeVerifier();
    const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
    const state = client.randomState();
    const nonce = client.randomNonce();

    const authorizationUrl = client.buildAuthorizationUrl(config, {
      redirect_uri: this.options.redirectUri,
      scope: this.options.scopes,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      state,
      nonce,
    });

    return {
      authorizationUrl: authorizationUrl.toString(),
      state,
      nonce,
      codeVerifier,
    };
  }

  async exchangeCode(params: {
    callbackUrl: URL;
    expectedState: string;
    expectedNonce: string;
    codeVerifier: string;
  }): Promise<OidcIdentityClaims> {
    const config = await this.getConfig();

    const tokens = await client.authorizationCodeGrant(config, params.callbackUrl, {
      pkceCodeVerifier: params.codeVerifier,
      expectedNonce: params.expectedNonce,
      expectedState: params.expectedState,
      idTokenExpected: true,
    });

    const claims = tokens.claims();
    if (!claims || typeof claims.sub !== "string" || typeof claims.iss !== "string") {
      throw new Error("Verified OIDC ID token is missing required 'iss' or 'sub' claims");
    }

    let email = typeof claims.email === "string" ? claims.email : null;
    let emailVerified = claims.email_verified === true;
    let preferredUsername =
      typeof claims.preferred_username === "string" ? claims.preferred_username : null;
    let displayName = typeof claims.name === "string" ? claims.name : null;
    let avatarUrl = typeof claims.picture === "string" ? claims.picture : null;

    if ((!preferredUsername || !displayName || !email || !emailVerified) && tokens.access_token) {
      try {
        const userInfo = await client.fetchUserInfo(config, tokens.access_token, claims.sub);
        if (!email && typeof userInfo.email === "string") {
          email = userInfo.email;
        }
        if (userInfo.email_verified === true) {
          emailVerified = true;
        }
        preferredUsername =
          preferredUsername ??
          (typeof userInfo.preferred_username === "string" ? userInfo.preferred_username : null);
        displayName = displayName ?? (typeof userInfo.name === "string" ? userInfo.name : null);
        avatarUrl = avatarUrl ?? (typeof userInfo.picture === "string" ? userInfo.picture : null);
      } catch {
        // UserInfo fetch is supplemental; verified ID token claims remain authoritative.
      }
    }

    return {
      issuer: claims.iss,
      subject: claims.sub,
      email,
      emailVerified,
      preferredUsername,
      displayName,
      avatarUrl,
    };
  }
}
