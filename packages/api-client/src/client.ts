import {
  type AddLibraryEntryInput,
  type ApiErrorResponse,
  type AuthMeResponse,
  type AuthProvidersResponse,
  type CatalogItem,
  type CatalogListQuery,
  type CreateCatalogItemInput,
  type ErrorCode,
  type HealthResponse,
  type LibraryEntry,
  type LibraryListQuery,
  type PaginatedCatalogResponse,
  type PaginatedLibraryResponse,
  type ReadinessResponse,
  type SessionListResponse,
  type SystemInfoResponse,
  type UpdateLibraryEntryInput,
  apiErrorSchema,
  authMeResponseSchema,
  authProvidersResponseSchema,
  catalogItemSchema,
  healthResponseSchema,
  libraryEntrySchema,
  paginatedCatalogResponseSchema,
  paginatedLibraryResponseSchema,
  readinessResponseSchema,
  sessionListResponseSchema,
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
    schema: { parse: (data: unknown) => T } | null,
    init?: RequestInit,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await this.fetchImpl(url, {
      credentials: "include",
      ...init,
      headers: {
        ...this.defaultHeaders,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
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

    if (!schema) {
      return undefined as T;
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

  async getAuthProviders(): Promise<AuthProvidersResponse> {
    return this.request("/api/v1/auth/providers", authProvidersResponseSchema);
  }

  async getMe(): Promise<AuthMeResponse> {
    return this.request("/api/v1/auth/me", authMeResponseSchema);
  }

  async logout(): Promise<void> {
    await this.request<void>("/api/v1/auth/logout", null, { method: "POST" });
  }

  async listSessions(): Promise<SessionListResponse> {
    return this.request("/api/v1/auth/sessions", sessionListResponseSchema);
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.request<void>(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, null, {
      method: "DELETE",
    });
  }

  async listCatalog(query?: Partial<CatalogListQuery>): Promise<PaginatedCatalogResponse> {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.mediaType) params.set("mediaType", query.mediaType);
    if (query?.q) params.set("q", query.q);
    const qs = params.toString();
    return this.request(`/api/v1/catalog${qs ? `?${qs}` : ""}`, paginatedCatalogResponseSchema);
  }

  async createCatalogItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    return this.request("/api/v1/catalog", catalogItemSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async listLibrary(query?: Partial<LibraryListQuery>): Promise<PaginatedLibraryResponse> {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.status) params.set("status", query.status);
    if (query?.inWatchlist !== undefined) params.set("inWatchlist", String(query.inWatchlist));
    const qs = params.toString();
    return this.request(`/api/v1/library${qs ? `?${qs}` : ""}`, paginatedLibraryResponseSchema);
  }

  async addLibraryEntry(input: AddLibraryEntryInput): Promise<LibraryEntry> {
    return this.request("/api/v1/library", libraryEntrySchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateLibraryEntry(entryId: string, input: UpdateLibraryEntryInput): Promise<LibraryEntry> {
    return this.request(`/api/v1/library/${encodeURIComponent(entryId)}`, libraryEntrySchema, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteLibraryEntry(entryId: string): Promise<void> {
    await this.request<void>(`/api/v1/library/${encodeURIComponent(entryId)}`, null, {
      method: "DELETE",
    });
  }
}
