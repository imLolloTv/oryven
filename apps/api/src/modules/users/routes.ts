import { type OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { type OryvenDatabase, users, withSystemBypassRls } from "@oryven/database";
import {
  adminUpdateUserSchema,
  apiErrorSchema,
  paginationMetaSchema,
  updateProfileSchema,
  userProfileSchema,
  usernameAvailabilityQuerySchema,
  usernameAvailabilityResponseSchema,
  validateUsername,
} from "@oryven/shared";
import { and, count, desc, eq, ne, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { toUserProfileDto } from "../auth/routes.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";

export interface UsersRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

export function registerUsersRoutes(app: OpenAPIHono<AppEnv>, deps: UsersRoutesDeps): void {
  app.use("/api/v1/users/*", deps.requireAuth);
  app.use("/api/v1/admin/users", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/users/*", deps.requireAuth, requireRole("ADMIN"));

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

    const shouldConfirmUsername = input.username !== undefined || input.confirmUsername === true;

    let updated: (typeof users.$inferSelect)[];
    try {
      updated = await deps.db
        .update(users)
        .set({
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(shouldConfirmUsername ? { usernameConfirmed: true } : {}),
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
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

    return c.json(toUserProfileDto(row), 200);
  });

  const adminListUsersRoute = createRoute({
    method: "get",
    path: "/api/v1/admin/users",
    tags: ["Admin"],
    summary: "List all users (ADMIN only)",
    request: {
      query: z.object({
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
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
    const { page, pageSize } = c.req.valid("query");
    const offset = (page - 1) * pageSize;

    const [totalRow, rows] = await Promise.all([
      deps.db.select({ value: count() }).from(users),
      deps.db.select().from(users).orderBy(desc(users.createdAt)).limit(pageSize).offset(offset),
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

      const willRemoveAdminPrivilege =
        target.role === "ADMIN" &&
        target.isActive &&
        (input.role === "USER" || input.isActive === false);

      if (willRemoveAdminPrivilege) {
        const activeAdminsResult = await tx
          .select({ value: count() })
          .from(users)
          .where(and(eq(users.role, "ADMIN"), eq(users.isActive, true)));
        const activeAdmins = Number(activeAdminsResult[0]?.value ?? 0);
        if (activeAdmins <= 1) {
          return { kind: "last_admin" as const };
        }
      }

      const updatedRows = await tx
        .update(users)
        .set({
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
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
            message: "User not found",
            requestId: c.get("requestId"),
          },
        },
        404,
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

    return c.json(toUserProfileDto(outcome.user), 200);
  });
}
