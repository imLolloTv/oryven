import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createCsrfMiddleware } from "../middleware/csrf.ts";
import type { AppEnv } from "../types.ts";

describe("createCsrfMiddleware (fail-closed)", () => {
  const COOKIE = "oryven_session";
  const ALLOWED = ["http://localhost:8080", "https://oryven.example.org"];

  function buildTestApp() {
    const app = new Hono<AppEnv>();
    app.use("*", async (c, next) => {
      c.set("requestId", "csrf-test-req");
      await next();
    });
    app.use(
      "/api/v1/*",
      createCsrfMiddleware({
        sessionCookieName: COOKIE,
        allowedOrigins: ALLOWED,
      }),
    );
    app.get("/api/v1/items", (c) => c.json({ ok: true }, 200));
    app.post("/api/v1/items", (c) => c.json({ ok: true }, 200));
    return app;
  }

  it("allows same-origin Origin on cookie-authenticated mutative request", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Origin: "http://localhost:8080",
      },
    });
    expect(res.status).toBe(200);
  });

  it("rejects cross-origin Origin on cookie-authenticated mutative request", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Origin: "https://evil.example",
      },
    });
    expect(res.status).toBe(403);
  });

  it("allows same-origin Referer when Origin is absent", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Referer: "https://oryven.example.org/library?filter=movies",
      },
    });
    expect(res.status).toBe(200);
  });

  it("rejects cross-origin Referer when Origin is absent", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Referer: "https://evil.example/attack.html",
      },
    });
    expect(res.status).toBe(403);
  });

  it("rejects cookie-authenticated mutative request when all origin headers are missing", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        "X-Requested-With": "XMLHttpRequest", // client-controllable header must NOT bypass CSRF
      },
    });
    expect(res.status).toBe(403);
  });

  it("rejects inconsistent or malformed origin headers", async () => {
    const app = buildTestApp();

    // Origin same-origin vs Referer cross-origin
    const res1 = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Origin: "http://localhost:8080",
        Referer: "https://oryven.example.org/other",
      },
    });
    expect(res1.status).toBe(403);

    // Origin same-origin vs Sec-Fetch-Site cross-site
    const res2 = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Origin: "http://localhost:8080",
        "Sec-Fetch-Site": "cross-site",
      },
    });
    expect(res2.status).toBe(403);

    // Opaque/null Origin
    const res3 = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
        Origin: "null",
      },
    });
    expect(res3.status).toBe(403);
  });

  it("allows non-mutative GET requests with session cookie and no origin headers", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "GET",
      headers: {
        Cookie: `${COOKIE}=session-abc`,
      },
    });
    expect(res.status).toBe(200);
  });

  it("allows non-browser Bearer-authenticated mutative requests without session cookie or Origin", async () => {
    const app = buildTestApp();
    const res = await app.request("/api/v1/items", {
      method: "POST",
      headers: {
        Authorization: "Bearer cli-session-token",
      },
    });
    expect(res.status).toBe(200);
  });
});
