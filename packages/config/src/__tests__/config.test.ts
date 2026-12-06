import { describe, expect, it } from "vitest";
import { parseApiEnv, parseWorkerEnv } from "../env.ts";
import { createLogger } from "../logger.ts";

describe("parseApiEnv", () => {
  it("parses valid environment with defaults", () => {
    const env = parseApiEnv({
      DATABASE_URL: "postgres://oryven:secret@localhost:5432/oryven",
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.API_HOST).toBe("0.0.0.0");
    expect(env.API_PORT).toBe(3001);
    expect(env.PUBLIC_REGISTRATION_ENABLED).toBe(false);
    expect(env.TELEMETRY_ENABLED).toBe(true);
    expect(env.TELEMETRY_ENDPOINT).toBeUndefined();
    expect(env.OIDC_ISSUER_URL).toBeUndefined();
    expect(env.OIDC_CLIENT_ID).toBeUndefined();
    expect(env.OIDC_SCOPES).toBe("openid profile email");
    expect(env.SESSION_COOKIE_NAME).toBe("oryven_session");
    expect(env.SESSION_TTL_SECONDS).toBe(604_800);
    expect(env.SESSION_COOKIE_SECURE).toBeUndefined();
    expect(env.RATE_LIMIT_MAX).toBe(120);
  });

  it("parses boolean string flags, OIDC settings, and optional telemetry endpoint properly", () => {
    const env = parseApiEnv({
      DATABASE_URL: "postgresql://oryven:secret@localhost:5432/oryven",
      PUBLIC_REGISTRATION_ENABLED: "true",
      TELEMETRY_ENABLED: "false",
      TELEMETRY_ENDPOINT: "https://telemetry.example.org/v1/events",
      OIDC_ISSUER_URL: "https://auth.example.org",
      OIDC_CLIENT_ID: "oryven-client",
      OIDC_CLIENT_SECRET: "client-secret",
      OIDC_REDIRECT_URI: "https://oryven.example.org/api/v1/auth/callback",
      SESSION_TTL_SECONDS: "86400",
      SESSION_COOKIE_SECURE: "true",
      API_PORT: "4000",
    });

    expect(env.PUBLIC_REGISTRATION_ENABLED).toBe(true);
    expect(env.TELEMETRY_ENABLED).toBe(false);
    expect(env.TELEMETRY_ENDPOINT).toBe("https://telemetry.example.org/v1/events");
    expect(env.OIDC_ISSUER_URL).toBe("https://auth.example.org");
    expect(env.OIDC_CLIENT_ID).toBe("oryven-client");
    expect(env.SESSION_TTL_SECONDS).toBe(86400);
    expect(env.SESSION_COOKIE_SECURE).toBe(true);
    expect(env.API_PORT).toBe(4000);
  });

  it("rejects missing or non-postgres DATABASE_URL", () => {
    expect(() => parseApiEnv({})).toThrow(/DATABASE_URL/);
    expect(() => parseApiEnv({ DATABASE_URL: "mysql://localhost/oryven" })).toThrow(
      /postgres:\/\/ or postgresql:\/\//,
    );
  });
});

describe("parseWorkerEnv", () => {
  it("validates worker configuration", () => {
    const env = parseWorkerEnv({
      DATABASE_URL: "postgres://oryven:secret@localhost:5432/oryven",
      WORKER_CONCURRENCY: "4",
    });

    expect(env.WORKER_CONCURRENCY).toBe(4);
    expect(env.WORKER_HEALTH_PORT).toBe(3002);
  });
});

describe("createLogger", () => {
  it("redacts sensitive fields and filters by log level", () => {
    const lines: string[] = [];
    const logger = createLogger({
      service: "test-api",
      level: "info",
      sink: (line) => lines.push(line),
    });

    logger.debug("should be ignored");
    logger.info("request handled", {
      requestId: "req-1",
      apiKey: "super-secret-key",
      setupToken: "setup-secret-123",
      codeVerifier: "pkce-verifier-xyz",
      clientSecret: "oidc-client-secret",
      cookie: "oryven_session=raw-token",
      nested: { password: "pw", token: "tok", ok: true },
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? "{}") as {
      level: string;
      service: string;
      context: {
        apiKey: string;
        setupToken: string;
        codeVerifier: string;
        clientSecret: string;
        cookie: string;
        nested: { password: string; token: string; ok: boolean };
      };
    };
    expect(parsed.level).toBe("info");
    expect(parsed.service).toBe("test-api");
    expect(parsed.context.apiKey).toBe("[REDACTED]");
    expect(parsed.context.setupToken).toBe("[REDACTED]");
    expect(parsed.context.codeVerifier).toBe("[REDACTED]");
    expect(parsed.context.clientSecret).toBe("[REDACTED]");
    expect(parsed.context.cookie).toBe("[REDACTED]");
    expect(parsed.context.nested.password).toBe("[REDACTED]");
    expect(parsed.context.nested.token).toBe("[REDACTED]");
    expect(parsed.context.nested.ok).toBe(true);
  });
});
