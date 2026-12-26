import { type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Logger } from "@oryven/config";
import {
  instanceEmailSettings,
  type OryvenDatabase,
  userSessions,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { and, eq, ne, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { setCookie } from "hono/cookie";
import type { AppEnv } from "../../types.ts";
import { extractRequestIp, recordAuditLog } from "../audit/service.ts";
import { generateRandomToken, hashPassword, sha256Hex } from "../auth/crypto.ts";
import { toUserProfileDto } from "../auth/routes.ts";
import { requireRole } from "../authorization/middleware.ts";
import {
  consumeAuthActionToken,
  createAuthActionToken,
  invalidateUserAuthActionTokens,
  renderLocalizedEmailWithPacks,
  resolveEffectiveLocale,
  sendInstanceEmail,
} from "./service.ts";

const EMAIL_ACTION_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_ACTION_MAX_PER_WINDOW = 5;

function createPerEmailActionLimiter(
  maxPerWindow = EMAIL_ACTION_MAX_PER_WINDOW,
  windowMs = EMAIL_ACTION_WINDOW_MS,
) {
  const buckets = new Map<string, number[]>();
  return {
    consume(key: string): boolean {
      const now = Date.now();
      const cutoff = now - windowMs;
      if (buckets.size > 5_000) {
        for (const [k, timestamps] of buckets) {
          if (timestamps.length === 0 || (timestamps[timestamps.length - 1] ?? 0) <= cutoff) {
            buckets.delete(k);
          }
        }
      }
      const existing = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
      if (existing.length >= maxPerWindow) {
        buckets.set(key, existing);
        return false;
      }
      existing.push(now);
      buckets.set(key, existing);
      return true;
    },
  };
}

export interface EmailRoutesDeps {
  db: OryvenDatabase;
  logger: Logger;
  appUrl: string;
  requireAuth: MiddlewareHandler<AppEnv>;
  sessionCookieName?: string;
  sessionCookieSecure?: boolean;
  sessionTtlSeconds?: number;
}

const updateEmailSettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    provider: z.enum(["disabled", "smtp", "http_relay"]).optional(),
    fromAddress: z.string().email().max(320).nullable().optional(),
    fromName: z.string().trim().min(1).max(128).optional(),
    smtpHost: z.string().trim().max(255).nullable().optional(),
    smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
    smtpSecure: z.boolean().optional(),
    smtpUser: z.string().trim().max(320).nullable().optional(),
    smtpPassword: z.string().max(1024).nullable().optional(),
    relayUrl: z.string().url().max(2048).nullable().optional(),
    relayApiKey: z.string().max(1024).nullable().optional(),
  })
  .strict();

