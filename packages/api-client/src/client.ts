import {
  type ActivityEntry,
  type ActivityListQuery,
  type AddCollectionItemInput,
  type AddLibraryEntryInput,
  type AdminRegistrationSettings,
  type AdminUpdateUserInput,
  type AdminUserListResponse,
  type ApiErrorResponse,
  type AuthMeResponse,
  type AuthProvidersResponse,
  activityEntrySchema,
  adminRegistrationSettingsSchema,
  adminUserListResponseSchema,
  apiErrorSchema,
  authMeResponseSchema,
  authProvidersResponseSchema,
  type BootstrapLocalRequest,
  type BootstrapStartResponse,
  type BootstrapStatusResponse,
  bootstrapStartResponseSchema,
  bootstrapStatusResponseSchema,
  type CalendarResponse,
  type CatalogItem,
  type CatalogListQuery,
  type CollectionDetailResponse,
  type CollectionItem,
  type CollectionListResponse,
  type CollectionSummary,
  type CommunityFeedResponse,
  type CommunityMemberSummary,
  type CommunityProfileResponse,
  type CommunitySafetyResponse,
  type CreateCatalogItemInput,
  type CreateCollectionInput,
  type CreateCommentInput,
  type CreatedRegistrationInviteResponse,
  type CreateGoalInput,
  type CreateModerationReportInput,
  type CreatePollInput,
  type CreateRegistrationInviteInput,
  calendarResponseSchema,
  catalogItemSchema,
  collectionDetailResponseSchema,
  collectionItemSchema,
  collectionListResponseSchema,
  collectionSummarySchema,
  communityFeedResponseSchema,
  communityMemberListResponseSchema,
  communityProfileResponseSchema,
  communitySafetyResponseSchema,
  createdRegistrationInviteResponseSchema,
  type DiscoverSearchQuery,
  type DiscoverSearchResponse,
  type DiscoverTrendingQuery,
  discoverSearchResponseSchema,
  type ErrorCode,
  type GoalListResponse,
  type GoalProgress,
  goalListResponseSchema,
  goalProgressSchema,
  type HealthResponse,
  healthResponseSchema,
  idResponseSchema,
  type LibraryEntry,
  type LibraryListQuery,
  type LocalAuthResponse,
  type LocalLoginRequest,
  type LocalRegisterRequest,
  type LogActivityInput,
  libraryEntrySchema,
  localAuthResponseSchema,
  type MarkSeasonWatchedInput,
  type MediaExtrasResponse,
  type MovieDetailResponse,
  mediaExtrasResponseSchema,
  moderationReportCreatedResponseSchema,
  movieDetailResponseSchema,
  type NextUpResponse,
  nextUpResponseSchema,
  type PaginatedActivityResponse,
  type PaginatedCatalogResponse,
  type PaginatedLibraryResponse,
  type PlaybackProgressEntry,
  type PlaybackProgressListResponse,
  type PlaybackProgressQuery,
  type PollDetail,
  type PortableExportResponse,
  type PrivacySettings,
  paginatedActivityResponseSchema,
  paginatedCatalogResponseSchema,
  paginatedLibraryResponseSchema,
  playbackProgressEntrySchema,
  playbackProgressListResponseSchema,
  pollDetailSchema,
  pollListResponseSchema,
  portableExportResponseSchema,
  privacySettingsSchema,
  type ReadinessResponse,
  type RegistrationInviteListResponse,
  type ReorderCollectionItemsInput,
  type ReviewItem,
  readinessResponseSchema,
  registrationInviteListResponseSchema,
  reviewListResponseSchema,
  type SessionListResponse,
  type SocialComment,
  type StatisticsOverviewResponse,
  type SystemInfoResponse,
  sessionListResponseSchema,
  socialCommentListResponseSchema,
  socialCommentSchema,
  statisticsOverviewResponseSchema,
  systemInfoResponseSchema,
  type TmdbMoviePreview,
  type TmdbSearchQuery,
  type TmdbSearchResponse,
  type TmdbTvShowPreview,
  type ToggleReactionInput,
  type TvSeasonDetailResponse,
  type TvShowDetailResponse,
  tmdbMoviePreviewSchema,
  tmdbSearchResponseSchema,
  tmdbTvShowPreviewSchema,
  toggleReactionResponseSchema,
  tvSeasonDetailResponseSchema,
  tvShowDetailResponseSchema,
  type UpdateActivityInput,
  type UpdateCollectionInput,
  type UpdateGoalInput,
  type UpdateLibraryEntryInput,
  type UpdatePrivacySettingsInput,
  type UpdateProfileInput,
  type UpsertPlaybackProgressInput,
  type UpsertReviewInput,
  type UsernameAvailabilityResponse,
  type UserProfile,
  usernameAvailabilityResponseSchema,
  userProfileSchema,
  type VotePollInput,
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

  private async request<T>(
    path: string,
    schema: { parse: (data: unknown) => T } | null,
    init?: RequestInit,
  ): Promise<T> {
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

  async getBootstrapStatus(): Promise<BootstrapStatusResponse> {
    return this.request("/api/v1/bootstrap/status", bootstrapStatusResponseSchema);
  }

  async startBootstrap(setupToken: string, redirectTo = "/"): Promise<BootstrapStartResponse> {
    return this.request("/api/v1/bootstrap/start", bootstrapStartResponseSchema, {
      method: "POST",
      body: JSON.stringify({ setupToken, redirectTo }),
    });
  }

  async bootstrapLocal(input: BootstrapLocalRequest): Promise<LocalAuthResponse> {
    return this.request("/api/v1/bootstrap/local", localAuthResponseSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async loginLocal(input: LocalLoginRequest): Promise<LocalAuthResponse> {
    return this.request("/api/v1/auth/login/local", localAuthResponseSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async registerLocal(input: LocalRegisterRequest): Promise<LocalAuthResponse> {
    return this.request("/api/v1/auth/register", localAuthResponseSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async getAuthProviders(): Promise<AuthProvidersResponse> {
    return this.request("/api/v1/auth/providers", authProvidersResponseSchema);
  }

  async getMe(): Promise<AuthMeResponse> {
    return this.request("/api/v1/auth/me", authMeResponseSchema);
  }

  async checkUsernameAvailability(username: string): Promise<UsernameAvailabilityResponse> {
    const params = new URLSearchParams({ username });
    return this.request(
      `/api/v1/users/username-availability?${params.toString()}`,
      usernameAvailabilityResponseSchema,
    );
  }

  async updateMyProfile(input: UpdateProfileInput): Promise<UserProfile> {
    return this.request("/api/v1/users/me", userProfileSchema, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async logout(): Promise<void> {
    await this.request<void>("/api/v1/auth/logout", null, { method: "POST" });
  }

  async logoutAll(): Promise<void> {
    await this.request<void>("/api/v1/auth/logout-all", null, { method: "POST" });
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

  async searchDiscover(
    query: Partial<DiscoverSearchQuery> & { q: string },
  ): Promise<DiscoverSearchResponse> {
    const params = new URLSearchParams();
    params.set("q", query.q);
    if (query.type) params.set("type", query.type);
    if (query.page) params.set("page", String(query.page));
    if (query.year) params.set("year", String(query.year));
    return this.request(
      `/api/v1/discover/search?${params.toString()}`,
      discoverSearchResponseSchema,
    );
  }

  async getTrendingDiscover(
    query?: Partial<DiscoverTrendingQuery>,
  ): Promise<DiscoverSearchResponse> {
    const params = new URLSearchParams();
    if (query?.type) params.set("type", query.type);
    if (query?.page) params.set("page", String(query.page));
    const qs = params.toString();
    return this.request(
      `/api/v1/discover/trending${qs ? `?${qs}` : ""}`,
      discoverSearchResponseSchema,
    );
  }

  async getTmdbTvShowPreview(tmdbId: string): Promise<TmdbTvShowPreview> {
    return this.request(`/api/v1/tv/tmdb/${encodeURIComponent(tmdbId)}`, tmdbTvShowPreviewSchema);
  }

  async importTmdbTvShow(tmdbId: string): Promise<TvShowDetailResponse> {
    return this.request(
      `/api/v1/tv/tmdb/${encodeURIComponent(tmdbId)}/import`,
      tvShowDetailResponseSchema,
      { method: "POST" },
    );
  }

  async getTvShowDetails(mediaItemId: string): Promise<TvShowDetailResponse> {
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}`,
      tvShowDetailResponseSchema,
    );
  }

  async getTvSeasonDetails(
    mediaItemId: string,
    seasonNumber: number,
  ): Promise<TvSeasonDetailResponse> {
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}/seasons/${seasonNumber}`,
      tvSeasonDetailResponseSchema,
    );
  }

  async markTvSeasonWatched(
    mediaItemId: string,
    seasonNumber: number,
    input?: Partial<MarkSeasonWatchedInput>,
  ): Promise<TvSeasonDetailResponse> {
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}/seasons/${seasonNumber}/watch`,
      tvSeasonDetailResponseSchema,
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
    return this.request(
      `/api/v1/tv/${encodeURIComponent(mediaItemId)}/watch`,
      tvShowDetailResponseSchema,
      {
        method: "POST",
        body: JSON.stringify(input ?? {}),
      },
    );
  }

  async searchMovies(query: Partial<TmdbSearchQuery> & { q: string }): Promise<TmdbSearchResponse> {
    const params = new URLSearchParams();
    params.set("q", query.q);
    if (query.page) params.set("page", String(query.page));
    if (query.year) params.set("year", String(query.year));
    return this.request(`/api/v1/movies/search?${params.toString()}`, tmdbSearchResponseSchema);
  }

  async getTmdbMoviePreview(tmdbId: string): Promise<TmdbMoviePreview> {
    return this.request(
      `/api/v1/movies/tmdb/${encodeURIComponent(tmdbId)}`,
      tmdbMoviePreviewSchema,
    );
  }

  async importTmdbMovie(tmdbId: string): Promise<MovieDetailResponse> {
    return this.request(
      `/api/v1/movies/tmdb/${encodeURIComponent(tmdbId)}/import`,
      movieDetailResponseSchema,
      { method: "POST" },
    );
  }

  async getMovieDetails(mediaItemId: string): Promise<MovieDetailResponse> {
    return this.request(
      `/api/v1/movies/${encodeURIComponent(mediaItemId)}`,
      movieDetailResponseSchema,
    );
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

  async listActivities(query?: Partial<ActivityListQuery>): Promise<PaginatedActivityResponse> {
    const params = new URLSearchParams();
    if (query?.page) params.set("page", String(query.page));
    if (query?.pageSize) params.set("pageSize", String(query.pageSize));
    if (query?.mediaItemId) params.set("mediaItemId", query.mediaItemId);
    const qs = params.toString();
    return this.request(`/api/v1/watches${qs ? `?${qs}` : ""}`, paginatedActivityResponseSchema);
  }

  async logActivity(input: LogActivityInput): Promise<ActivityEntry> {
    return this.request("/api/v1/watches", activityEntrySchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateActivity(activityId: string, input: UpdateActivityInput): Promise<ActivityEntry> {
    return this.request(`/api/v1/watches/${encodeURIComponent(activityId)}`, activityEntrySchema, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteActivity(activityId: string): Promise<void> {
    await this.request<void>(`/api/v1/watches/${encodeURIComponent(activityId)}`, null, {
      method: "DELETE",
    });
  }

  async getNextUp(): Promise<NextUpResponse> {
    return this.request("/api/v1/watches/next-up", nextUpResponseSchema);
  }

  async listPlaybackProgress(
    query?: Partial<PlaybackProgressQuery>,
  ): Promise<PlaybackProgressListResponse> {
    const params = new URLSearchParams();
    if (query?.mediaItemId) params.set("mediaItemId", query.mediaItemId);
    if (query?.tvEpisodeId) params.set("tvEpisodeId", query.tvEpisodeId);
    const qs = params.toString();
    return this.request(
      `/api/v1/watches/progress${qs ? `?${qs}` : ""}`,
      playbackProgressListResponseSchema,
    );
  }

  async upsertPlaybackProgress(input: UpsertPlaybackProgressInput): Promise<PlaybackProgressEntry> {
    return this.request("/api/v1/watches/progress", playbackProgressEntrySchema, {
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
    await this.request<void>(`/api/v1/watches/progress?${qs.toString()}`, null, {
      method: "DELETE",
    });
  }

  async listCollections(query?: { mediaItemId?: string }): Promise<CollectionListResponse> {
    const params = new URLSearchParams();
    if (query?.mediaItemId) params.set("mediaItemId", query.mediaItemId);
    const qs = params.toString();
    return this.request(`/api/v1/collections${qs ? `?${qs}` : ""}`, collectionListResponseSchema);
  }

  async createCollection(input: CreateCollectionInput): Promise<CollectionSummary> {
    return this.request("/api/v1/collections", collectionSummarySchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async getCollection(collectionId: string): Promise<CollectionDetailResponse> {
    return this.request(
      `/api/v1/collections/${encodeURIComponent(collectionId)}`,
      collectionDetailResponseSchema,
    );
  }

  async updateCollection(
    collectionId: string,
    input: UpdateCollectionInput,
  ): Promise<CollectionSummary> {
    return this.request(
      `/api/v1/collections/${encodeURIComponent(collectionId)}`,
      collectionSummarySchema,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
  }

  async deleteCollection(collectionId: string): Promise<void> {
    await this.request<void>(`/api/v1/collections/${encodeURIComponent(collectionId)}`, null, {
      method: "DELETE",
    });
  }

  async addCollectionItem(
    collectionId: string,
    input: AddCollectionItemInput,
  ): Promise<CollectionItem> {
    return this.request(
      `/api/v1/collections/${encodeURIComponent(collectionId)}/items`,
      collectionItemSchema,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  }

  async reorderCollectionItems(
    collectionId: string,
    input: ReorderCollectionItemsInput,
  ): Promise<CollectionDetailResponse> {
    return this.request(
      `/api/v1/collections/${encodeURIComponent(collectionId)}/items/reorder`,
      collectionDetailResponseSchema,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
  }

  async removeCollectionItem(collectionId: string, itemId: string): Promise<void> {
    await this.request<void>(
      `/api/v1/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(itemId)}`,
      null,
      { method: "DELETE" },
    );
  }

  async getCalendar(query?: { from?: string; to?: string }): Promise<CalendarResponse> {
    const params = new URLSearchParams();
    if (query?.from) params.set("from", query.from);
    if (query?.to) params.set("to", query.to);
    const qs = params.toString();
    return this.request(`/api/v1/calendar${qs ? `?${qs}` : ""}`, calendarResponseSchema);
  }

  async getMediaExtras(
    mediaType: "movie" | "tv_show",
    tmdbId: string,
  ): Promise<MediaExtrasResponse> {
    return this.request(
      `/api/v1/discover/extras/${encodeURIComponent(mediaType)}/${encodeURIComponent(tmdbId)}`,
      mediaExtrasResponseSchema,
    );
  }

  async getStatistics(query?: {
    year?: number;
    range?: "all" | "7d" | "30d" | "90d" | "365d" | "custom";
    from?: string;
    to?: string;
    compare?: boolean;
  }): Promise<StatisticsOverviewResponse> {
    const params = new URLSearchParams();
    if (query?.year) params.set("year", String(query.year));
    if (query?.range) params.set("range", query.range);
    if (query?.from) params.set("from", query.from);
    if (query?.to) params.set("to", query.to);
    if (query?.compare) params.set("compare", "true");
    const qs = params.toString();
    return this.request(
      `/api/v1/statistics${qs ? `?${qs}` : ""}`,
      statisticsOverviewResponseSchema,
    );
  }

  async listGoals(): Promise<GoalListResponse> {
    return this.request("/api/v1/statistics/goals", goalListResponseSchema);
  }

  async createGoal(input: CreateGoalInput): Promise<GoalProgress> {
    return this.request("/api/v1/statistics/goals", goalProgressSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateGoal(goalId: string, input: UpdateGoalInput): Promise<GoalProgress> {
    return this.request(
      `/api/v1/statistics/goals/${encodeURIComponent(goalId)}`,
      goalProgressSchema,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
  }

  async deleteGoal(goalId: string): Promise<void> {
    await this.request<void>(`/api/v1/statistics/goals/${encodeURIComponent(goalId)}`, null, {
      method: "DELETE",
    });
  }

  async exportPersonalData(): Promise<PortableExportResponse> {
    return this.request("/api/v1/export", portableExportResponseSchema);
  }

  async getAdminRegistrationSettings(): Promise<AdminRegistrationSettings> {
    return this.request("/api/v1/admin/registration", adminRegistrationSettingsSchema);
  }

  async updateAdminRegistrationSettings(
    input: AdminRegistrationSettings,
  ): Promise<AdminRegistrationSettings> {
    return this.request("/api/v1/admin/registration", adminRegistrationSettingsSchema, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async listRegistrationInvites(): Promise<RegistrationInviteListResponse> {
    return this.request("/api/v1/admin/invites", registrationInviteListResponseSchema);
  }

  async createRegistrationInvite(
    input: CreateRegistrationInviteInput,
  ): Promise<CreatedRegistrationInviteResponse> {
    return this.request("/api/v1/admin/invites", createdRegistrationInviteResponseSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async revokeRegistrationInvite(inviteId: string): Promise<void> {
    await this.request<void>(`/api/v1/admin/invites/${encodeURIComponent(inviteId)}/revoke`, null, {
      method: "POST",
    });
  }

  async deleteRegistrationInvite(inviteId: string): Promise<void> {
    await this.request<void>(`/api/v1/admin/invites/${encodeURIComponent(inviteId)}`, null, {
      method: "DELETE",
    });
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
    return this.request(`/api/v1/admin/users?${params.toString()}`, adminUserListResponseSchema);
  }

  async updateAdminUser(userId: string, input: AdminUpdateUserInput): Promise<UserProfile> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(userId)}`, userProfileSchema, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteAdminUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/admin/users/${encodeURIComponent(userId)}`, null, {
      method: "DELETE",
    });
  }

  async getPrivacySettings(): Promise<PrivacySettings> {
    return this.request("/api/v1/community/privacy", privacySettingsSchema);
  }

  async updatePrivacySettings(input: UpdatePrivacySettingsInput): Promise<PrivacySettings> {
    return this.request("/api/v1/community/privacy", privacySettingsSchema, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async listCommunityMembers(q?: string): Promise<{ items: CommunityMemberSummary[] }> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : "";
    return this.request(`/api/v1/community/members${qs}`, communityMemberListResponseSchema);
  }

  async getCommunityProfile(username: string): Promise<CommunityProfileResponse> {
    return this.request(
      `/api/v1/community/profiles/${encodeURIComponent(username)}`,
      communityProfileResponseSchema,
    );
  }

  async followUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/follow`, null, {
      method: "POST",
    });
  }

  async unfollowUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/follow`, null, {
      method: "DELETE",
    });
  }

  async requestFriend(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/friend`, null, {
      method: "POST",
    });
  }

  async blockUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/block`, null, {
      method: "POST",
    });
  }

  async unblockUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/block`, null, {
      method: "DELETE",
    });
  }

  async muteUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/mute`, null, {
      method: "POST",
    });
  }

  async unmuteUser(userId: string): Promise<void> {
    await this.request<void>(`/api/v1/community/users/${encodeURIComponent(userId)}/mute`, null, {
      method: "DELETE",
    });
  }

  async getCommunitySafety(): Promise<CommunitySafetyResponse> {
    return this.request("/api/v1/community/safety", communitySafetyResponseSchema);
  }

  async getCommunityFeed(query?: {
    mode?: "chronological" | "ranked";
    scope?: "following" | "discover";
  }): Promise<CommunityFeedResponse> {
    const params = new URLSearchParams();
    if (query?.mode) params.set("mode", query.mode);
    if (query?.scope) params.set("scope", query.scope);
    const qs = params.toString();
    return this.request(`/api/v1/community/feed${qs ? `?${qs}` : ""}`, communityFeedResponseSchema);
  }

  async listReviews(mediaItemId?: string): Promise<{ items: ReviewItem[] }> {
    const qs = mediaItemId ? `?mediaItemId=${encodeURIComponent(mediaItemId)}` : "";
    return this.request(`/api/v1/community/reviews${qs}`, reviewListResponseSchema);
  }

  async upsertReview(input: UpsertReviewInput): Promise<{ id: string }> {
    return this.request("/api/v1/community/reviews", idResponseSchema, {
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
      socialCommentListResponseSchema,
    );
  }

  async createComment(input: CreateCommentInput): Promise<SocialComment> {
    return this.request("/api/v1/community/comments", socialCommentSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async toggleReaction(input: ToggleReactionInput): Promise<{ active: boolean }> {
    return this.request("/api/v1/community/reactions/toggle", toggleReactionResponseSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async listPolls(): Promise<{ items: PollDetail[] }> {
    return this.request("/api/v1/community/polls", pollListResponseSchema);
  }

  async createPoll(input: CreatePollInput): Promise<PollDetail> {
    return this.request("/api/v1/community/polls", pollDetailSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async votePoll(pollId: string, input: VotePollInput): Promise<PollDetail> {
    return this.request(
      `/api/v1/community/polls/${encodeURIComponent(pollId)}/vote`,
      pollDetailSchema,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  }

  async createModerationReport(
    input: CreateModerationReportInput,
  ): Promise<{ id: string; status: string }> {
    return this.request("/api/v1/moderation/reports", moderationReportCreatedResponseSchema, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }
}
