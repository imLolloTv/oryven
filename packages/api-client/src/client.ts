import type {
  ActivityEntry,
  ActivityListQuery,
  AddCollectionItemInput,
  AddLibraryEntryInput,
  AdminRegistrationSettings,
  AdminUpdateUserInput,
  AdminUserListResponse,
  ApiErrorResponse,
  AuthMeResponse,
  AuthProvidersResponse,
  BootstrapLocalRequest,
  BootstrapStartResponse,
  BootstrapStatusResponse,
  CalendarResponse,
  CatalogItem,
  CatalogListQuery,
  ChangePasswordInput,
  CollectionDetailResponse,
  CollectionItem,
  CollectionListResponse,
  CollectionSummary,
  CommunityFeedResponse,
  CommunityMemberSummary,
  CommunityProfileResponse,
  CommunitySafetyResponse,
  CreateCatalogItemInput,
  CreateCollectionInput,
  CreateCommentInput,
  CreatedRegistrationInviteResponse,
  CreateGoalInput,
  CreateModerationReportInput,
  CreatePollInput,
  CreateRegistrationInviteInput,
  DiscoverSearchQuery,
  DiscoverSearchResponse,
  DiscoverTrendingQuery,
  ErrorCode,
  GoalListResponse,
  GoalProgress,
  HealthResponse,
  LibraryEntry,
  LibraryListQuery,
  LocalAuthResponse,
  LocalLoginRequest,
  LocalRegisterRequest,
  LogActivityInput,
  MarkSeasonWatchedInput,
  MediaExtrasResponse,
  MovieDetailResponse,
  NextUpResponse,
  PaginatedActivityResponse,
  PaginatedCatalogResponse,
  PaginatedLibraryResponse,
  PlaybackProgressEntry,
  PlaybackProgressListResponse,
  PlaybackProgressQuery,
  PollDetail,
  PortableExportResponse,
  PrivacySettings,
  ReadinessResponse,
  RegistrationInviteListResponse,
  ReorderCollectionItemsInput,
  ReviewItem,
  SessionListResponse,
  SocialComment,
  StatisticsOverviewResponse,
  SystemInfoResponse,
  TmdbMoviePreview,
  TmdbSearchQuery,
  TmdbSearchResponse,
  TmdbTvShowPreview,
  ToggleReactionInput,
  TvEpisodeIgnoreResponse,
  TvSeasonDetailResponse,
  TvShowDetailResponse,
  UpdateActivityInput,
  UpdateCollectionInput,
  UpdateGoalInput,
  UpdateLibraryEntryInput,
  UpdatePrivacySettingsInput,
  UpdateProfileInput,
  UpsertPlaybackProgressInput,
  UpsertReviewInput,
  UsernameAvailabilityResponse,
  UserProfile,
  VotePollInput,
} from "@oryven/shared";

function parseApiErrorPayload(body: unknown): ApiErrorResponse["error"] | null {
  if (!body || typeof body !== "object" || !("error" in body)) return null;
  const err = (body as { error?: unknown }).error;
  if (!err || typeof err !== "object") return null;
  const rec = err as Record<string, unknown>;
  if (typeof rec.code !== "string" || typeof rec.message !== "string") return null;
  let parsedParams: Record<string, string | number> | undefined;
  if (rec.params && typeof rec.params === "object" && !Array.isArray(rec.params)) {
    const entries = Object.entries(rec.params as Record<string, unknown>).filter(
      ([, v]) => typeof v === "string" || typeof v === "number",
    ) as Array<[string, string | number]>;
    if (entries.length > 0) {
      parsedParams = Object.fromEntries(entries);
    }
  }
  return {
    code: rec.code as ErrorCode,
    message: rec.message,
    messageCode: typeof rec.messageCode === "string" ? rec.messageCode : undefined,
    params: parsedParams,
    requestId: typeof rec.requestId === "string" ? rec.requestId : undefined,
    details: rec.details,
  };
}

