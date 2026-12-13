import type { ApiErrorResponse, UserRole } from "@oryven/shared";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AppEnv, AuthContext } from "../../types.ts";
import type { AuthService } from "../auth/service.ts";

export function extractRawSessionToken(c: Context<AppEnv>, cookieName: string): string | null {
  const authHeader = c.req.header("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }

  const cookieToken = getCookie(c, cookieName);
  return cookieToken && cookieToken.length > 0 ? cookieToken : null;
}

/**
 * Enforces valid, non-revoked, unexpired server-side authentication.
 * Derives principal exclusively from the verified session record — never from client-supplied user IDs.
 */
export function createRequireAuthMiddleware(
  authService: AuthService,
  cookieName: string,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const rawToken = extractRawSessionToken(c, cookieName);
    if (!rawToken) {
      const body: ApiErrorResponse = {
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication is required",
          requestId: c.get("requestId"),
        },
      };
      return c.json(body, 401);
    }

    const resolved = await authService.authenticateToken(rawToken);
    if (!resolved) {
      const body: ApiErrorResponse = {
        error: {
          code: "UNAUTHORIZED",
          message: "Session is invalid, expired, or revoked",
          requestId: c.get("requestId"),
        },
      };
      return c.json(body, 401);
    }

    c.set("auth", {
      user: resolved.user,
      sessionId: resolved.session.id,
    });

    await next();
  };
}

/**
 * Enforces role-based authorization on top of an authenticated session.
 */
export function requireRole(requiredRole: UserRole): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const auth = c.get("auth");
    if (!auth) {
      const body: ApiErrorResponse = {
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication is required",
          requestId: c.get("requestId"),
        },
      };
      return c.json(body, 401);
    }

    const hasRequiredRole =
      auth.user.role === requiredRole || (requiredRole === "ADMIN" && auth.user.role === "OWNER");

    if (!hasRequiredRole) {
      const body: ApiErrorResponse = {
        error: {
          code: "FORBIDDEN",
          message: `Requires ${requiredRole} role`,
          requestId: c.get("requestId"),
        },
      };
      return c.json(body, 403);
    }

    await next();
  };
}

export function getAuthContext(c: Context<AppEnv>): AuthContext {
  const auth = c.get("auth");
  if (!auth) {
    throw new Error("Auth context accessed outside requireAuth middleware");
  }
  return auth;
}
