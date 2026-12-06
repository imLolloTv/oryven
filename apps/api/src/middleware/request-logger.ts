import type { Logger } from "@oryven/config";
import type { MiddlewareHandler } from "hono";

export function createRequestLoggerMiddleware(logger: Logger): MiddlewareHandler {
  return async (c, next) => {
    const requestId = c.req.header("x-request-id") ?? crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);

    const start = performance.now();
    await next();
    const durationMs = Math.round(performance.now() - start);

    logger.info("http.request", {
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs,
    });
  };
}
