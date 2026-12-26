import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Logger } from "@oryven/config";
import {
  installedPlugins,
  instanceState,
  type OryvenDatabase,
  registrationInvites,
  userApiKeys,
  userSessions,
  users,
  userTermsAcceptances,
  withSystemBypassRls,
  withUserContext,
} from "@oryven/database";
import {
  adminRegistrationSettingsSchema,
  adminUpdateUserSchema,
  apiErrorSchema,
  CURRENT_TERMS_VERSION,
  changePasswordSchema,
  createdRegistrationInviteResponseSchema,
  createRegistrationInviteSchema,
  paginationMetaSchema,
  registrationInviteListResponseSchema,
  updateProfileSchema,
  usernameAvailabilityQuerySchema,
  usernameAvailabilityResponseSchema,
  userProfileSchema,
  validateUsername,
} from "@oryven/shared";
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { extractRequestIp, recordAuditLog } from "../audit/service.ts";
import { generateRandomToken, hashPassword, sha256Hex, verifyPassword } from "../auth/crypto.ts";
import { probeOidcDiscovery } from "../auth/oidc-wizard.ts";
import { toUserProfileDto } from "../auth/routes.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";
import {
  createAuthActionToken,
  getInstanceDefaultLocale,
  invalidateUserAuthActionTokens,
  isInstanceEmailEnabled,
  parseSupportedLocale,
  renderLocalizedEmailWithPacks,
  resolveEffectiveLocale,
  sendInstanceEmail,
} from "../email/service.ts";

export interface UsersRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
  publicRegistrationEnabled?: boolean;
  logger?: Logger;
  appUrl?: string;
}