export class OryvenApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly messageCode?: string;
  readonly params?: Record<string, string | number>;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(options: {
    status: number;
    code: ErrorCode;
    message: string;
    messageCode?: string;
    params?: Record<string, string | number>;
    requestId?: string;
    details?: unknown;
  }) {
    super(options.message);
    this.name = "OryvenApiError";
    this.status = options.status;
    this.code = options.code;
    this.messageCode = options.messageCode;
    this.params = options.params;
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

  private resolveActiveLocaleHeader(): Record<string, string> {
    const g = globalThis as {
      localStorage?: { getItem: (key: string) => string | null };
      document?: { documentElement?: { lang?: string } };
    };
    try {
      const stored = g.localStorage?.getItem("oryven.locale")?.trim();
      if (stored) return { "X-Oryven-Locale": stored };
    } catch {
      // ignore storage errors
    }
    const docLang = g.document?.documentElement?.lang?.trim();
    if (docLang) {
      return { "X-Oryven-Locale": docLang };
    }
    return {};
  }

  private async request<T>(path: string, init?: RequestInit, expectBody = true): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        credentials: "include",
        ...init,
        headers: {
          ...this.defaultHeaders,
          ...this.resolveActiveLocaleHeader(),
          ...(init?.body ? { "Content-Type": "application/json" } : {}),
          ...(init?.headers ?? {}),
        },
      });
    } catch {
      const hint = path.includes("/activity")
        ? "If you use an ad blocker or privacy extension, check that it is not blocking /api/v1/activity on this host."
        : "Check that the Oryven API is reachable and no browser extension is blocking the request.";
      throw new OryvenApiError({
        status: 0,
        code: "SERVICE_UNAVAILABLE",
        message: `Network request failed (${path}). ${hint}`,
      });
    }

    const rawText = await response.text();
    let parsedBody: unknown;
    if (rawText.length > 0) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = undefined;
      }
    }

    if (!response.ok) {
      const errPayload = parseApiErrorPayload(parsedBody);
      if (errPayload) {
        throw new OryvenApiError({
          status: response.status,
          code: errPayload.code,
          message: errPayload.message,
          messageCode: errPayload.messageCode,
          params: errPayload.params,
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

    if (!expectBody) {
      return undefined as T;
    }

    return parsedBody as T;
  }

  async getHealth(): Promise<HealthResponse> {
    return this.request("/api/v1/health");
  }

  async getReadiness(): Promise<ReadinessResponse> {
    return this.request("/ready");
  }

  async getSystemInfo(): Promise<SystemInfoResponse> {
    return this.request("/api/v1/system");
  }

  async getBootstrapStatus(): Promise<BootstrapStatusResponse> {
    return this.request("/api/v1/bootstrap/status");
  }

  async startBootstrap(setupToken: string, redirectTo = "/"): Promise<BootstrapStartResponse> {
    return this.request("/api/v1/bootstrap/start", {
      method: "POST",
      body: JSON.stringify({ setupToken, redirectTo }),
    });
  }

  async bootstrapLocal(input: BootstrapLocalRequest): Promise<LocalAuthResponse> {
    return this.request("/api/v1/bootstrap/local", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async loginLocal(input: LocalLoginRequest): Promise<LocalAuthResponse> {
    return this.request("/api/v1/auth/login/local", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async registerLocal(input: LocalRegisterRequest): Promise<LocalAuthResponse> {
    return this.request("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async getAuthProviders(): Promise<AuthProvidersResponse> {
    return this.request("/api/v1/auth/providers");
  }

  async getMe(): Promise<AuthMeResponse> {
    return this.request("/api/v1/auth/me");
  }

  async checkUsernameAvailability(username: string): Promise<UsernameAvailabilityResponse> {
    const params = new URLSearchParams({ username });
    return this.request(`/api/v1/users/username-availability?${params.toString()}`);
  }

  async updateMyProfile(input: UpdateProfileInput): Promise<UserProfile> {
    return this.request("/api/v1/users/me", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async changeMyPassword(
    input: ChangePasswordInput,
  ): Promise<{ ok: boolean; hasPassword: boolean }> {
    return this.request("/api/v1/users/me/password", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async requestMagicLink(input: {
    email: string;
    locale?: string;
  }): Promise<{ ok: boolean; message: string }> {
    return this.request("/api/v1/auth/magic-link/request", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async verifyMagicLink(token: string): Promise<LocalAuthResponse> {
    return this.request("/api/v1/auth/magic-link/verify", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  }

  async confirmEmailChange(input: {
    token: string;
    email: string;
  }): Promise<{ ok: boolean; email: string }> {
    return this.request("/api/v1/auth/email-change/confirm", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async logout(): Promise<void> {
    await this.request<void>("/api/v1/auth/logout", { method: "POST" }, false);
  }

  async logoutAll(): Promise<void> {
    await this.request<void>("/api/v1/auth/logout-all", { method: "POST" }, false);
  }

  async listSessions(): Promise<SessionListResponse> {
    return this.request("/api/v1/auth/sessions");
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async listCatalog(query?: Partial<CatalogListQuery>): Promise<PaginatedCatalogResponse> {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.mediaType) params.set("mediaType", query.mediaType);
    if (query?.q) params.set("q", query.q);
    const qs = params.toString();
    return this.request(`/api/v1/catalog${qs ? `?${qs}` : ""}`);
  }

  async createCatalogItem(input: CreateCatalogItemInput): Promise<CatalogItem> {
    return this.request("/api/v1/catalog", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async searchDiscover(
    query: Partial<DiscoverSearchQuery> & { q: string },
  ): Promise<DiscoverSearchResponse> {
    const params = new URLSearchParams();
    params.set("q", query.q);
    if (query.type) params.set("type", query.type);
    if (query.page) params.set("page", String(query.page));
    if (query.pageSize) params.set("pageSize", String(query.pageSize));
    if (query.cursor) params.set("cursor", query.cursor);
    if (query.year) params.set("year", String(query.year));
    return this.request(`/api/v1/discover/search?${params.toString()}`);
  }

  async getTrendingDiscover(
    query?: Partial<DiscoverTrendingQuery>,
  ): Promise<DiscoverSearchResponse> {
    const params = new URLSearchParams();
    if (query?.type) params.set("type", query.type);
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.cursor) params.set("cursor", query.cursor);
    const qs = params.toString();
    return this.request(`/api/v1/discover/trending${qs ? `?${qs}` : ""}`);
  }

  async getTmdbTvShowPreview(tmdbId: string): Promise<TmdbTvShowPreview> {
    return this.request(`/api/v1/tv/tmdb/${encodeURIComponent(tmdbId)}`);
  }

  async importTmdbTvShow(tmdbId: string): Promise<TvShowDetailResponse> {
    return this.request(`/api/v1/tv/tmdb/${encodeURIComponent(tmdbId)}/import`, { method: "POST" });
  }

  async getTvShowDetails(mediaItemId: string): Promise<TvShowDetailResponse> {
    return this.request(`/api/v1/tv/${encodeURIComponent(mediaItemId)}`);
  }

  async getTvSeasonDetails(
    mediaItemId: string,
    seasonNumber: number,
  ): Promise<TvSeasonDetailResponse> {
    return this.request(`/api/v1/tv/${encodeURIComponent(mediaItemId)}/seasons/${seasonNumber}`);
  }

  async markTvSeasonWatched(
    mediaItemId: string,
    seasonNumber: number,
    input?: Partial<MarkSeasonWatchedInput>,
  ): Promise<TvSeasonDetailResponse> {
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}/seasons/${seasonNumber}/watch`,
      {
        method: "POST",
        body: JSON.stringify(input ?? {}),
      },
    );
  }

  async markTvSeriesWatched(
    mediaItemId: string,
    input?: Partial<MarkSeasonWatchedInput>,
  ): Promise<TvShowDetailResponse> {
    return this.request(`/api/v1/tv/${encodeURIComponent(mediaItemId)}/watch`, {
      method: "POST",
      body: JSON.stringify(input ?? {}),
    });
  }

  async setTvSeasonIgnored(
    mediaItemId: string,
    seasonNumber: number,
    ignored: boolean,
  ): Promise<TvSeasonDetailResponse> {
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}/seasons/${seasonNumber}/ignore`,
      {
        method: "PUT",
        body: JSON.stringify({ ignored }),
      },
    );
  }

  async setTvEpisodeIgnored(
    mediaItemId: string,
    episodeId: string,
    ignored: boolean,
  ): Promise<TvEpisodeIgnoreResponse> {
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}/episodes/${encodeURIComponent(episodeId)}/ignore`,
      {
        method: "PUT",
        body: JSON.stringify({ ignored }),
      },
    );
  }

  async searchMovies(query: Partial<TmdbSearchQuery> & { q: string }): Promise<TmdbSearchResponse> {
    const params = new URLSearchParams();
    params.set("q", query.q);
    if (query.page) params.set("page", String(query.page));
    if (query.year) params.set("year", String(query.year));
    return this.request(`/api/v1/movies/search?${params.toString()}`);
  }

  async getTmdbMoviePreview(tmdbId: string): Promise<TmdbMoviePreview> {
    return this.request(`/api/v1/movies/tmdb/${encodeURIComponent(tmdbId)}`);
  }

  async importTmdbMovie(tmdbId: string): Promise<MovieDetailResponse> {
    return this.request(`/api/v1/movies/tmdb/${encodeURIComponent(tmdbId)}/import`, {
      method: "POST",
    });
  }

  async getMovieDetails(mediaItemId: string): Promise<MovieDetailResponse> {
    return this.request(`/api/v1/movies/${encodeURIComponent(mediaItemId)}`);
  }

  async listLibrary(query?: Partial<LibraryListQuery>): Promise<PaginatedLibraryResponse> {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.mediaType) params.set("mediaType", query.mediaType);
    if (query?.status) params.set("status", query.status);
    if (query?.inWatchlist !== undefined) params.set("inWatchlist", String(query.inWatchlist));
    if (query?.q) params.set("q", query.q);
    if (query?.minRating !== undefined) params.set("minRating", String(query.minRating));
    if (query?.unrated !== undefined) params.set("unrated", String(query.unrated));
    if (query?.releaseYear !== undefined) params.set("releaseYear", String(query.releaseYear));
    if (query?.sort) params.set("sort", query.sort);
    const qs = params.toString();
    return this.request(`/api/v1/library${qs ? `?${qs}` : ""}`);
  }

  async addLibraryEntry(input: AddLibraryEntryInput): Promise<LibraryEntry> {
    return this.request("/api/v1/library", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateLibraryEntry(entryId: string, input: UpdateLibraryEntryInput): Promise<LibraryEntry> {
    return this.request(`/api/v1/library/${encodeURIComponent(entryId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteLibraryEntry(entryId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/library/${encodeURIComponent(entryId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async listActivities(query?: Partial<ActivityListQuery>): Promise<PaginatedActivityResponse> {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.mediaItemId) params.set("mediaItemId", query.mediaItemId);
    const qs = params.toString();
    return this.request(`/api/v1/watches${qs ? `?${qs}` : ""}`);
  }

  async logActivity(input: LogActivityInput): Promise<ActivityEntry> {
    return this.request("/api/v1/watches", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateActivity(activityId: string, input: UpdateActivityInput): Promise<ActivityEntry> {
    return this.request(`/api/v1/watches/${encodeURIComponent(activityId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteActivity(activityId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/watches/${encodeURIComponent(activityId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async getNextUp(): Promise<NextUpResponse> {
    return this.request("/api/v1/watches/next-up");
  }

  async listPlaybackProgress(
    query?: Partial<PlaybackProgressQuery>,
  ): Promise<PlaybackProgressListResponse> {
    const params = new URLSearchParams();
    if (query?.mediaItemId) params.set("mediaItemId", query.mediaItemId);
    if (query?.tvEpisodeId) params.set("tvEpisodeId", query.tvEpisodeId);
    const qs = params.toString();
    return this.request(`/api/v1/watches/progress${qs ? `?${qs}` : ""}`);
  }

  async upsertPlaybackProgress(input: UpsertPlaybackProgressInput): Promise<PlaybackProgressEntry> {
    return this.request("/api/v1/watches/progress", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  }

  async clearPlaybackProgress(params: {
    mediaItemId: string;
    tvEpisodeId?: string | null;
  }): Promise<void> {
    const qs = new URLSearchParams({ mediaItemId: params.mediaItemId });
    if (params.tvEpisodeId) qs.set("tvEpisodeId", params.tvEpisodeId);
    await this.request<void>(
      `/api/v1/watches/progress?${qs.toString()}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async listCollections(query?: { mediaItemId?: string }): Promise<CollectionListResponse> {
    const params = new URLSearchParams();
    if (query?.mediaItemId) params.set("mediaItemId", query.mediaItemId);
    const qs = params.toString();
    return this.request(`/api/v1/collections${qs ? `?${qs}` : ""}`);
  }

  async createCollection(input: CreateCollectionInput): Promise<CollectionSummary> {
    return this.request("/api/v1/collections", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async getCollection(collectionId: string): Promise<CollectionDetailResponse> {
    return this.request(`/api/v1/collections/${encodeURIComponent(collectionId)}`);
  }

  async updateCollection(
    collectionId: string,
    input: UpdateCollectionInput,
  ): Promise<CollectionSummary> {
    return this.request(`/api/v1/collections/${encodeURIComponent(collectionId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteCollection(collectionId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/collections/${encodeURIComponent(collectionId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async addCollectionItem(
    collectionId: string,
    input: AddCollectionItemInput,
  ): Promise<CollectionItem> {
    return this.request(`/api/v1/collections/${encodeURIComponent(collectionId)}/items`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async reorderCollectionItems(
    collectionId: string,
    input: ReorderCollectionItemsInput,
  ): Promise<CollectionDetailResponse> {
    return this.request(`/api/v1/collections/${encodeURIComponent(collectionId)}/items/reorder`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async removeCollectionItem(collectionId: string, itemId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" },
      false,
    );
  }

  async getCalendar(query?: { from?: string; to?: string }): Promise<CalendarResponse> {
    const params = new URLSearchParams();
    if (query?.from) params.set("from", query.from);
    if (query?.to) params.set("to", query.to);
    const qs = params.toString();
    return this.request(`/api/v1/calendar${qs ? `?${qs}` : ""}`);
  }

  async getMediaExtras(
    mediaType: "movie" | "tv_show",
    tmdbId: string,
  ): Promise<MediaExtrasResponse> {
    return this.request(
      `/api/v1/discover/extras/${encodeURIComponent(mediaType)}/${encodeURIComponent(tmdbId)}`,
    );
  }

  async getStatistics(query?: {
    year?: number;
    range?: "all" | "7d" | "30d" | "90d" | "365d" | "custom";
    from?: string;
    to?: string;
    compare?: boolean;
    tz?: string;
  }): Promise<StatisticsOverviewResponse> {
    const params = new URLSearchParams();
    if (query?.year) params.set("year", String(query.year));
    if (query?.range) params.set("range", query.range);
    if (query?.from) params.set("from", query.from);
    if (query?.to) params.set("to", query.to);
    if (query?.compare) params.set("compare", "true");
    const tz =
      query?.tz ??
      (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
    if (tz) params.set("tz", tz);
    const qs = params.toString();
    return this.request(`/api/v1/statistics${qs ? `?${qs}` : ""}`);
  }

  async listGoals(): Promise<GoalListResponse> {
    return this.request("/api/v1/statistics/goals");
  }

  async createGoal(input: CreateGoalInput): Promise<GoalProgress> {
    return this.request("/api/v1/statistics/goals", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateGoal(goalId: string, input: UpdateGoalInput): Promise<GoalProgress> {
    return this.request(`/api/v1/statistics/goals/${encodeURIComponent(goalId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteGoal(goalId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/statistics/goals/${encodeURIComponent(goalId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async exportPersonalData(): Promise<PortableExportResponse> {
    return this.request("/api/v1/export");
  }

  async getAdminRegistrationSettings(): Promise<AdminRegistrationSettings> {
    return this.request("/api/v1/admin/registration");
  }

  async updateAdminRegistrationSettings(
    input: AdminRegistrationSettings,
  ): Promise<AdminRegistrationSettings> {
    return this.request("/api/v1/admin/registration", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async listRegistrationInvites(): Promise<RegistrationInviteListResponse> {
    return this.request("/api/v1/admin/invites");
  }

  async createRegistrationInvite(
    input: CreateRegistrationInviteInput,
  ): Promise<CreatedRegistrationInviteResponse> {
    return this.request("/api/v1/admin/invites", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async revokeRegistrationInvite(inviteId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/admin/invites/${encodeURIComponent(inviteId)}/revoke`,
      {
        method: "POST",
      },
      false,
    );
  }

  async deleteRegistrationInvite(inviteId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/admin/invites/${encodeURIComponent(inviteId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async listAdminUsers(
    page = 1,
    pageSize = 50,
    filters?: { q?: string; role?: string; status?: string; sort?: string },
  ): Promise<AdminUserListResponse> {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (filters?.q) params.set("q", filters.q);
    if (filters?.role) params.set("role", filters.role);
    if (filters?.status && filters.status !== "all") params.set("status", filters.status);
    if (filters?.sort) params.set("sort", filters.sort);
    return this.request(`/api/v1/admin/users?${params.toString()}`);
  }

  async updateAdminUser(userId: string, input: AdminUpdateUserInput): Promise<UserProfile> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteAdminUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async getPrivacySettings(): Promise<PrivacySettings> {
    return this.request("/api/v1/community/privacy");
  }

  async updatePrivacySettings(input: UpdatePrivacySettingsInput): Promise<PrivacySettings> {
    return this.request("/api/v1/community/privacy", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async listCommunityMembers(q?: string): Promise<{ items: CommunityMemberSummary[] }> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : "";
    return this.request(`/api/v1/community/members${qs}`);
  }

  async getCommunityProfile(username: string): Promise<CommunityProfileResponse> {
    const raw = await this.request<CommunityProfileResponse>(
      `/api/v1/community/profiles/${encodeURIComponent(username)}`,
    );
    return {
      ...raw,
      stats: {
        ...raw.stats,
        libraryCount: raw.stats?.libraryCount ?? 0,
        watchesCount: raw.stats?.watchesCount ?? 0,
      },
      featuredLibrary: raw.featuredLibrary ?? [],
      recentActivity: raw.recentActivity ?? [],
      reviews: raw.reviews ?? [],
      collections: raw.collections ?? [],
    };
  }

  async followUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/follow`,
      {
        method: "POST",
      },
      false,
    );
  }

  async unfollowUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/follow`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async requestFriend(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/friend`,
      {
        method: "POST",
      },
      false,
    );
  }

  async blockUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/block`,
      {
        method: "POST",
      },
      false,
    );
  }

  async unblockUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/block`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async muteUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/mute`,
      {
        method: "POST",
      },
      false,
    );
  }

  async unmuteUser(userId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/community/users/${encodeURIComponent(userId)}/mute`,
      {
        method: "DELETE",
      },
      false,
    );
  }

  async getCommunitySafety(): Promise<CommunitySafetyResponse> {
    return this.request("/api/v1/community/safety");
  }

  async getCommunityFeed(query?: {
    mode?: "chronological" | "ranked";
    scope?: "following" | "discover";
  }): Promise<CommunityFeedResponse> {
    const params = new URLSearchParams();
    if (query?.mode) params.set("mode", query.mode);
    if (query?.scope) params.set("scope", query.scope);
    const qs = params.toString();
    return this.request(`/api/v1/community/feed${qs ? `?${qs}` : ""}`);
  }

  async listReviews(mediaItemId?: string): Promise<{ items: ReviewItem[] }> {
    const qs = mediaItemId ? `?mediaItemId=${encodeURIComponent(mediaItemId)}` : "";
    return this.request(`/api/v1/community/reviews${qs}`);
  }

  async upsertReview(input: UpsertReviewInput): Promise<{ id: string }> {
    return this.request("/api/v1/community/reviews", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async listComments(
    targetType: "review" | "collection" | "poll",
    targetId: string,
  ): Promise<{ items: SocialComment[] }> {
    return this.request(
      `/api/v1/community/comments?targetType=${targetType}&targetId=${encodeURIComponent(targetId)}`,
    );
  }

  async createComment(input: CreateCommentInput): Promise<SocialComment> {
    return this.request("/api/v1/community/comments", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async toggleReaction(input: ToggleReactionInput): Promise<{ active: boolean }> {
    return this.request("/api/v1/community/reactions/toggle", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async listPolls(): Promise<{ items: PollDetail[] }> {
    return this.request("/api/v1/community/polls");
  }

  async createPoll(input: CreatePollInput): Promise<PollDetail> {
    return this.request("/api/v1/community/polls", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async votePoll(pollId: string, input: VotePollInput): Promise<PollDetail> {
    return this.request(`/api/v1/community/polls/${encodeURIComponent(pollId)}/vote`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async createModerationReport(
    input: CreateModerationReportInput,
  ): Promise<{ id: string; status: string }> {
    return this.request("/api/v1/moderation/reports", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }
}
