import type { Logger } from "@oryven/config";
import type { OryvenDatabase } from "@oryven/database";
import type { ApiErrorResponse } from "@oryven/shared";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";
import { recordAuditLog } from "../modules/audit/service.ts";

function isBrowserNavigation(c: Context): boolean {
  if (c.req.method !== "GET") return false;
  const secFetchMode = c.req.header("sec-fetch-mode")?.toLowerCase();
  if (secFetchMode === "navigate") return true;
  const accept = c.req.header("accept")?.toLowerCase() ?? "";
  return accept.includes("text/html") && !accept.includes("application/json");
}

function redirectToErrorPage(
  c: Context,
  appUrl: string,
  statusCode: number,
  requestId?: string,
): Response {
  const target = new URL("/error", appUrl);
  target.searchParams.set("code", String(statusCode));
  if (requestId) {
    target.searchParams.set("requestId", requestId);
  }
  return c.redirect(target.toString(), 302);
}

export function createNotFoundHandler(appUrl?: string) {
  return (c: Context): Response => {
    const requestId = c.get("requestId") as string | undefined;
    if (appUrl && isBrowserNavigation(c)) {
      return redirectToErrorPage(c, appUrl, 404, requestId);
    }
    const body: ApiErrorResponse = {
      error: {
        code: "NOT_FOUND",
        message: `Route ${c.req.method} ${c.req.path} was not found`,
        requestId,
      },
    };
    return c.json(body, 404);
  };
}

export function handleNotFound(c: Context): Response {
  return createNotFoundHandler()(c);
}

export function createErrorHandler(logger: Logger, appUrl?: string, db?: OryvenDatabase) {
  return (err: Error, c: Context): Response => {
    const requestId = c.get("requestId") as string | undefined;

    if (err instanceof ZodError) {
      if (appUrl && isBrowserNavigation(c)) {
        return redirectToErrorPage(c, appUrl, 400, requestId);
      }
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
      if (appUrl && isBrowserNavigation(c)) {
        return redirectToErrorPage(c, appUrl, err.status, requestId);
      }
      const retryAfter = err.res?.headers.get("retry-after");
      if (retryAfter) {
        c.header("Retry-After", retryAfter);
      }
      const causeObj =
        err.cause && typeof err.cause === "object"
          ? (err.cause as {
              messageCode?: unknown;
              params?: Record<string, string | number>;
            })
          : null;
      const messageCode =
        typeof causeObj?.messageCode === "string" ? causeObj.messageCode : undefined;
      const params =
        causeObj?.params && typeof causeObj.params === "object" && !Array.isArray(causeObj.params)
          ? causeObj.params
          : undefined;
      const body: ApiErrorResponse = {
        error: {
          code:
            err.status === 401
              ? "UNAUTHORIZED"
              : err.status === 403
                ? "FORBIDDEN"
                : err.status === 404
                  ? "NOT_FOUND"
                  : err.status === 409
                    ? "CONFLICT"
                    : err.status === 429
                      ? "RATE_LIMITED"
                      : err.status === 503
                        ? "SERVICE_UNAVAILABLE"
                        : "VALIDATION_ERROR",
          message: err.message,
          ...(messageCode ? { messageCode } : {}),
          ...(params ? { params } : {}),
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

    if (db) {
      void recordAuditLog(db, {
        logType: "system",
        category: "system",
        action: "system.unhandled_error",
        severity: "error",
        message: `Unhandled error on ${c.req.method} ${c.req.path}: ${err.message}`,
        metadata: {
          method: c.req.method,
          path: c.req.path,
          errorName: err.name,
        },
        requestId,
      });
    }

    if (appUrl && isBrowserNavigation(c)) {
      return redirectToErrorPage(c, appUrl, 500, requestId);
    }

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
