import { OpenAPIHono } from "@hono/zod-openapi";
import type { OryvenDatabase } from "@oryven/database";
import { describe, expect, it } from "vitest";
import type { AppEnv } from "../../../types.ts";
import { registerCalendarRoutes } from "../routes.ts";

describe("Core calendar ICS feed removal (#195)", () => {
  it("returns 410 Gone with migration instructions pointing to oryven-plugin-ics-calendar", async () => {
    const app = new OpenAPIHono<AppEnv>();
    registerCalendarRoutes(app, {
      db: {} as OryvenDatabase,
      requireAuth: async (_c, next) => {
        await next();
      },
    });

    const res = await app.request("/api/v1/calendar/feed.ics");
    expect(res.status).toBe(410);
    const body = (await res.json()) as {
      error: { code: string; message: string; migrationUrl: string };
    };
    expect(body.error.code).toBe("GONE");
    expect(body.error.migrationUrl).toBe("/api/v1/p/oryven-plugin-ics-calendar/feed.ics");
    expect(body.error.message).toContain("oryven-plugin-ics-calendar");
  });
});
