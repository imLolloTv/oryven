import type { Logger } from "@oryven/config";
import type { ApiErrorResponse } from "@oryven/shared";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";

export function handleNotFound(c: Context): Response {
  const requestId = c.get("requestId") as string | undefined;
  const body: ApiErrorResponse = {
    error: {
      code: "NOT_FOUND",
      message: `Route ${c.req.method} ${c.req.path} was not found`,
      requestId,
    },
  };
  return c.json(body, 404);
}

export function createErrorHandler(logger: Logger) {
  return (err: Error, c: Context): Response => {
    const requestId = c.get("requestId") as string | undefined;

    if (err instanceof ZodError) {
      const body: ApiErrorResponse = {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          requestId,
          details: err.flatten(),
        },
      };
      return c.json(body, 400);
    }

    if (err instanceof HTTPException) {
      const body: ApiErrorResponse = {
        error: {
          code:
            err.status === 401
              ? "UNAUTHORIZED"
              : err.status === 403
                ? "FORBIDDEN"
                : err.status === 404
                  ? "NOT_FOUND"
                  : "VALIDATION_ERROR",
          message: err.message,
          requestId,
        },
      };
      return c.json(body, err.status);
    }

    logger.error("http.unhandled_error", {
      requestId,
      path: c.req.path,
      method: c.req.method,
      error: err,
    });

    const body: ApiErrorResponse = {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        requestId,
      },
    };
    return c.json(body, 500);
  };
}