export function registerUsersRoutes(app: OpenAPIHono<AppEnv>, deps: UsersRoutesDeps): void {
  app.use("/api/v1/users/*", deps.requireAuth);
  app.use("/api/v1/api-keys", deps.requireAuth);
  app.use("/api/v1/api-keys/*", deps.requireAuth);
  app.use("/api/v1/admin/users", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/users/*", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/registration", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/oidc/*", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/invites", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/invites/*", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/locale", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/seasonal-decorations", deps.requireAuth, requireRole("ADMIN"));

  const LOCALE_CODE_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;

  async function isLocaleAvailable(rawLocale: string): Promise<string | null> {
    const normalized = rawLocale.trim().toLowerCase();
    if (!LOCALE_CODE_RE.test(normalized)) return null;
    if (normalized === "en" || normalized === "it") return normalized;
    const activePlugins = await deps.db
      .select({ manifestJson: installedPlugins.manifestJson })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));
    for (const plugin of activePlugins) {
      const manifest = plugin.manifestJson as {
        languagePacks?: Array<{ code?: string }>;
      } | null;
      if (
        Array.isArray(manifest?.languagePacks) &&
        manifest.languagePacks.some(
          (pack) => typeof pack?.code === "string" && pack.code.trim().toLowerCase() === normalized,
        )
      ) {
        return normalized;
      }
    }
    return null;
  }

  const avatarsDir = resolve(process.env.DATA_DIR ?? "/var/lib/oryven", "avatars");
  const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MiB
  const AVATAR_MIME_BY_EXT: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
  };

  function detectAvatarExtension(bytes: Uint8Array): "png" | "jpg" | "webp" | "gif" | null {
    if (bytes.length < 12) return null;
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return "png";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "jpg";
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return "gif";
    }
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return "webp";
    }
    return null;
  }

  app.post("/api/v1/users/me/avatar", async (c) => {
    const auth = getAuthContext(c);
    const formData = await c.req.formData().catch(() => null);
    const fileEntry = formData?.get("file");
    if (!fileEntry || typeof fileEntry === "string") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Missing image file field 'file'",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }
    if (fileEntry.size === 0 || fileEntry.size > MAX_AVATAR_BYTES) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Avatar image must be between 1 byte and 2 MiB",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }
    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const ext = detectAvatarExtension(bytes);
    if (!ext) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Unsupported image format. Please upload a PNG, JPEG, WebP, or GIF image.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    await mkdir(avatarsDir, { recursive: true });
    for (const candidateExt of Object.keys(AVATAR_MIME_BY_EXT)) {
      if (candidateExt !== ext) {
        await rm(resolve(avatarsDir, `${auth.user.id}.${candidateExt}`), { force: true }).catch(
          () => {},
        );
      }
    }
    await writeFile(resolve(avatarsDir, `${auth.user.id}.${ext}`), bytes);

    const avatarUrl = `/api/v1/users/${encodeURIComponent(auth.user.id)}/avatar?v=${Date.now()}`;
    await withSystemBypassRls(deps.db, (tx) =>
      tx.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, auth.user.id)),
    );

    return c.json({ avatarUrl }, 200);
  });

  app.delete("/api/v1/users/me/avatar", async (c) => {
    const auth = getAuthContext(c);
    for (const candidateExt of Object.keys(AVATAR_MIME_BY_EXT)) {
      await rm(resolve(avatarsDir, `${auth.user.id}.${candidateExt}`), { force: true }).catch(
        () => {},
      );
    }
    await withSystemBypassRls(deps.db, (tx) =>
      tx
        .update(users)
        .set({ avatarUrl: null, updatedAt: new Date() })
        .where(eq(users.id, auth.user.id)),
    );
    return c.body(null, 204);
  });

  app.get("/api/v1/users/:userId/avatar", async (c) => {
    const userId = c.req.param("userId");
    if (!/^[0-9a-f-]{36}$/i.test(userId)) {
      return c.body(null, 404);
    }
    for (const [ext, mime] of Object.entries(AVATAR_MIME_BY_EXT)) {
      try {
        const data = await readFile(resolve(avatarsDir, `${userId}.${ext}`));
        return c.body(data, 200, {
          "content-type": mime,
          "cache-control": "public, max-age=3600",
          "x-content-type-options": "nosniff",
        });
      } catch {
        // try next extension
      }
    }
    return c.body(null, 404);
  });

  app.delete("/api/v1/users/me", async (c) => {
    const auth = getAuthContext(c);
    const result = await withSystemBypassRls(deps.db, async (tx) => {
      const [target] = await tx
        .select({ id: users.id, username: users.username, role: users.role })
        .from(users)
        .where(eq(users.id, auth.user.id))
        .limit(1);
      if (!target) return { kind: "missing" as const };
      if (target.role === "OWNER") return { kind: "owner" as const };
      if (target.role === "ADMIN") {
        const activeAdmins = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, "ADMIN"), eq(users.isActive, true)))
          .for("update");
        if (activeAdmins.length <= 1) return { kind: "last_admin" as const };
      }
      await tx.delete(users).where(eq(users.id, auth.user.id));
      return { kind: "deleted" as const, username: target.username };
    });

    if (result.kind === "owner" || result.kind === "last_admin") {
      return c.json(
        {
          error: {
            code: "FORBIDDEN" as const,
            message:
              result.kind === "owner"
                ? "The instance owner account cannot be deleted here. Ask another owner to transfer ownership first."
                : "The last active administrator cannot delete their account.",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    if (result.kind === "missing") return c.body(null, 404);

    void recordAuditLog(deps.db, {
      category: "users",
      action: "user.self_deleted",
      actorUserId: null,
      actorUsername: result.username,
      targetType: "user",
      targetId: auth.user.id,
      message: `User ${result.username} deleted their account`,
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.body(null, 204);
  });

  app.post("/api/v1/admin/oidc/test", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      issuerUrl?: string;
      hasClientSecret?: boolean;
    };
    if (!body.issuerUrl?.trim()) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "issuerUrl is required",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const result = await probeOidcDiscovery(body.issuerUrl.trim(), Boolean(body.hasClientSecret));
    return c.json(result, 200);
  });

  const getMeRoute = createRoute({
    method: "get",
    path: "/api/v1/users/me",
    tags: ["Users"],
    summary: "Get the authenticated user's profile",
    responses: {
      200: {
        description: "Current user profile",
        content: { "application/json": { schema: userProfileSchema } },
      },
    },
  });

  app.openapi(getMeRoute, (c) => {
    const auth = getAuthContext(c);
    return c.json(toUserProfileDto(auth.user), 200);
  });

  const checkUsernameRoute = createRoute({
    method: "get",
    path: "/api/v1/users/username-availability",
    tags: ["Users"],
    summary: "Check whether a username is valid and available for the authenticated user",
    request: {
      query: usernameAvailabilityQuerySchema,
    },
    responses: {
      200: {
        description: "Username availability result",
        content: { "application/json": { schema: usernameAvailabilityResponseSchema } },
      },
    },
  });

  app.openapi(checkUsernameRoute, async (c) => {
    const auth = getAuthContext(c);
    const { username } = c.req.valid("query");
    const validation = validateUsername(username);
    if (!validation.valid) {
      return c.json(
        {
          available: false,
          normalized: validation.normalized,
          reason: validation.reason,
        },
        200,
      );
    }

    const conflict = await deps.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(sql`LOWER(${users.username}) = ${validation.normalized}`, ne(users.id, auth.user.id)),
      )
      .limit(1);

    if (conflict.length > 0) {
      return c.json(
        {
          available: false,
          normalized: validation.normalized,
          reason: "This username is already taken.",
        },
        200,
      );
    }

    return c.json(
      {
        available: true,
        normalized: validation.normalized,
        reason: null,
      },
      200,
    );
  });

  const updateMeRoute = createRoute({
    method: "patch",
    path: "/api/v1/users/me",
    tags: ["Users"],
    summary: "Update the authenticated user's username, display name, or avatar",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: updateProfileSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated user profile",
        content: { "application/json": { schema: userProfileSchema } },
      },
      400: {
        description: "Current password required to change email",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      401: {
        description: "Current password is incorrect",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      403: {
        description: "Cannot demote, deactivate, or reject the instance OWNER",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      404: {
        description: "User not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Username is already taken",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(updateMeRoute, async (c) => {
    const auth = getAuthContext(c);
    const input = c.req.valid("json");

    if (
      (input.confirmUsername && input.termsAcceptedVersion !== CURRENT_TERMS_VERSION) ||
      (input.termsAcceptedVersion !== undefined &&
        input.termsAcceptedVersion !== CURRENT_TERMS_VERSION)
    ) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Accept the current terms to continue.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    if (input.username !== undefined) {
      const conflict = await deps.db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`LOWER(${users.username}) = ${input.username}`, ne(users.id, auth.user.id)))
        .limit(1);

      if (conflict.length > 0) {
        return c.json(
          {
            error: {
              code: "CONFLICT" as const,
              message: "This username is already taken. Please choose another one.",
              requestId: c.get("requestId"),
            },
          },
          409,
        );
      }
    }

    const normalizedEmail =
      input.email === undefined
        ? undefined
        : input.email === null
          ? null
          : input.email.trim().toLowerCase();

    if (normalizedEmail) {
      const emailConflict = await deps.db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`LOWER(${users.email}) = ${normalizedEmail}`, ne(users.id, auth.user.id)))
        .limit(1);

      if (emailConflict.length > 0) {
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
    }

    const currentEmailLower = auth.user.email?.trim().toLowerCase() ?? null;
    const isEmailChangingToNewAddress = Boolean(
      normalizedEmail && normalizedEmail !== currentEmailLower,
    );
    const shouldConfirmEmailChange =
      isEmailChangingToNewAddress && (await isInstanceEmailEnabled(deps.db));

    if (isEmailChangingToNewAddress) {
      const [currentUser] = await deps.db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, auth.user.id))
        .limit(1);

      if (currentUser?.passwordHash) {
        if (!input.currentPassword) {
          return c.json(
            {
              error: {
                code: "VALIDATION_ERROR" as const,
                message: "Current password is required to change your email address.",
                requestId: c.get("requestId"),
              },
            },
            400,
          );
        }
        const passwordValid = await verifyPassword(input.currentPassword, currentUser.passwordHash);
        if (!passwordValid) {
          return c.json(
            {
              error: {
                code: "UNAUTHORIZED" as const,
                message: "Current password is incorrect.",
                requestId: c.get("requestId"),
              },
            },
            401,
          );
        }
      }
    }

    let validatedLocale: string | undefined;
    if (input.locale !== undefined) {
      const resolved = await isLocaleAvailable(input.locale);
      if (!resolved) {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR" as const,
              message: `Unsupported or uninstalled locale "${input.locale}".`,
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }
      validatedLocale = resolved;
    }

    const shouldConfirmUsername = input.username !== undefined || input.confirmUsername === true;

    let updated: (typeof users.$inferSelect)[];
    try {
      updated = await deps.db
        .update(users)
        .set({
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(shouldConfirmUsername ? { usernameConfirmed: true } : {}),
          ...(input.confirmUsername && input.termsAcceptedVersion
            ? { termsAcceptedVersion: input.termsAcceptedVersion, termsAcceptedAt: new Date() }
            : {}),
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(normalizedEmail !== undefined && !shouldConfirmEmailChange
            ? { email: normalizedEmail }
            : {}),
          ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
          ...(validatedLocale !== undefined ? { locale: validatedLocale } : {}),
          ...(input.seasonalDecorationsEnabled !== undefined
            ? { seasonalDecorationsEnabled: input.seasonalDecorationsEnabled }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, auth.user.id))
        .returning();
    } catch (err) {
      const pgCode =
        err && typeof err === "object" && "code" in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (pgCode === "23505") {
        return c.json(
          {
            error: {
              code: "CONFLICT" as const,
              message: "This username is already taken. Please choose another one.",
              requestId: c.get("requestId"),
            },
          },
          409,
        );
      }
      throw err;
    }

    const row = updated[0];
    if (!row) {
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

    if (input.confirmUsername && input.termsAcceptedVersion) {
      await withUserContext(deps.db, auth.user.id, async (tx) => {
        await tx
          .insert(userTermsAcceptances)
          .values({ userId: auth.user.id, termsVersion: CURRENT_TERMS_VERSION })
          .onConflictDoNothing();
      });
    }

    if (shouldConfirmEmailChange && normalizedEmail) {
      const { rawToken } = await createAuthActionToken(
        deps.db,
        auth.user.id,
        "email_verify",
        30,
        normalizedEmail,
      );
      const baseUrl = (deps.appUrl ?? "").replace(/\/+$/, "");
      const confirmUrl = `${baseUrl}/settings?confirmEmailToken=${encodeURIComponent(rawToken)}&pendingEmail=${encodeURIComponent(normalizedEmail)}`;
      const settingsUrl = `${baseUrl}/settings`;
      const effectiveLocale = await resolveEffectiveLocale(
        deps.db,
        row.locale,
        c.req.header("accept-language"),
      );

      if (deps.logger) {
        const confirmMail = await renderLocalizedEmailWithPacks(
          deps.db,
          {
            kind: "email_change_confirm",
            confirmUrl,
            newEmail: normalizedEmail,
            expiresMinutes: 30,
            appUrl: baseUrl || undefined,
          },
          effectiveLocale,
        );
        void sendInstanceEmail(deps.db, deps.logger, {
          to: normalizedEmail,
          ...confirmMail,
        }).catch(() => undefined);

        if (currentEmailLower) {
          const noticeMail = await renderLocalizedEmailWithPacks(
            deps.db,
            {
              kind: "email_change_notice",
              newEmail: normalizedEmail,
              settingsUrl,
              appUrl: baseUrl || undefined,
            },
            effectiveLocale,
          );
          void sendInstanceEmail(deps.db, deps.logger, {
            to: currentEmailLower,
            ...noticeMail,
          }).catch(() => undefined);
        }
      }

      void recordAuditLog(deps.db, {
        category: "auth",
        action: "auth.email_change.requested",
        actorUserId: auth.user.id,
        actorUsername: row.username,
        targetType: "user",
        targetId: auth.user.id,
        message: `Email change confirmation requested for @${row.username}`,
        ipAddress: extractRequestIp(c),
        requestId: c.get("requestId"),
      });

      return c.json({ ...toUserProfileDto(row), pendingEmail: normalizedEmail }, 200);
    }

    return c.json(toUserProfileDto(row), 200);
  });

  const changePasswordRoute = createRoute({
    method: "post",
    path: "/api/v1/users/me/password",
    tags: ["Users"],
    summary: "Change or set the authenticated user's local password",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: changePasswordSchema } },
      },
    },
    responses: {
      200: {
        description: "Password updated",
        content: {
          "application/json": {
            schema: z.object({ ok: z.boolean(), hasPassword: z.boolean() }),
          },
        },
      },
      400: {
        description: "Current password missing or invalid",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      401: {
        description: "Current password is incorrect",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      404: {
        description: "User not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(changePasswordRoute, async (c) => {
    const auth = getAuthContext(c);
    const input = c.req.valid("json");

    const [current] = await deps.db.select().from(users).where(eq(users.id, auth.user.id)).limit(1);

    if (!current) {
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

    if (current.passwordHash) {
      if (!input.currentPassword) {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR" as const,
              message: "Current password is required to set a new password.",
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }
      const valid = await verifyPassword(input.currentPassword, current.passwordHash);
      if (!valid) {
        return c.json(
          {
            error: {
              code: "UNAUTHORIZED" as const,
              message: "Current password is incorrect.",
              requestId: c.get("requestId"),
            },
          },
          401,
        );
      }
    }

    const nextHash = await hashPassword(input.newPassword);
    await deps.db
      .update(users)
      .set({ passwordHash: nextHash, updatedAt: new Date() })
      .where(eq(users.id, auth.user.id));

    // Invalidate any pending magic-link / reset / email-verify tokens on password change
    await invalidateUserAuthActionTokens(deps.db, auth.user.id);

    if (input.revokeOtherSessions) {
      await withUserContext(deps.db, auth.user.id, async (tx) => {
        await tx
          .delete(userSessions)
          .where(and(eq(userSessions.userId, auth.user.id), ne(userSessions.id, auth.sessionId)));
      });
    }

    void recordAuditLog(deps.db, {
      category: "auth",
      action: "auth.password.changed",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "user",
      targetId: auth.user.id,
      message: current.passwordHash
        ? `User @${auth.user.username} changed local password`
        : `User @${auth.user.username} set a local password`,
      metadata: { revokeOtherSessions: Boolean(input.revokeOtherSessions) },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json({ ok: true, hasPassword: true }, 200);
  });

  const adminListUsersRoute = createRoute({
    method: "get",
    path: "/api/v1/admin/users",
    tags: ["Admin"],
    summary: "List all users with search, filters, and sorting (ADMIN only)",
    request: {
      query: z.object({
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
        q: z.string().trim().max(120).optional(),
        role: z.enum(["OWNER", "ADMIN", "USER"]).optional(),
        status: z.enum(["all", "pending", "approved", "rejected", "inactive"]).optional(),
        sort: z.enum(["newest", "oldest", "username_asc"]).optional(),
      }),
    },
    responses: {
      200: {
        description: "Paginated user list",
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(userProfileSchema),
              pagination: paginationMetaSchema,
            }),
          },
        },
      },
      403: {
        description: "Forbidden",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(adminListUsersRoute, async (c) => {
    const { page, pageSize, q, role, status, sort } = c.req.valid("query");
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (q && q.length > 0) {
      const pattern = `%${q.toLowerCase()}%`;
      conditions.push(
        sql`(LOWER(${users.username}) LIKE ${pattern} OR LOWER(COALESCE(${users.displayName}, '')) LIKE ${pattern} OR LOWER(COALESCE(${users.email}, '')) LIKE ${pattern})`,
      );
    }
    if (role) {
      conditions.push(eq(users.role, role));
    }
    if (status === "pending") {
      conditions.push(eq(users.approvalStatus, "pending"));
    } else if (status === "rejected") {
      conditions.push(eq(users.approvalStatus, "rejected"));
    } else if (status === "approved") {
      conditions.push(and(eq(users.approvalStatus, "approved"), eq(users.isActive, true)));
    } else if (status === "inactive") {
      conditions.push(and(eq(users.approvalStatus, "approved"), eq(users.isActive, false)));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const orderExpr =
      sort === "oldest"
        ? users.createdAt
        : sort === "username_asc"
          ? users.username
          : desc(users.createdAt);

    const [totalRow, rows] = await Promise.all([
      deps.db.select({ value: count() }).from(users).where(whereClause),
      deps.db
        .select()
        .from(users)
        .where(whereClause)
        .orderBy(orderExpr)
        .limit(pageSize)
        .offset(offset),
    ]);

    const totalItems = Number(totalRow[0]?.value ?? 0);
    return c.json(
      {
        items: rows.map(toUserProfileDto),
        pagination: {
          page,
          pageSize,
          totalItems,
          totalPages: Math.ceil(totalItems / pageSize),
        },
      },
      200,
    );
  });

  const adminUpdateUserRoute = createRoute({
    method: "patch",
    path: "/api/v1/admin/users/{userId}",
    tags: ["Admin"],
    summary: "Update a user's role or active status (ADMIN only)",
    request: {
      params: z.object({ userId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: adminUpdateUserSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated user",
        content: { "application/json": { schema: userProfileSchema } },
      },
      403: {
        description: "Cannot demote, deactivate, or reject the instance OWNER",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      404: {
        description: "User not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Cannot demote or deactivate the last active ADMIN",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(adminUpdateUserRoute, async (c) => {
    const { userId } = c.req.valid("param");
    const input = c.req.valid("json");

    const outcome = await withSystemBypassRls(deps.db, async (tx) => {
      const targetRows = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      const target = targetRows[0];
      if (!target) {
        return { kind: "not_found" as const };
      }

      if (target.role === "OWNER") {
        const isDestructiveOwnerChange =
          input.role !== undefined ||
          input.isActive === false ||
          input.approvalStatus === "rejected" ||
          input.approvalStatus === "pending";
        if (isDestructiveOwnerChange) {
          return { kind: "owner_protected" as const };
        }
      }

      const nextApprovalStatus = input.approvalStatus ?? target.approvalStatus;
      const nextIsActive =
        input.approvalStatus === "rejected"
          ? false
          : input.isActive !== undefined
            ? input.isActive
            : input.approvalStatus === "approved"
              ? true
              : target.isActive;

      // Guard #54: cannot promote/change role on rejected, pending, or suspended/inactive accounts
      if (input.role !== undefined && (nextApprovalStatus !== "approved" || !nextIsActive)) {
        return { kind: "invalid_role_state" as const };
      }

      const willRemoveAdminPrivilege =
        target.role === "ADMIN" &&
        target.isActive &&
        (input.role === "USER" || nextIsActive === false || nextApprovalStatus === "rejected");

      if (willRemoveAdminPrivilege) {
        const activeAdminsResult = await tx
          .select({ value: count() })
          .from(users)
          .where(and(inArray(users.role, ["OWNER", "ADMIN"]), eq(users.isActive, true)));
        const activeAdmins = Number(activeAdminsResult[0]?.value ?? 0);
        if (activeAdmins <= 1) {
          return { kind: "last_admin" as const };
        }
      }

      const resolvedRole =
        input.approvalStatus === "rejected"
          ? ("USER" as const)
          : input.role !== undefined
            ? input.role
            : undefined;

      const updatedRows = await tx
        .update(users)
        .set({
          ...(resolvedRole !== undefined ? { role: resolvedRole } : {}),
          isActive: nextIsActive,
          approvalStatus: nextApprovalStatus,
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();

      return { kind: "ok" as const, user: updatedRows[0] };
    });

    if (outcome.kind === "not_found") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            messageCode: "ADMIN_USER_NOT_FOUND",
            message: "User not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (outcome.kind === "owner_protected") {
      return c.json(
        {
          error: {
            code: "FORBIDDEN" as const,
            messageCode: "ADMIN_OWNER_PROTECTED",
            message: "The instance OWNER account cannot be demoted, suspended, or rejected",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    if (outcome.kind === "invalid_role_state") {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message:
              "Cannot change roles for pending, rejected, or suspended accounts. Approve and activate the account first.",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    if (outcome.kind === "last_admin") {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "Cannot demote or deactivate the last active ADMIN user",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    if (!outcome.user) {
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

    if (input.approvalStatus !== undefined && outcome.user.email && deps.logger && deps.appUrl) {
      const loginUrl = `${deps.appUrl.replace(/\/+$/, "")}/login`;
      const effectiveLocale = await resolveEffectiveLocale(deps.db, outcome.user.locale);
      const rendered = await renderLocalizedEmailWithPacks(
        deps.db,
        { kind: "approval", approved: input.approvalStatus === "approved", loginUrl },
        effectiveLocale,
      );
      void sendInstanceEmail(deps.db, deps.logger, {
        to: outcome.user.email,
        ...rendered,
      }).catch(() => undefined);
    }

    const action =
      input.approvalStatus === "approved"
        ? "user.approved"
        : input.approvalStatus === "rejected"
          ? "user.rejected"
          : input.isActive === false
            ? "user.suspended"
            : input.isActive === true
              ? "user.reactivated"
              : input.role !== undefined
                ? "user.role_changed"
                : "user.updated";

    const actor = getAuthContext(c);
    void recordAuditLog(deps.db, {
      category: "users",
      action,
      actorUserId: actor.user.id,
      actorUsername: actor.user.username,
      targetType: "user",
      targetId: outcome.user.id,
      message: `Updated user @${outcome.user.username} (${action})`,
      metadata: {
        targetUsername: outcome.user.username,
        role: input.role,
        isActive: input.isActive,
        approvalStatus: input.approvalStatus,
      },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json(toUserProfileDto(outcome.user), 200);
  });

  app.delete("/api/v1/admin/users/:userId", async (c) => {
    const auth = getAuthContext(c);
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
    if (userId === auth.user.id) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN" as const,
            messageCode: "ADMIN_CANNOT_DELETE_SELF",
            message: "You cannot delete your own account from the admin panel",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    const outcome = await withSystemBypassRls(deps.db, async (tx) => {
      const [target] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!target) return { kind: "not_found" as const };
      if (target.role === "OWNER") return { kind: "owner_protected" as const };
      if (target.role === "ADMIN" && target.isActive) {
        const activeAdminsResult = await tx
          .select({ value: count() })
          .from(users)
          .where(and(inArray(users.role, ["OWNER", "ADMIN"]), eq(users.isActive, true)));
        if (Number(activeAdminsResult[0]?.value ?? 0) <= 1) {
          return { kind: "last_admin" as const };
        }
      }
      await tx.delete(users).where(eq(users.id, userId));
      return { kind: "deleted" as const, targetUsername: target.username };
    });

    if (outcome.kind === "not_found") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            messageCode: "ADMIN_USER_NOT_FOUND",
            message: "User not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    if (outcome.kind === "owner_protected") {
      return c.json(
        {
          error: {
            code: "FORBIDDEN" as const,
            messageCode: "ADMIN_OWNER_PROTECTED",
            message: "The instance OWNER account cannot be deleted",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    if (outcome.kind === "last_admin") {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "Cannot delete the last active ADMIN user",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }
    void recordAuditLog(deps.db, {
      category: "users",
      action: "user.deleted",
      severity: "warn",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "user",
      targetId: userId,
      message: `Deleted user account @${outcome.targetUsername}`,
      metadata: { targetUsername: outcome.targetUsername },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.body(null, 204);
  });

  const getRegistrationSettingsRoute = createRoute({
    method: "get",
    path: "/api/v1/admin/registration",
    tags: ["Admin"],
    summary: "Read current instance registration mode (PD-029, ADMIN only)",
    responses: {
      200: {
        description: "Registration settings",
        content: { "application/json": { schema: adminRegistrationSettingsSchema } },
      },
    },
  });

  app.openapi(getRegistrationSettingsRoute, async (c) => {
    const rows = await deps.db
      .select({ registrationMode: instanceState.registrationMode })
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    const stored = rows[0]?.registrationMode;
    const registrationMode: "open" | "invite_only" | "approval_required" =
      stored === "open"
        ? "open"
        : stored === "invite_only"
          ? "invite_only"
          : stored === "approval_required"
            ? "approval_required"
            : deps.publicRegistrationEnabled
              ? "open"
              : "invite_only";
    return c.json({ registrationMode }, 200);
  });

  const updateRegistrationSettingsRoute = createRoute({
    method: "patch",
    path: "/api/v1/admin/registration",
    tags: ["Admin"],
    summary:
      "Configure instance registration mode: open, invite_only, or approval_required (PD-029)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: adminRegistrationSettingsSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated registration settings",
        content: { "application/json": { schema: adminRegistrationSettingsSchema } },
      },
    },
  });

  app.openapi(updateRegistrationSettingsRoute, async (c) => {
    const auth = getAuthContext(c);
    const { registrationMode } = c.req.valid("json");
    await deps.db
      .update(instanceState)
      .set({ registrationMode, updatedAt: new Date() })
      .where(eq(instanceState.id, 1));
    void recordAuditLog(deps.db, {
      category: "instance",
      action: "instance.registration_mode_updated",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "instance",
      targetId: "1",
      message: `Changed registration mode to "${registrationMode}"`,
      metadata: { registrationMode },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.json({ registrationMode }, 200);
  });

  const listInvitesRoute = createRoute({
    method: "get",
    path: "/api/v1/admin/invites",
    tags: ["Admin"],
    summary: "List registration invite tokens (ADMIN only)",
    responses: {
      200: {
        description: "Invite list",
        content: { "application/json": { schema: registrationInviteListResponseSchema } },
      },
    },
  });

  app.openapi(listInvitesRoute, async (c) => {
    const rows = await deps.db
      .select()
      .from(registrationInvites)
      .orderBy(desc(registrationInvites.createdAt));

    return c.json(
      {
        items: rows.map((row) => ({
          id: row.id,
          label: row.label,
          maxUses: row.maxUses,
          useCount: row.useCount,
          expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
          revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
        })),
      },
      200,
    );
  });

  const createInviteRoute = createRoute({
    method: "post",
    path: "/api/v1/admin/invites",
    tags: ["Admin"],
    summary: "Create a single- or multi-use registration invite link (ADMIN only)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createRegistrationInviteSchema } },
      },
    },
    responses: {
      201: {
        description: "Created invite token (shown once)",
        content: { "application/json": { schema: createdRegistrationInviteResponseSchema } },
      },
    },
  });

  app.openapi(createInviteRoute, async (c) => {
    const auth = getAuthContext(c);
    const body = c.req.valid("json");
    const rawToken = generateRandomToken(24);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = body.expiresInDays
      ? new Date(Date.now() + body.expiresInDays * 86_400_000)
      : null;

    const [created] = await deps.db
      .insert(registrationInvites)
      .values({
        tokenHash,
        label: body.label ?? null,
        createdByUserId: auth.user.id,
        maxUses: body.maxUses,
        expiresAt,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create registration invite");
    }

    void recordAuditLog(deps.db, {
      category: "invites",
      action: "invite.created",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "invite",
      targetId: created.id,
      message: `Created registration invite "${created.label ?? "Untitled"}" (max uses: ${created.maxUses})`,
      metadata: { label: created.label, maxUses: created.maxUses },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json(
      {
        invite: {
          id: created.id,
          label: created.label,
          maxUses: created.maxUses,
          useCount: created.useCount,
          expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
          revokedAt: null,
          createdAt: created.createdAt.toISOString(),
        },
        token: rawToken,
        invitePath: `/api/v1/auth/login?invite=${encodeURIComponent(rawToken)}`,
      },
      201,
    );
  });

  const revokeInviteRoute = createRoute({
    method: "post",
    path: "/api/v1/admin/invites/{inviteId}/revoke",
    tags: ["Admin"],
    summary: "Revoke an active registration invite (ADMIN only)",
    request: {
      params: z.object({ inviteId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Invite revoked" },
      404: {
        description: "Invite not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Invite cannot be revoked (already used or already revoked)",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(revokeInviteRoute, async (c) => {
    const { inviteId } = c.req.valid("param");
    const [existing] = await deps.db
      .select()
      .from(registrationInvites)
      .where(eq(registrationInvites.id, inviteId))
      .limit(1);

    if (!existing) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Invite not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (existing.useCount >= existing.maxUses) {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "Invite has already been used and cannot be revoked",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    if (existing.revokedAt) {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "Invite is already revoked",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    const auth = getAuthContext(c);
    await deps.db
      .update(registrationInvites)
      .set({ revokedAt: new Date() })
      .where(eq(registrationInvites.id, inviteId));

    void recordAuditLog(deps.db, {
      category: "invites",
      action: "invite.revoked",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "invite",
      targetId: inviteId,
      message: `Revoked registration invite "${existing.label ?? inviteId}"`,
      metadata: { label: existing.label },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.body(null, 204);
  });

  const deleteInviteRoute = createRoute({
    method: "delete",
    path: "/api/v1/admin/invites/{inviteId}",
    tags: ["Admin"],
    summary: "Permanently delete a registration invite (ADMIN only)",
    request: {
      params: z.object({ inviteId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Invite permanently deleted" },
      404: {
        description: "Invite not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(deleteInviteRoute, async (c) => {
    const auth = getAuthContext(c);
    const { inviteId } = c.req.valid("param");
    const deleted = await deps.db
      .delete(registrationInvites)
      .where(eq(registrationInvites.id, inviteId))
      .returning({ id: registrationInvites.id, label: registrationInvites.label });

    if (deleted.length === 0) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Invite not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    void recordAuditLog(deps.db, {
      category: "invites",
      action: "invite.deleted",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "invite",
      targetId: inviteId,
      message: `Deleted registration invite "${deleted[0]?.label ?? inviteId}"`,
      metadata: { label: deleted[0]?.label ?? null },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.body(null, 204);
  });

  // ── Personal Scoped API Keys (#14) ─────────────────────────────────────────
  app.get("/api/v1/api-keys", async (c) => {
    const auth = getAuthContext(c);
    const rows = await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .select()
        .from(userApiKeys)
        .where(eq(userApiKeys.userId, auth.user.id))
        .orderBy(desc(userApiKeys.createdAt)),
    );
    return c.json(
      {
        items: rows.map((r) => ({
          id: r.id,
          name: r.name,
          keyPrefix: r.keyPrefix,
          scopes: r.scopes,
          lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
          expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
          revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
          createdAt: r.createdAt.toISOString(),
        })),
      },
      200,
    );
  });

  app.post("/api/v1/api-keys", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json()) as {
      name?: string;
      scopes?: string[];
      expiresInDays?: number | null;
    };
    const name = body.name?.trim();
    if (!name || name.length > 128) {
      return c.json(
        { error: { code: "VALIDATION_ERROR", message: "Valid key name required" } },
        400,
      );
    }
    const scopes =
      Array.isArray(body.scopes) && body.scopes.length > 0 ? body.scopes : ["library:read"];
    const rawKey = `ory_pat_${generateRandomToken(24)}`;
    const keyPrefix = rawKey.slice(0, 16);
    const keyHash = await sha256Hex(rawKey);
    const expiresAt =
      typeof body.expiresInDays === "number" && body.expiresInDays > 0
        ? new Date(Date.now() + body.expiresInDays * 86_400_000)
        : null;

    const [created] = await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .insert(userApiKeys)
        .values({
          userId: auth.user.id,
          name,
          keyPrefix,
          keyHash,
          scopes,
          expiresAt,
        })
        .returning(),
    );

    if (!created) {
      throw new Error("Failed to create personal API key");
    }

    void recordAuditLog(deps.db, {
      category: "auth",
      action: "api_key.created",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "api_key",
      targetId: created.id,
      message: `Created personal API key "${created.name}" (${created.keyPrefix}…)`,
      metadata: { name: created.name, keyPrefix: created.keyPrefix, scopes: created.scopes },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json(
      {
        apiKey: {
          id: created.id,
          name: created.name,
          keyPrefix: created.keyPrefix,
          scopes: created.scopes,
          lastUsedAt: null,
          expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
          revokedAt: null,
          createdAt: created.createdAt.toISOString(),
        },
        token: rawKey,
      },
      201,
    );
  });

  app.delete("/api/v1/api-keys/:keyId", async (c) => {
    const auth = getAuthContext(c);
    const keyId = c.req.param("keyId");
    const updated = await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .update(userApiKeys)
        .set({ revokedAt: new Date() })
        .where(and(eq(userApiKeys.id, keyId), eq(userApiKeys.userId, auth.user.id)))
        .returning({ id: userApiKeys.id }),
    );
    if (updated.length === 0) {
      return c.json({ error: { code: "NOT_FOUND", message: "API key not found" } }, 404);
    }
    void recordAuditLog(deps.db, {
      category: "auth",
      action: "api_key.revoked",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "api_key",
      targetId: keyId,
      message: `Revoked personal API key ${keyId}`,
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.body(null, 204);
  });

  // ── Instance Default Language (fallback for new users & emails) ────────────
  app.get("/api/v1/admin/locale", async (c) => {
    const defaultLocale = await getInstanceDefaultLocale(deps.db);
    return c.json({ defaultLocale }, 200);
  });

  app.patch("/api/v1/admin/locale", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json().catch(() => ({}))) as { defaultLocale?: string };
    const parsed =
      typeof body.defaultLocale === "string"
        ? (parseSupportedLocale(body.defaultLocale) ??
          (await isLocaleAvailable(body.defaultLocale)))
        : null;
    if (!parsed) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "defaultLocale must be an installed or built-in locale (e.g. en, it)",
          },
        },
        400,
      );
    }
    await deps.db
      .update(instanceState)
      .set({ defaultLocale: parsed, updatedAt: new Date() })
      .where(eq(instanceState.id, 1));
    void recordAuditLog(deps.db, {
      category: "instance",
      action: "instance.default_locale_updated",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "instance",
      targetId: "1",
      message: `Updated default instance language to "${parsed}"`,
      metadata: { defaultLocale: parsed },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.json({ defaultLocale: parsed }, 200);
  });

  // ── Instance Seasonal Decorations (master toggle for all users) ───────────
  app.get("/api/v1/admin/seasonal-decorations", async (c) => {
    const rows = await deps.db
      .select({ enabled: instanceState.seasonalDecorationsEnabled })
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    return c.json({ enabled: rows[0]?.enabled ?? true }, 200);
  });

  app.patch("/api/v1/admin/seasonal-decorations", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json().catch(() => ({}))) as { enabled?: unknown };
    if (typeof body.enabled !== "boolean") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "enabled must be a boolean",
          },
        },
        400,
      );
    }
    const enabled = body.enabled;
    await deps.db
      .update(instanceState)
      .set({ seasonalDecorationsEnabled: enabled, updatedAt: new Date() })
      .where(eq(instanceState.id, 1));
    void recordAuditLog(deps.db, {
      category: "instance",
      action: "instance.seasonal_decorations_updated",
      actorUserId: auth.user.id,
      targetType: "instance_state",
      targetId: "1",
      message: enabled
        ? "Enabled seasonal decorations instance-wide"
        : "Disabled seasonal decorations instance-wide",
      metadata: { enabled },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });
    return c.json({ enabled }, 200);
  });
}
