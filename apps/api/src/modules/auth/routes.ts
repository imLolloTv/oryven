import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  apiErrorSchema,
  authMeResponseSchema,
  authProvidersResponseSchema,
  bootstrapLocalRequestSchema,
  bootstrapStartRequestSchema,
  bootstrapStartResponseSchema,
  bootstrapStatusResponseSchema,
  detectOidcProviderBranding,
  localAuthResponseSchema,
  localLoginRequestSchema,
  localRegisterRequestSchema,
  sessionListResponseSchema,
} from "@oryven/shared";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import type { AppEnv, AuthenticatedUser } from "../../types.ts";
import { extractRequestIp, recordAuditLog } from "../audit/service.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import type { AuthService } from "./service.ts";

function prefersBrowserHtml(c: Context<AppEnv>): boolean {
  const secFetchMode = c.req.header("sec-fetch-mode")?.toLowerCase();
  if (secFetchMode === "navigate") {
    return true;
  }
  const accept = c.req.header("accept")?.toLowerCase() ?? "";
  return accept.includes("text/html") && !accept.includes("application/json");
}

function mapAuthErrorToUiStatus(statusCode: number, message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("uninitialized")) return "instance_uninitialized";
  if (lower.includes("pending administrator approval")) return "pending_approval";
  if (lower.includes("declined") || lower.includes("rejected")) return "account_rejected";
  if (lower.includes("deactivated") || lower.includes("suspended")) return "account_disabled";
  if (lower.includes("invite link is invalid") || lower.includes("invite")) return "invite_invalid";
  if (lower.includes("public registration is disabled")) return "invite_required";
  if (lower.includes("not configured")) return "oidc_not_configured";
  if (lower.includes("must use https") || lower.includes("oidc_issuer_url")) {
    return "oidc_insecure_issuer";
  }
  if (lower.includes("state") || lower.includes("expired") || statusCode === 400) {
    return "invalid_state";
  }
  if (statusCode === 503) return "oidc_not_configured";
  return "oidc_error";
}

function redirectBrowserAuthError(
  c: Context<AppEnv>,
  appUrl: string,
  statusCode: number,
  message: string,
) {
  const uiStatus = mapAuthErrorToUiStatus(statusCode, message);
  if (uiStatus === "instance_uninitialized") {
    return c.redirect(new URL("/setup", appUrl).toString(), 302);
  }
  const target = new URL("/login", appUrl);
  target.searchParams.set("status", uiStatus);
  const requestId = c.get("requestId");
  if (requestId) {
    target.searchParams.set("requestId", requestId);
  }
  return c.redirect(target.toString(), 302);
}

