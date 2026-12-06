import {
  type ApiErrorResponse,
  type ErrorCode,
  type HealthResponse,
  type ReadinessResponse,
  type SystemInfoResponse,
  apiErrorSchema,
  healthResponseSchema,
  readinessResponseSchema,
  systemInfoResponseSchema,
} from "@oryven/shared";

export class OryvenApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(options: {
    status: number;
    code: ErrorCode;
    message: string;
    requestId?: string;
    details?: unknown;
  }) {
    super(options.message);
    this.name = "OryvenApiError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.details = options.details;
  }
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface OryvenApiClientOptions {
  baseUrl?: string;
  fetch?: FetchLike;
  headers?: Record<string, string>;
}

/**
 * Typed HTTP client for Oryven `/api/v1` and operational health endpoints.
 */
export class OryvenApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly defaultHeaders: Record<string, string>;

  constructor(options: OryvenApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.defaultHeaders = {
      Accept: "application/json",
      ...options.headers,
    };
  }

  private async request<T>(
    path: string,
    schema: { parse: (data: unknown) => T },
    init?: RequestInit,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await this.fetchImpl(url, {
      ...init,
      headers: {
        ...this.defaultHeaders,
        ...(init?.headers ?? {}),
      },
    });

    const rawText = await response.text();
    let parsedBody: unknown = undefined;
    if (rawText.length > 0) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = undefined;
      }
    }

    if (!response.ok) {
      const errorParsed = apiErrorSchema.safeParse(parsedBody);
      if (errorParsed.success) {
        const errPayload: ApiErrorResponse["error"] = errorParsed.data.error;
        throw new OryvenApiError({
          status: response.status,
          code: errPayload.code,
          message: errPayload.message,
          requestId: errPayload.requestId,
          details: errPayload.details,
        });
      }

      throw new OryvenApiError({
        status: response.status,
        code: response.status === 503 ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR",
        message: `Request to ${path} failed with status ${response.status}`,
      });
    }

    return schema.parse(parsedBody);
  }

  async getHealth(): Promise<HealthResponse> {
    return this.request("/api/v1/health", healthResponseSchema);
  }

  async getReadiness(): Promise<ReadinessResponse> {
    return this.request("/ready", readinessResponseSchema);
  }

  async getSystemInfo(): Promise<SystemInfoResponse> {
    return this.request("/api/v1/system", systemInfoResponseSchema);
  }
}
