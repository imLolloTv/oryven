import { randomUUID } from "node:crypto";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ServerWebSocket } from "bun";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import type { AuthService } from "../auth/service.ts";
import { realtimeHub } from "./hub.ts";

export interface RealtimeWsData {
  clientId: string;
  userId: string;
  role: string;
  lastSeq: number;
}

export interface RealtimeRoutesDeps {
  requireAuth: MiddlewareHandler<AppEnv>;
}

export function registerRealtimeRoutes(app: OpenAPIHono<AppEnv>, deps: RealtimeRoutesDeps): void {
  app.use("/api/v1/realtime/status", deps.requireAuth);

  app.get("/api/v1/realtime/status", (c) => {
    const stats = realtimeHub.getStats();
    return c.json(
      {
        status: "ok",
        transport: "websocket",
        endpoint: "/api/v1/realtime/ws",
        ...stats,
      },
      200,
    );
  });
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

/**
 * Authenticates an incoming HTTP Upgrade request for `/api/v1/realtime/ws` using
 * either the session cookie or an Authorization Bearer token.
 */
export async function authenticateRealtimeUpgrade(
  req: Request,
  authService: AuthService,
  sessionCookieName: string,
): Promise<RealtimeWsData | null> {
  const url = new URL(req.url);
  const authHeader = req.headers.get("authorization");
  let rawToken: string | null = null;
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    rawToken = authHeader.slice(7).trim() || null;
  }
  if (!rawToken) {
    rawToken = parseCookieHeader(req.headers.get("cookie"), sessionCookieName);
  }
  if (!rawToken) return null;

  const resolved = await authService.authenticateToken(rawToken);
  if (!resolved) return null;

  const rawLastSeq = Number(url.searchParams.get("lastSeq") ?? "0");
  const lastSeq = Number.isFinite(rawLastSeq) && rawLastSeq > 0 ? Math.trunc(rawLastSeq) : 0;

  return {
    clientId: randomUUID(),
    userId: resolved.user.id,
    role: resolved.user.role,
    lastSeq,
  };
}

/**
 * Bun native WebSocket lifecycle handlers for `/api/v1/realtime/ws`.
 */
export const realtimeWebSocketHandlers = {
  open(ws: ServerWebSocket<RealtimeWsData>) {
    const { clientId, userId, role, lastSeq } = ws.data;
    realtimeHub.registerClient({
      id: clientId,
      userId,
      role,
      send: (payload) => {
        ws.send(payload);
      },
      close: () => {
        ws.close(1000, "closed");
      },
    });

    const missed = realtimeHub.getMissedEvents(userId, role, lastSeq);
    ws.send(
      JSON.stringify({
        kind: "welcome",
        clientId,
        seq: missed.currentSeq,
        resyncRequired: missed.truncated,
      }),
    );

    for (const event of missed.events) {
      ws.send(JSON.stringify({ kind: "event", event }));
    }
  },

  message(ws: ServerWebSocket<RealtimeWsData>, message: string | Buffer) {
    try {
      const text = typeof message === "string" ? message : message.toString("utf8");
      const parsed = JSON.parse(text) as { kind?: string };
      if (parsed.kind === "ping") {
        ws.send(JSON.stringify({ kind: "pong", ts: Date.now() }));
      }
    } catch {
      // Ignore malformed client frames
    }
  },

  close(ws: ServerWebSocket<RealtimeWsData>) {
    realtimeHub.unregisterClient(ws.data.clientId);
  },
};