export function toUserProfileDto(user: AuthenticatedUser) {
  const approvalStatus: "approved" | "pending" | "rejected" =
    user.approvalStatus === "pending"
      ? "pending"
      : user.approvalStatus === "rejected"
        ? "rejected"
        : "approved";
  return {
    id: user.id,
    username: user.username,
    usernameConfirmed: user.usernameConfirmed,
    displayName: user.displayName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    locale: user.locale ?? "en",
    seasonalDecorationsEnabled: user.seasonalDecorationsEnabled ?? true,
    role: user.role,
    isActive: user.isActive,
    approvalStatus,
    termsAcceptedVersion: user.termsAcceptedVersion ?? null,
    termsAcceptedAt: user.termsAcceptedAt?.toISOString() ?? null,
    hasPassword: Boolean((user as { passwordHash?: string | null }).passwordHash),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

import type { Logger } from "@oryven/config";
import { instanceEmailSettings, instanceState, type OryvenDatabase } from "@oryven/database";
import { eq } from "drizzle-orm";
import {
  getInstanceDefaultLocale,
  renderLocalizedEmailWithPacks,
  resolveEffectiveLocale,
  sendInstanceEmail,
} from "../email/service.ts";

export interface AuthRoutesDeps {
  authService: AuthService;
  requireAuth: MiddlewareHandler<AppEnv>;
  sessionCookieName: string;
  sessionCookieSecure: boolean;
  oidcRedirectUri: string;
  appUrl: string;
  db?: OryvenDatabase;
  logger?: Logger;
}

export function registerAuthRoutes(app: OpenAPIHono<AppEnv>, deps: AuthRoutesDeps): void {
  const bootstrapStatusRoute = createRoute({
    method: "get",
    path: "/api/v1/bootstrap/status",
    tags: ["Bootstrap"],
    summary: "Return instance initialization state (UNINITIALIZED / INITIALIZED)",
    responses: {
      200: {
        description: "Instance bootstrap state",
        content: { "application/json": { schema: bootstrapStatusResponseSchema } },
      },
    },
  });

  app.openapi(bootstrapStatusRoute, async (c) => {
    const status = await deps.authService.getBootstrapStatus();
    return c.json(status, 200);
  });

  const bootstrapStartRoute = createRoute({
    method: "post",
    path: "/api/v1/bootstrap/start",
    tags: ["Bootstrap"],
    summary: "Validate one-time setup token and initiate OIDC bootstrap for the first ADMIN",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: bootstrapStartRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "OIDC authorization URL for protected admin bootstrap",
        content: { "application/json": { schema: bootstrapStartResponseSchema } },
      },
      403: {
        description: "Invalid setup token",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Instance already initialized",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      503: {
        description: "OIDC provider is not configured",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(bootstrapStartRoute, async (c) => {
    const { setupToken, redirectTo } = c.req.valid("json");
    const authorizationUrl = await deps.authService.startBootstrap(setupToken, redirectTo);
    return c.json({ authorizationUrl }, 200);
  });

  const bootstrapLocalRoute = createRoute({
    method: "post",
    path: "/api/v1/bootstrap/local",
    tags: ["Bootstrap"],
    summary:
      "Bootstrap the first local ADMIN user with setup token and password (no OIDC required)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: bootstrapLocalRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "First local administrator created and signed in",
        content: { "application/json": { schema: localAuthResponseSchema } },
      },
      403: {
        description: "Invalid setup token",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Instance already initialized or username conflict",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(bootstrapLocalRoute, async (c) => {
    const body = c.req.valid("json");
    const ipAddress =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? null;
    const result = await deps.authService.bootstrapLocalAdmin({
      ...body,
      acceptLanguage: c.req.header("accept-language") ?? null,
      userAgent: c.req.header("user-agent") ?? null,
      ipAddress,
    });

    setCookie(c, deps.sessionCookieName, result.rawToken, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      secure: deps.sessionCookieSecure,
      expires: result.expiresAt,
    });

    return c.json({ user: toUserProfileDto(result.user), pendingApproval: false }, 201);
  });

  const providersRoute = createRoute({
    method: "get",
    path: "/api/v1/auth/providers",
    tags: ["Authentication"],
    summary: "Check local and OIDC authentication availability and registration policy",
    responses: {
      200: {
        description: "Authentication configuration status",
        content: { "application/json": { schema: authProvidersResponseSchema } },
      },
    },
  });

  app.openapi(providersRoute, async (c) => {
    const [registrationMode, defaultLocale, emailRow, instanceRow] = await Promise.all([
      deps.authService.getEffectiveRegistrationMode(),
      deps.db ? getInstanceDefaultLocale(deps.db) : Promise.resolve("en" as const),
      deps.db
        ? deps.db
            .select({
              enabled: instanceEmailSettings.enabled,
              provider: instanceEmailSettings.provider,
            })
            .from(instanceEmailSettings)
            .where(eq(instanceEmailSettings.id, 1))
            .limit(1)
            .then((rows) => rows[0] ?? null)
            .catch(() => null)
        : Promise.resolve(null),
      deps.db
        ? deps.db
            .select({
              seasonalDecorationsEnabled: instanceState.seasonalDecorationsEnabled,
            })
            .from(instanceState)
            .where(eq(instanceState.id, 1))
            .limit(1)
            .then((rows) => rows[0] ?? null)
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    return c.json(
      {
        oidcEnabled: deps.authService.isOidcConfigured,
        oidcProvider: deps.authService.isOidcConfigured
          ? detectOidcProviderBranding(deps.authService.oidcIssuerUrl)
          : null,
        localAuthEnabled: true,
        magicLinkEnabled: Boolean(emailRow?.enabled && emailRow.provider !== "disabled"),
        publicRegistrationEnabled: registrationMode === "open",
        registrationMode,
        defaultLocale,
        seasonalDecorationsEnabled: instanceRow?.seasonalDecorationsEnabled ?? true,
        loginPath: "/api/v1/auth/login",
      },
      200,
    );
  });

  const localLoginRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/login/local",
    tags: ["Authentication"],
    summary: "Authenticate with local username or email and password",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: localLoginRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Authenticated and session cookie issued",
        content: { "application/json": { schema: localAuthResponseSchema } },
      },
      401: {
        description: "Invalid credentials",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      403: {
        description: "Account inactive, pending approval, or instance uninitialized",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(localLoginRoute, async (c) => {
    const body = c.req.valid("json");
    const ipAddress =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? null;
    const result = await deps.authService.loginLocal({
      ...body,
      userAgent: c.req.header("user-agent") ?? null,
      ipAddress,
    });

    setCookie(c, deps.sessionCookieName, result.rawToken, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      secure: deps.sessionCookieSecure,
      expires: result.expiresAt,
    });

    if (deps.db) {
      void recordAuditLog(deps.db, {
        category: "auth",
        action: "auth.login",
        actorUserId: result.user.id,
        actorUsername: result.user.username,
        targetType: "user",
        targetId: result.user.id,
        message: `User @${result.user.username} signed in (local)`,
        metadata: { method: "local" },
        ipAddress,
        requestId: c.get("requestId"),
      });
    }

    return c.json({ user: toUserProfileDto(result.user), pendingApproval: false }, 200);
  });

  const localRegisterRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/register",
    tags: ["Authentication"],
    summary: "Register a local user account with password (respects registration mode)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: localRegisterRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "User registered (and signed in unless approval is required)",
        content: { "application/json": { schema: localAuthResponseSchema } },
      },
      403: {
        description: "Registration restricted or invite token invalid",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Username or email already in use",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(localRegisterRoute, async (c) => {
    const body = c.req.valid("json");
    const ipAddress =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? null;
    const result = await deps.authService.registerLocal({
      ...body,
      acceptLanguage: c.req.header("accept-language") ?? null,
      userAgent: c.req.header("user-agent") ?? null,
      ipAddress,
    });

    if (result.rawToken && result.expiresAt) {
      setCookie(c, deps.sessionCookieName, result.rawToken, {
        httpOnly: true,
        sameSite: "Lax",
        path: "/",
        secure: deps.sessionCookieSecure,
        expires: result.expiresAt,
      });
    }

    if (!result.pendingApproval && result.user.email && deps.db && deps.logger) {
      const effectiveLocale = await resolveEffectiveLocale(deps.db, result.user.locale);
      const rendered = await renderLocalizedEmailWithPacks(
        deps.db,
        { kind: "welcome", username: result.user.username, appUrl: deps.appUrl },
        effectiveLocale,
      );
      void sendInstanceEmail(deps.db, deps.logger, {
        to: result.user.email,
        ...rendered,
      }).catch(() => undefined);
    }

    if (deps.db) {
      void recordAuditLog(deps.db, {
        category: "auth",
        action: "auth.register",
        actorUserId: result.user.id,
        actorUsername: result.user.username,
        targetType: "user",
        targetId: result.user.id,
        message: `User @${result.user.username} registered${result.pendingApproval ? " (pending approval)" : ""}`,
        metadata: {
          pendingApproval: result.pendingApproval,
          usedInvite: Boolean(body.inviteToken),
        },
        ipAddress,
        requestId: c.get("requestId"),
      });
      if (body.inviteToken) {
        void recordAuditLog(deps.db, {
          category: "invites",
          action: "invite.used",
          actorUserId: result.user.id,
          actorUsername: result.user.username,
          targetType: "user",
          targetId: result.user.id,
          message: `Registration invite redeemed by @${result.user.username}`,
          ipAddress,
          requestId: c.get("requestId"),
        });
      }
    }

    return c.json(
      { user: toUserProfileDto(result.user), pendingApproval: result.pendingApproval },
      201,
    );
  });

  const loginRoute = createRoute({
    method: "get",
    path: "/api/v1/auth/login",
    tags: ["Authentication"],
    summary: "Initiate OIDC Authorization Code + PKCE login redirect",
    request: {
      query: z.object({
        redirectTo: z.string().optional(),
        invite: z.string().max(256).optional(),
      }),
    },
    responses: {
      302: { description: "Redirect to configured OIDC provider" },
      403: {
        description: "Invalid invite token or instance uninitialized",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      503: {
        description: "OIDC provider is not configured",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(loginRoute, async (c) => {
    const { redirectTo, invite } = c.req.valid("query");
    try {
      const authorizationUrl = await deps.authService.startLogin(redirectTo, invite);
      return c.redirect(authorizationUrl, 302);
    } catch (err) {
      if (prefersBrowserHtml(c)) {
        const status = err instanceof HTTPException ? err.status : 500;
        const message = err instanceof Error ? err.message : "Authentication failed";
        return redirectBrowserAuthError(c, deps.appUrl, status, message);
      }
      throw err;
    }
  });

  const callbackRoute = createRoute({
    method: "get",
    path: "/api/v1/auth/callback",
    tags: ["Authentication"],
    summary: "Handle OIDC callback, resolve (issuer, subject) identity, and issue session cookie",
    request: {
      query: z.object({
        code: z.string().min(1).optional(),
        state: z.string().min(1).optional(),
        error: z.string().optional(),
        error_description: z.string().optional(),
      }),
    },
    responses: {
      302: { description: "Authenticated redirect back to application" },
      400: {
        description: "Invalid or expired OIDC callback state",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      401: {
        description: "OIDC token/claim verification failed",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      403: {
        description: "Registration disabled or account deactivated",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(callbackRoute, async (c) => {
    const query = c.req.valid("query");
    if (query.error) {
      const message = query.error_description ?? `OIDC provider returned error: ${query.error}`;
      if (prefersBrowserHtml(c)) {
        return redirectBrowserAuthError(c, deps.appUrl, 401, message);
      }
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED" as const,
            message,
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }

    if (!query.code || !query.state) {
      const message = "Missing required 'code' or 'state' callback parameters";
      if (prefersBrowserHtml(c)) {
        return redirectBrowserAuthError(c, deps.appUrl, 400, message);
      }
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message,
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const requestUrl = new URL(c.req.url);
    const callbackUrl = new URL(deps.oidcRedirectUri);
    callbackUrl.search = requestUrl.search;

    const ipAddress =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? null;

    let result: Awaited<ReturnType<AuthService["handleCallback"]>>;
    try {
      result = await deps.authService.handleCallback({
        callbackUrl,
        state: query.state,
        acceptLanguage: c.req.header("accept-language") ?? null,
        userAgent: c.req.header("user-agent") ?? null,
        ipAddress,
      });
    } catch (err) {
      if (prefersBrowserHtml(c)) {
        const status = err instanceof HTTPException ? err.status : 500;
        const message = err instanceof Error ? err.message : "Authentication failed";
        return redirectBrowserAuthError(c, deps.appUrl, status, message);
      }
      throw err;
    }

    setCookie(c, deps.sessionCookieName, result.rawToken, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      secure: deps.sessionCookieSecure,
      expires: result.expiresAt,
    });

    const destination = new URL(result.redirectTo, deps.appUrl).toString();
    return c.redirect(destination, 302);
  });

  app.use("/api/v1/auth/me", deps.requireAuth);
  app.use("/api/v1/auth/sessions", deps.requireAuth);
  app.use("/api/v1/auth/sessions/*", deps.requireAuth);
  app.use("/api/v1/auth/logout", deps.requireAuth);
  app.use("/api/v1/auth/logout-all", deps.requireAuth);

  const meRoute = createRoute({
    method: "get",
    path: "/api/v1/auth/me",
    tags: ["Authentication"],
    summary: "Return authenticated user and current session metadata",
    responses: {
      200: {
        description: "Authenticated principal",
        content: { "application/json": { schema: authMeResponseSchema } },
      },
      401: {
        description: "Unauthorized",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(meRoute, async (c) => {
    const auth = getAuthContext(c);
    const sessions = await deps.authService.listUserSessions(auth.user.id);
    const current = sessions.find((s) => s.id === auth.sessionId);

    return c.json(
      {
        user: toUserProfileDto(auth.user),
        session: current
          ? {
              id: current.id,
              userAgent: current.userAgent,
              ipAddress: current.ipAddress,
              lastSeenAt: current.lastSeenAt.toISOString(),
              expiresAt: current.expiresAt.toISOString(),
              createdAt: current.createdAt.toISOString(),
              isCurrent: true,
            }
          : {
              id: auth.sessionId,
              userAgent: null,
              ipAddress: null,
              lastSeenAt: new Date().toISOString(),
              expiresAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              isCurrent: true,
            },
      },
      200,
    );
  });

  const listSessionsRoute = createRoute({
    method: "get",
    path: "/api/v1/auth/sessions",
    tags: ["Authentication"],
    summary: "List active sessions for the authenticated user",
    responses: {
      200: {
        description: "Active sessions",
        content: { "application/json": { schema: sessionListResponseSchema } },
      },
    },
  });

  app.openapi(listSessionsRoute, async (c) => {
    const auth = getAuthContext(c);
    const sessions = await deps.authService.listUserSessions(auth.user.id);
    return c.json(
      {
        sessions: sessions.map((session) => ({
          id: session.id,
          userAgent: session.userAgent,
          ipAddress: session.ipAddress,
          lastSeenAt: session.lastSeenAt.toISOString(),
          expiresAt: session.expiresAt.toISOString(),
          createdAt: session.createdAt.toISOString(),
          isCurrent: session.id === auth.sessionId,
        })),
      },
      200,
    );
  });

  const revokeSessionRoute = createRoute({
    method: "delete",
    path: "/api/v1/auth/sessions/{sessionId}",
    tags: ["Authentication"],
    summary: "Revoke a specific session owned by the authenticated user",
    request: {
      params: z.object({
        sessionId: z.string().uuid(),
      }),
    },
    responses: {
      204: { description: "Session revoked" },
      404: {
        description: "Session not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(revokeSessionRoute, async (c) => {
    const auth = getAuthContext(c);
    const { sessionId } = c.req.valid("param");
    const revoked = await deps.authService.revokeSession(auth.user.id, sessionId);
    if (!revoked) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Session not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (sessionId === auth.sessionId) {
      deleteCookie(c, deps.sessionCookieName, { path: "/" });
    }
    return c.body(null, 204);
  });

  const logoutRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/logout",
    tags: ["Authentication"],
    summary: "Revoke the current session and clear the session cookie",
    responses: {
      204: { description: "Logged out" },
    },
  });

  app.openapi(logoutRoute, async (c) => {
    const auth = getAuthContext(c);
    await deps.authService.revokeSession(auth.user.id, auth.sessionId);
    deleteCookie(c, deps.sessionCookieName, { path: "/" });
    if (deps.db) {
      void recordAuditLog(deps.db, {
        category: "auth",
        action: "auth.logout",
        actorUserId: auth.user.id,
        actorUsername: auth.user.username,
        targetType: "user",
        targetId: auth.user.id,
        message: `User @${auth.user.username} signed out`,
        ipAddress: extractRequestIp(c),
        requestId: c.get("requestId"),
      });
    }
    return c.body(null, 204);
  });

  const logoutAllRoute = createRoute({
    method: "post",
    path: "/api/v1/auth/logout-all",
    tags: ["Authentication"],
    summary: "Revoke all active sessions belonging to the authenticated user",
    responses: {
      200: {
        description: "All sessions revoked",
        content: {
          "application/json": {
            schema: z.object({ revokedCount: z.number().int().nonnegative() }),
          },
        },
      },
    },
  });

  app.openapi(logoutAllRoute, async (c) => {
    const auth = getAuthContext(c);
    const revokedCount = await deps.authService.revokeAllUserSessions(auth.user.id);
    deleteCookie(c, deps.sessionCookieName, { path: "/" });
    if (deps.db) {
      void recordAuditLog(deps.db, {
        category: "auth",
        action: "auth.logout_all",
        actorUserId: auth.user.id,
        actorUsername: auth.user.username,
        targetType: "user",
        targetId: auth.user.id,
        message: `User @${auth.user.username} revoked all sessions (${revokedCount})`,
        metadata: { revokedCount },
        ipAddress: extractRequestIp(c),
        requestId: c.get("requestId"),
      });
    }
    return c.json({ revokedCount }, 200);
  });
}
