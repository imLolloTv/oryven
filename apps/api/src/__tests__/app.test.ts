import { createLogger } from "@oryven/config";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";

function makeTestApp(dbOk = true) {
  const logger = createLogger({
    service: "oryven-api-test",
    level: "error",
    sink: () => {},
  });

  return createApp({
    version: "0.1.0-test",
    appUrl: "http://localhost:8080",
    corsOrigin: "http://localhost:5173",
    publicRegistrationEnabled: false,
    rateLimitMax: 100,
    rateLimitWindowMs: 60_000,
    logger,
    checkDatabase: async () =>
      dbOk ? { ok: true, latencyMs: 2 } : { ok: false, latencyMs: 5, error: "connection refused" },
  });
}

describe("Oryven API Milestone 0", () => {
  it("returns 200 on GET /health and GET /api/v1/health", async () => {
    const app = makeTestApp(true);

    const resRoot = await app.request("/health");
    expect(resRoot.status).toBe(200);
    const bodyRoot = (await resRoot.json()) as { status: string; service: string };
    expect(bodyRoot.status).toBe("ok");
    expect(bodyRoot.service).toBe("oryven-api");

    const resV1 = await app.request("/api/v1/health");
    expect(resV1.status).toBe(200);

    const degradedApp = makeTestApp(false);
    const resDown = await degradedApp.request("/health");
    expect(resDown.status).toBe(503);
    const bodyDown = (await resDown.json()) as { status: string };
    expect(bodyDown.status).toBe("degraded");

    // /api/v1/health is a pure process liveness probe and stays 200 even when DB is down
    const resV1Down = await degradedApp.request("/api/v1/health");
    expect(resV1Down.status).toBe(200);
    const bodyV1Down = (await resV1Down.json()) as { status: string };
    expect(bodyV1Down.status).toBe("ok");
  });

  it("returns 200 on GET /ready when database is up and 503 when database is down", async () => {
    const healthyApp = makeTestApp(true);
    const readyRes = await healthyApp.request("/ready");
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as { status: string };
    expect(readyBody.status).toBe("ready");

    const degradedApp = makeTestApp(false);
    const downRes = await degradedApp.request("/ready");
    expect(downRes.status).toBe(503);
    const downBody = (await downRes.json()) as {
      status: string;
      checks: { database: { status: string } };
    };
    expect(downBody.status).toBe("not_ready");
    expect(downBody.checks.database.status).toBe("down");
  });

  it("exposes system metadata and OpenAPI spec", async () => {
    const app = makeTestApp(true);

    const sysRes = await app.request("/api/v1/system");
    expect(sysRes.status).toBe(200);
    const sysBody = (await sysRes.json()) as {
      name: string;
      activeMediaTypes: string[];
      modules: Array<{ name: string; status: string }>;
    };
    expect(sysBody.name).toBe("Oryven");
    expect(sysBody.activeMediaTypes).toEqual(["movie", "tv_show"]);
    expect(sysBody.modules.some((m) => m.name === "health" && m.status === "implemented")).toBe(
      true,
    );
    expect(sysBody.modules.some((m) => m.name === "tv" && m.status === "implemented")).toBe(true);
    expect(
      sysBody.modules.some((m) => m.name === "collections" && m.status === "implemented"),
    ).toBe(true);

    const specRes = await app.request("/api/v1/openapi.json");
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths["/api/v1/system"]).toBeDefined();
  });

  it("returns standardized 404 ApiError envelope for unknown routes", async () => {
    const app = makeTestApp(true);
    const res = await app.request("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string; requestId?: string } };
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBeDefined();
  });
});
