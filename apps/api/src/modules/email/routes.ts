import { type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Logger } from "@oryven/config";
import { instanceEmailSettings, type OryvenDatabase, userSessions, users } from "@oryven/database";
import { eq, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { hashPassword } from "../auth/crypto.ts";
import { requireRole } from "../authorization/middleware.ts";
import {
  consumeAuthActionToken,
  createAuthActionToken,
  renderLocalizedEmail,
  resolveEffectiveLocale,
  sendInstanceEmail,
} from "./service.ts";

export interface EmailRoutesDeps {
  db: OryvenDatabase;
  logger: Logger;
  appUrl: string;
  requireAuth: MiddlewareHandler<AppEnv>;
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
    const rendered = renderLocalizedEmail({ kind: "test", appUrl: deps.appUrl }, effectiveLocale);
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
    const rendered = renderLocalizedEmail(
      { kind: "invite", inviteUrl, label: raw.label ?? null },
      effectiveLocale,
    );
    const result = await sendInstanceEmail(deps.db, deps.logger, { to, ...rendered });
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
      const rendered = renderLocalizedEmail(
        { kind: "password_reset", resetUrl, expiresMinutes: 30 },
        effectiveLocale,
      );
      const result = await sendInstanceEmail(deps.db, deps.logger, {
        to: target.email,
        ...rendered,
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
  app.post("/api/v1/auth/password-reset/request", async (c) => {
    const raw = (await c.req.json().catch(() => ({}))) as { email?: string; locale?: string };
    const email = raw.email?.trim().toLowerCase();
    if (email?.includes("@")) {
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
        const rendered = renderLocalizedEmail(
          { kind: "password_reset", resetUrl, expiresMinutes: 30 },
          effectiveLocale,
        );
        void sendInstanceEmail(deps.db, deps.logger, { to: email, ...rendered }).catch(
          () => undefined,
        );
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
    // Revoke existing sessions on password reset
    await deps.db.delete(userSessions).where(eq(userSessions.userId, consumed.userId));

    return c.json({ ok: true }, 200);
  });
}