export function registerEmailRoutes(app: OpenAPIHono<AppEnv>, deps: EmailRoutesDeps): void {
  // ── Admin-only Email Provider Configuration (#78) ──────────────────────────
  app.use("/api/v1/admin/email/*", deps.requireAuth, requireRole("ADMIN"));

  app.get("/api/v1/admin/email/settings", async (c) => {
    const [row] = await deps.db
      .select()
      .from(instanceEmailSettings)
      .where(eq(instanceEmailSettings.id, 1))
      .limit(1);

    return c.json(
      {
        enabled: row?.enabled ?? false,
        provider: row?.provider ?? "disabled",
        fromAddress: row?.fromAddress ?? null,
        fromName: row?.fromName ?? "Oryven",
        smtpHost: row?.smtpHost ?? null,
        smtpPort: row?.smtpPort ?? 587,
        smtpSecure: row?.smtpSecure ?? false,
        smtpUser: row?.smtpUser ?? null,
        hasSmtpPassword: Boolean(row?.smtpPassword),
        relayUrl: row?.relayUrl ?? null,
        hasRelayApiKey: Boolean(row?.relayApiKey),
        lastTestStatus: row?.lastTestStatus ?? null,
        lastTestedAt: row?.lastTestedAt ? row.lastTestedAt.toISOString() : null,
      },
      200,
    );
  });

  app.patch("/api/v1/admin/email/settings", async (c) => {
    const raw = await c.req.json().catch(() => ({}));
    const parsed = updateEmailSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid email configuration payload",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const input = parsed.data;
    const now = new Date();
    const [existing] = await deps.db
      .select()
      .from(instanceEmailSettings)
      .where(eq(instanceEmailSettings.id, 1))
      .limit(1);

    if (!existing) {
      await deps.db.insert(instanceEmailSettings).values({
        id: 1,
        enabled: input.enabled ?? false,
        provider: input.provider ?? "disabled",
        fromAddress: input.fromAddress ?? null,
        fromName: input.fromName ?? "Oryven",
        smtpHost: input.smtpHost ?? null,
        smtpPort: input.smtpPort ?? 587,
        smtpSecure: input.smtpSecure ?? false,
        smtpUser: input.smtpUser ?? null,
        smtpPassword: input.smtpPassword ?? null,
        relayUrl: input.relayUrl ?? null,
        relayApiKey: input.relayApiKey ?? null,
        updatedAt: now,
      });
    } else {
      await deps.db
        .update(instanceEmailSettings)
        .set({
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.provider !== undefined ? { provider: input.provider } : {}),
          ...(input.fromAddress !== undefined ? { fromAddress: input.fromAddress } : {}),
          ...(input.fromName !== undefined ? { fromName: input.fromName } : {}),
          ...(input.smtpHost !== undefined ? { smtpHost: input.smtpHost } : {}),
          ...(input.smtpPort !== undefined ? { smtpPort: input.smtpPort } : {}),
          ...(input.smtpSecure !== undefined ? { smtpSecure: input.smtpSecure } : {}),
          ...(input.smtpUser !== undefined ? { smtpUser: input.smtpUser } : {}),
          ...(input.smtpPassword !== undefined && input.smtpPassword !== ""
            ? { smtpPassword: input.smtpPassword }
            : {}),
          ...(input.relayUrl !== undefined ? { relayUrl: input.relayUrl } : {}),
          ...(input.relayApiKey !== undefined && input.relayApiKey !== ""
            ? { relayApiKey: input.relayApiKey }
            : {}),
          updatedAt: now,
        })
        .where(eq(instanceEmailSettings.id, 1));
    }

    const auth = c.get("auth");
    void recordAuditLog(deps.db, {
      category: "email",
      action: "email.config_updated",
      actorUserId: auth?.user.id ?? null,
      actorUsername: auth?.user.username ?? null,
      targetType: "email_settings",
      targetId: "1",
      message: `Updated email configuration (provider=${input.provider ?? existing?.provider ?? "disabled"}, enabled=${input.enabled ?? existing?.enabled ?? false})`,
      metadata: {
        provider: input.provider ?? existing?.provider ?? "disabled",
        enabled: input.enabled ?? existing?.enabled ?? false,
        smtpHost: input.smtpHost ?? existing?.smtpHost ?? null,
        smtpPort: input.smtpPort ?? existing?.smtpPort ?? null,
      },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json({ ok: true }, 200);
  });

  app.post("/api/v1/admin/email/test", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as { to?: string };
    const targetEmail = raw.to?.trim() || c.get("auth")?.user.email;
    if (!targetEmail || !targetEmail.includes("@")) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Provide a valid recipient email address for the test",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const effectiveLocale = await resolveEffectiveLocale(
      deps.db,
      c.get("auth")?.user.locale,
      c.req.header("accept-language"),
    );
    const rendered = await renderLocalizedEmailWithPacks(
      deps.db,
      { kind: "test", appUrl: deps.appUrl },
      effectiveLocale,
    );
    const result = await sendInstanceEmail(deps.db, deps.logger, {
      to: targetEmail,
      ...rendered,
    });

    await deps.db
      .update(instanceEmailSettings)
      .set({
        lastTestStatus: result.delivered ? "ok" : `error: ${result.error ?? "failed"}`.slice(0, 64),
        lastTestedAt: new Date(),
      })
      .where(eq(instanceEmailSettings.id, 1));

    const auth = c.get("auth");
    void recordAuditLog(deps.db, {
      logType: result.delivered ? "audit" : "system",
      category: "email",
      action: result.delivered ? "email.test_sent" : "email.delivery_failed",
      severity: result.delivered ? "info" : "error",
      actorUserId: auth?.user.id ?? null,
      actorUsername: auth?.user.username ?? null,
      targetType: "email",
      targetId: targetEmail,
      message: result.delivered
        ? `Sent test email to ${targetEmail} via ${result.provider}`
        : `Test email to ${targetEmail} failed: ${result.error ?? "unknown error"}`,
      metadata: { provider: result.provider, delivered: result.delivered, error: result.error },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json(result, result.delivered ? 200 : 502);
  });

  app.post("/api/v1/admin/email/send-invite", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as {
      to?: string;
      inviteUrl?: string;
      label?: string | null;
      locale?: string;
    };
    const to = raw.to?.trim();
    const inviteUrl = raw.inviteUrl?.trim();
    if (!to || !to.includes("@") || !inviteUrl) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Valid recipient email and inviteUrl are required",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const effectiveLocale = await resolveEffectiveLocale(
      deps.db,
      raw.locale,
      c.req.header("accept-language"),
    );
    const rendered = await renderLocalizedEmailWithPacks(
      deps.db,
      { kind: "invite", inviteUrl, label: raw.label ?? null },
      effectiveLocale,
    );
    const result = await sendInstanceEmail(deps.db, deps.logger, { to, ...rendered });
    const auth = c.get("auth");
    void recordAuditLog(deps.db, {
      logType: result.delivered ? "audit" : "system",
      category: "invites",
      action: result.delivered ? "invite.emailed" : "email.delivery_failed",
      severity: result.delivered ? "info" : "error",
      actorUserId: auth?.user.id ?? null,
      actorUsername: auth?.user.username ?? null,
      targetType: "email",
      targetId: to,
      message: result.delivered
        ? `Sent invite email to ${to}`
        : `Failed to send invite email to ${to}: ${result.error ?? "unknown error"}`,
      metadata: {
        label: raw.label ?? null,
        delivered: result.delivered,
        provider: result.provider,
      },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.json(result, 200);
  });

  app.post(
    "/api/v1/admin/users/:userId/password-reset",
    deps.requireAuth,
    requireRole("ADMIN"),
    async (c) => {
      const userId = c.req.param("userId");
      if (!/^[0-9a-f-]{36}$/i.test(userId)) {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR" as const,
              message: "Invalid user ID",
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }

      const [target] = await deps.db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!target) {
        return c.json(
          {
            error: {
              code: "NOT_FOUND" as const,
              message: "User not found",
              requestId: c.get("requestId"),
            },
          },
          404,
        );
      }

      const { rawToken } = await createAuthActionToken(deps.db, target.id, "password_reset", 30);
      const resetUrl = `${deps.appUrl.replace(/\/+$/, "")}/login?resetToken=${encodeURIComponent(rawToken)}`;

      if (!target.email) {
        return c.json(
          {
            ok: true,
            delivered: false,
            provider: "none",
            error: "User has no email address configured",
            resetUrl,
          },
          200,
        );
      }

      const effectiveLocale = await resolveEffectiveLocale(deps.db, target.locale);
      const rendered = await renderLocalizedEmailWithPacks(
        deps.db,
        { kind: "password_reset", resetUrl, expiresMinutes: 30 },
        effectiveLocale,
      );
      const result = await sendInstanceEmail(deps.db, deps.logger, {
        to: target.email,
        ...rendered,
      });

      const auth = c.get("auth");
      void recordAuditLog(deps.db, {
        category: "users",
        action: "user.password_reset_initiated",
        actorUserId: auth?.user.id ?? null,
        actorUsername: auth?.user.username ?? null,
        targetType: "user",
        targetId: target.id,
        message: `Admin initiated password reset for @${target.username} (delivered=${result.delivered})`,
        metadata: { targetUsername: target.username, delivered: result.delivered },
        ipAddress: extractRequestIp(c),
        requestId: c.get("requestId"),
      });

      return c.json(
        {
          ok: true,
          delivered: result.delivered,
          provider: result.provider,
          ...(result.error ? { error: result.error } : {}),
          ...(result.delivered ? {} : { resetUrl }),
        },
        200,
      );
    },
  );

  // ── Non-enumerable Password Reset Endpoints (#78) ──────────────────────────
  const perEmailLimiter = createPerEmailActionLimiter();

  app.post("/api/v1/auth/password-reset/request", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as { email?: string; locale?: string };
    const email = raw.email?.trim().toLowerCase();
    if (email?.includes("@") && perEmailLimiter.consume(`password_reset:${email}`)) {
      const [user] = await deps.db
        .select()
        .from(users)
        .where(sql`LOWER(${users.email}) = ${email}`)
        .limit(1);

      if (user?.isActive && user.approvalStatus === "approved") {
        const { rawToken } = await createAuthActionToken(deps.db, user.id, "password_reset", 30);
        const resetUrl = `${deps.appUrl.replace(/\/+$/, "")}/login?resetToken=${encodeURIComponent(rawToken)}`;
        const effectiveLocale = await resolveEffectiveLocale(
          deps.db,
          user.locale,
          raw.locale ?? c.req.header("accept-language"),
        );
        const rendered = await renderLocalizedEmailWithPacks(
          deps.db,
          { kind: "password_reset", resetUrl, expiresMinutes: 30 },
          effectiveLocale,
        );
        void sendInstanceEmail(deps.db, deps.logger, { to: email, ...rendered }).catch(
          () => undefined,
        );
        void recordAuditLog(deps.db, {
          category: "auth",
          action: "auth.password_reset.requested",
          actorUserId: user.id,
          actorUsername: user.username,
          targetType: "user",
          targetId: user.id,
          message: `Password reset requested for @${user.username}`,
          ipAddress: extractRequestIp(c),
          requestId: c.get("requestId"),
        });
      }
    }

    // Always return identical 200 response to prevent account enumeration
    return c.json(
      {
        ok: true,
        message: "If an account with that email exists, a password reset link has been sent.",
      },
      200,
    );
  });

  app.post("/api/v1/auth/password-reset/confirm", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as {
      token?: string;
      newPassword?: string;
    };
    const token = raw.token?.trim() ?? "";
    const newPassword = raw.newPassword ?? "";

    if (token.length < 16 || newPassword.length < 10) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid reset token or password (minimum 10 characters required)",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const consumed = await consumeAuthActionToken(deps.db, token, "password_reset");
    if (!consumed) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED" as const,
            message: "Reset link is invalid, expired, or has already been used",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await deps.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, consumed.userId));
    // Revoke existing sessions and any pending action tokens on password reset
    await withSystemBypassRls(deps.db, async (tx) => {
      await tx.delete(userSessions).where(eq(userSessions.userId, consumed.userId));
    });
    await invalidateUserAuthActionTokens(deps.db, consumed.userId);

    void recordAuditLog(deps.db, {
      category: "auth",
      action: "auth.password_reset.completed",
      actorUserId: consumed.userId,
      targetType: "user",
      targetId: consumed.userId,
      message: "User completed password reset and revoked existing sessions",
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json({ ok: true }, 200);
  });

  // ── Passwordless Magic Link Login Endpoints ────────────────────────────────
  app.post("/api/v1/auth/magic-link/request", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as { email?: string; locale?: string };
    const email = raw.email?.trim().toLowerCase();
    if (email?.includes("@") && perEmailLimiter.consume(`magic_login:${email}`)) {
      const [user] = await deps.db
        .select()
        .from(users)
        .where(sql`LOWER(${users.email}) = ${email}`)
        .limit(1);

      if (user?.isActive && user.approvalStatus === "approved") {
        const { rawToken } = await createAuthActionToken(deps.db, user.id, "magic_login", 15);
        const loginUrl = `${deps.appUrl.replace(/\/+$/, "")}/login?magicToken=${encodeURIComponent(rawToken)}`;
        const effectiveLocale = await resolveEffectiveLocale(
          deps.db,
          user.locale,
          raw.locale ?? c.req.header("accept-language"),
        );
        const rendered = await renderLocalizedEmailWithPacks(
          deps.db,
          { kind: "magic_login", loginUrl, expiresMinutes: 15, appUrl: deps.appUrl },
          effectiveLocale,
        );
        void sendInstanceEmail(deps.db, deps.logger, { to: email, ...rendered }).catch(
          () => undefined,
        );
        void recordAuditLog(deps.db, {
          category: "auth",
          action: "auth.magic_link.requested",
          actorUserId: user.id,
          actorUsername: user.username,
          targetType: "user",
          targetId: user.id,
          message: `Passwordless magic link requested for @${user.username}`,
          ipAddress: extractRequestIp(c),
          requestId: c.get("requestId"),
        });
      }
    }

    // Always return identical 200 response to prevent account enumeration
    return c.json(
      {
        ok: true,
        message: "If an account with that email exists, a sign-in link has been sent.",
      },
      200,
    );
  });

  app.post("/api/v1/auth/magic-link/verify", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as { token?: string };
    const token = raw.token?.trim() ?? "";

    if (token.length < 16) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid or missing magic sign-in token",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const consumed = await consumeAuthActionToken(deps.db, token, "magic_login");
    if (!consumed) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED" as const,
            message: "Sign-in link is invalid, expired, or has already been used",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }

    const [user] = await deps.db.select().from(users).where(eq(users.id, consumed.userId)).limit(1);

    if (!user || !user.isActive || user.approvalStatus !== "approved") {
      return c.json(
        {
          error: {
            code: "FORBIDDEN" as const,
            message: "Account is inactive or pending administrator approval",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    const ipAddress = extractRequestIp(c) ?? null;
    const rawSessionToken = generateRandomToken(32);
    const tokenHash = await sha256Hex(rawSessionToken);
    const ttlSeconds = deps.sessionTtlSeconds ?? 60 * 60 * 24 * 30;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    await withSystemBypassRls(deps.db, async (tx) => {
      await tx.insert(userSessions).values({
        userId: user.id,
        tokenHash,
        userAgent: c.req.header("user-agent") ?? null,
        ipAddress,
        expiresAt,
        lastSeenAt: new Date(),
      });
    });

    setCookie(c, deps.sessionCookieName ?? "oryven_session", rawSessionToken, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      secure: deps.sessionCookieSecure ?? false,
      expires: expiresAt,
    });

    void recordAuditLog(deps.db, {
      category: "auth",
      action: "auth.login",
      actorUserId: user.id,
      actorUsername: user.username,
      targetType: "user",
      targetId: user.id,
      message: `User @${user.username} signed in (magic_link)`,
      metadata: { method: "magic_link" },
      ipAddress,
      requestId: c.get("requestId"),
    });

    return c.json({ user: toUserProfileDto(user), pendingApproval: false }, 200);
  });

  // ── Confirm Pending Email Change via One-Time Magic Link ───────────────────
  app.post("/api/v1/auth/email-change/confirm", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as { token?: string; email?: string };
    const token = raw.token?.trim() ?? "";
    const normalizedEmail = raw.email?.trim().toLowerCase() ?? "";

    if (token.length < 16 || !normalizedEmail.includes("@") || normalizedEmail.length > 320) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid email confirmation link",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const consumed = await consumeAuthActionToken(deps.db, token, "email_verify", normalizedEmail);
    if (!consumed) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED" as const,
            message: "Confirmation link is invalid, expired, or has already been used",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }

    const conflict = await deps.db
      .select({ id: users.id })
      .from(users)
      .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, ne(users.id, consumed.userId)))
      .limit(1);

    if (conflict.length > 0) {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "This email address is already associated with another account.",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    const [updated] = await deps.db
      .update(users)
      .set({ email: normalizedEmail, updatedAt: new Date() })
      .where(eq(users.id, consumed.userId))
      .returning({ id: users.id, username: users.username });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "User not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    void recordAuditLog(deps.db, {
      category: "auth",
      action: "auth.email_change.confirmed",
      actorUserId: updated.id,
      actorUsername: updated.username,
      targetType: "user",
      targetId: updated.id,
      message: `Email address updated and confirmed for @${updated.username}`,
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json({ ok: true, email: normalizedEmail }, 200);
  });
}
