import type { ApiErrorResponse } from "@oryven/shared";
import type { MiddlewareHandler } from "hono";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  /**
   * Optional higher-capacity limit for authenticated bulk import requests
   * (`X-Oryven-Import: 1` accompanied by a Bearer token or session cookie).
   */
  importMaxRequests?: number;
}

/**
 * In-memory fixed-window rate limiter.
 * Keyed by forwarded IP or direct peer address; bypasses liveness/readiness probes.
 * Authenticated import traffic (`X-Oryven-Import: 1`) uses a dedicated higher-capacity bucket
 * when `importMaxRequests` is configured so large library imports do not trigger constant 429s.
 */
export function createRateLimitMiddleware(options: RateLimitOptions): MiddlewareHandler {
  const buckets = new Map<string, RateLimitBucket>();

  return async (c, next) => {
    if (c.req.path === "/health" || c.req.path === "/ready") {
      await next();
      return;
    }

    const now = Date.now();
    if (buckets.size > 10_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) {
          buckets.delete(key);
        }
      }
    }

    const baseClientKey =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
      c.req.header("x-real-ip") ||
      "local";

    const hasAuthCredential =
      Boolean(c.req.header("authorization")?.trim()) || Boolean(c.req.header("cookie")?.trim());
    const isAuthenticatedImport =
      options.importMaxRequests !== undefined &&
      hasAuthCredential &&
      c.req.header("x-oryven-import") === "1";

    const effectiveLimit = isAuthenticatedImport
      ? (options.importMaxRequests as number)
      : options.maxRequests;
    const clientKey = isAuthenticatedImport ? `import:${baseClientKey}` : baseClientKey;

    const existing = buckets.get(clientKey);
    const bucket: RateLimitBucket =
      !existing || existing.resetAt <= now
        ? { count: 0, resetAt: now + options.windowMs }
        : existing;

    bucket.count += 1;
    buckets.set(clientKey, bucket);

    const remaining = Math.max(0, effectiveLimit - bucket.count);
    c.header("X-RateLimit-Limit", String(effectiveLimit));
    c.header("X-RateLimit-Remaining", String(remaining));
    c.header("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > effectiveLimit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      c.header("Retry-After", String(retryAfterSeconds));
      const requestId = c.get("requestId") as string | undefined;
      const body: ApiErrorResponse = {
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please slow down and try again shortly.",
          requestId,
        },
      };
      return c.json(body, 429);
    }

    await next();
  };
}
