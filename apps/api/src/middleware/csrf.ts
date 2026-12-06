import type { ApiErrorResponse } from "@oryven/shared";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AppEnv } from "../types.ts";

const MUTATIVE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface CsrfMiddlewareOptions {
  sessionCookieName: string;
  allowedOrigins: string[];
}

function normalizeOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Fail-closed CSRF protection for cookie-authenticated mutative endpoints.
 *
 * Rules for mutative methods (`POST`, `PUT`, `PATCH`, `DELETE`) carrying a session cookie:
 * - Rejects `Sec-Fetch-Site` when present with any value other than `"same-origin"`.
 * - Validates `Origin` (if present) against `allowedOrigins`.
 * - Validates `Referer` (if present) against `allowedOrigins`.
 * - Rejects when both `Origin` and `Referer` are present with mismatching origins.
 * - Rejects when neither `Origin` nor `Referer` is present (origin cannot be verified).
 * - Never relies on client-controllable custom bypass headers.
 *
 * Exception for non-browser clients:
 * Requests that authenticate exclusively via `Authorization: Bearer <token>` without sending
 * the browser session cookie are exempt, because Bearer tokens are not automatically attached
 * by browsers across origins.
 */
export function createCsrfMiddleware(options: CsrfMiddlewareOptions): MiddlewareHandler<AppEnv> {
  const allowedSet = new Set(
    options.allowedOrigins
      .map((origin) => normalizeOrigin(origin))
      .filter((v): v is string => v !== null),
  );

  function rejectCsrf(c: Parameters<MiddlewareHandler<AppEnv>>[0], message: string) {
    const body: ApiErrorResponse = {
      error: {
        code: "FORBIDDEN",
        message,
        requestId: c.get("requestId"),
      },
    };
    return c.json(body, 403);
  }

  return async (c, next) => {
    if (!MUTATIVE_METHODS.has(c.req.method)) {
      await next();
      return;
    }

    const hasSessionCookie = Boolean(getCookie(c, options.sessionCookieName));
    if (!hasSessionCookie) {
      await next();
      return;
    }

    const secFetchSite = c.req.header("sec-fetch-site");
    if (secFetchSite !== undefined && secFetchSite !== "same-origin") {
      return rejectCsrf(c, "Cross-site state-changing request rejected by CSRF protection");
    }

    const originHeader = c.req.header("origin");
    const refererHeader = c.req.header("referer");

    if (originHeader === undefined && refererHeader === undefined) {
      return rejectCsrf(
        c,
        "Missing Origin/Referer header on cookie-authenticated state-changing request",
      );
    }

    let parsedOrigin: string | null = null;
    if (originHeader !== undefined) {
      parsedOrigin = normalizeOrigin(originHeader);
      if (!parsedOrigin || !allowedSet.has(parsedOrigin)) {
        return rejectCsrf(c, "Origin not permitted by CSRF protection");
      }
    }

    let parsedReferer: string | null = null;
    if (refererHeader !== undefined) {
      parsedReferer = normalizeOrigin(refererHeader);
      if (!parsedReferer || !allowedSet.has(parsedReferer)) {
        return rejectCsrf(c, "Referer origin not permitted by CSRF protection");
      }
    }

    if (parsedOrigin && parsedReferer && parsedOrigin !== parsedReferer) {
      return rejectCsrf(c, "Inconsistent Origin and Referer headers rejected by CSRF protection");
    }

    await next();
  };
}
