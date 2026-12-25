# Graph Report - oryven  (2026-12-25)

## Corpus Check
- 382 files · ~374,279 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 5, .webmanifest 1, .css 1)

## Summary
- 3019 nodes · 8444 edges · 144 communities (135 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 104 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `70c4cb13`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- useI18n
- OryvenApiClient
- ui/src/index.ts
- tv/service.ts
- shared/src/index.ts
- community-and-moderation.test.ts
- src/community.ts
- community/routes.ts
- app.ts
- auth.ts
- oidc.ts
- TvShowDetailPage.tsx
- auth/service.ts
- web/package.json
- useAuth
- schema/catalog.ts
- runtime.ts
- App.tsx
- OidcProviderClient
- TmdbAdapterClient
- OverviewPage.tsx
- registerPluginsRoutes
- api-client/src/client.ts
- DatePicker
- tv.ts
- collections/routes.ts
- email/service.ts
- generate-language-pack.ts
- quality
- ui/package.json
- OryvenDatabase
- scripts
- manifest.ts
- activity/routes.ts
- biome.json
- environment
- environment
- audit/service.ts
- validatePluginManifest
- tmdb.ts
- src/media.ts
- notifications/routes.ts
- main.tsx
- plugins/routes.ts
- worker/package.json
- env.ts
- database/package.json
- statistics.ts
- api/src/index.ts
- realtime/middleware.ts
- queue.ts
- src/api.ts
- TmdbProviderAdapter
- oryven-postgres
- compilerOptions
- with
- AniListProviderAdapter
- updates/service.ts
- Privacy Policy (Self-Hosted Software)
- shared/package.json
- sdk-alignment.test.ts
- UserProfile
- handlers.ts
- worker/src/index.ts
- oryven_migrate
- oryven_worker
- oryven_web
- environment
- oryven_worker
- oryven_api
- API Overview
- bug_report.yml
- api-client/package.json
- config/package.json
- plugin-sdk/package.json
- shared/src/notifications.ts
- statistics/routes.ts
- Milestone Rollout
- feature_request.yml
- create-oryven-plugin/package.json
- analytics.ts
- README.md
- updates
- release.yml
- tag
- src/library.ts
- FakeM3TmdbAdapter
- oryven_migrate
- Authentication, OIDC Configuration & Protected Bootstrap Architecture
- Plugin Architecture
- OryvenWorker
- oryven_api
- oryven_postgres
- oryven_web
- oryven_postgres
- docker
- declarative-ui.ts
- compilerOptions
- healthcheck
- options
- environment
- healthcheck
- options
- Terms of Service (Self-Hosted Software)
- services
- Oryven Upgrade Guide (`v0.1.x` → `v1.0.0-rc.1`)
- steps
- LocalAuthResponse
- ui/tsconfig.json
- Oryven Repository & Agent Guidelines
- CalendarPage.tsx
- worker/src/notifications.ts
- Environment Variables Reference
- Getting Started (Development)
- Third-Party Notices
- types.ts
- api/tsconfig.json
- ActivityHeatmapCard.tsx
- PluginClientScripts.tsx
- worker/tsconfig.json
- context
- PollDetail
- api-client/tsconfig.json
- config/tsconfig.json
- create-oryven-plugin/tsconfig.json
- database/tsconfig.json
- plugin-sdk/tsconfig.json
- shared/tsconfig.json
- Oryven
- PrivacySettings
- sendInstanceEmail
- Docker Deployment Guide
- github-release
- PluginDataApi
- PluginLogger
- PluginStorageApi
- tsconfig.json
- Modular Monolith Design
- pull_request_template.md
- Monitoring & Observability (Milestone 0)
- SocialComment
- MediaExtrasResponse
- 99-generate-version.sh
- backup-db.sh

## God Nodes (most connected - your core abstractions)
1. `useI18n()` - 121 edges
2. `OryvenApiClient` - 101 edges
3. `Button()` - 96 edges
4. `cn()` - 80 edges
5. `Badge()` - 74 edges
6. `OryvenDatabase` - 69 edges
7. `Card()` - 69 edges
8. `CardContent()` - 69 edges
9. `useToast()` - 68 edges
10. `CardHeader()` - 65 edges

## Surprising Connections (you probably didn't know these)
- `Added` --references--> `TmdbProviderAdapter`  [INFERRED]
  CHANGELOG.md → apps/api/src/modules/movies/tmdb.ts
- `Plugin Platform & Fixes` --references--> `PublicProfilePage()`  [INFERRED]
  CHANGELOG.md → apps/web/src/pages/PublicProfilePage.tsx
- `3. Secret Protection Rules` --references--> `createLogger()`  [INFERRED]
  docs/architecture/oidc-and-bootstrap.md → packages/config/src/logger.ts
- `Personal Library (`/api/v1/library/*`)` --references--> `withUserContext()`  [INFERRED]
  docs/api/overview.md → packages/database/src/rls.ts
- `Branching & Verification` --references--> `withSystemBypassRls()`  [INFERRED]
  AGENTS.md → packages/database/src/rls.ts

## Import Cycles
- None detected.

## Communities (144 total, 9 thin omitted)

### Community 0 - "useI18n"
Cohesion: 0.10
Nodes (91): AdminEmailAndNotificationsCard(), AdminEmailSettings, AdminLogsSection(), AuditLogItem, AuditLogListResponse, AdminModerationSection(), ModerationActionItem, ModerationAppealItem (+83 more)

### Community 1 - "OryvenApiClient"
Cohesion: 0.04
Nodes (23): OryvenApiClient, LogActivityInput, NextUpResponse, UpdateActivityInput, HealthResponse, ReadinessResponse, SystemInfoResponse, AdminRegistrationSettings (+15 more)

### Community 2 - "ui/src/index.ts"
Cohesion: 0.06
Nodes (49): MediaBackdrop(), MediaBackdropProps, MediaDetailHeroProps, AnimatedNumber(), AnimatedNumberProps, AvatarProps, getInitials(), sizeClasses (+41 more)

### Community 3 - "tv/service.ts"
Cohesion: 0.08
Nodes (47): registerActivityRoutes(), loadCalendarItems(), markUnwatchedRegularEpisodesCompleted(), registerLibraryRoutes(), toLibraryEntryDto(), CatalogCreditInput, CatalogTransaction, loadCatalogRelations() (+39 more)

### Community 4 - "shared/src/index.ts"
Cohesion: 0.07
Nodes (51): OidcProviderButton(), PROVIDER_ACCENTS, ProviderIcon(), PaletteOption, AddToCollectionDialogProps, statusDotColor, MediaExtrasSectionProps, MediaPoster() (+43 more)

### Community 5 - "community-and-moderation.test.ts"
Cohesion: 0.11
Nodes (40): ensureInstanceBootstrapState(), resolveModerationActionSubjectUserId(), TmdbSearchPage, PluginEventHandlerFn, RETRY_DELAYS_MS, cleanDatabase(), resetToUninitialized(), cleanDatabase() (+32 more)

### Community 6 - "src/community.ts"
Cohesion: 0.03
Nodes (62): AddCollaboratorInput, addCollaboratorSchema, CommentTargetType, commentTargetTypeSchema, CommunityFeedItem, communityFeedItemSchema, CommunityFeedResponse, communityFeedResponseSchema (+54 more)

### Community 7 - "community/routes.ts"
Cohesion: 0.06
Nodes (52): resolveCollectionAccess(), batchRelationAndPrivacy(), canViewSection(), DEFAULT_PRIVACY_SETTINGS, getBlockedUserIds(), getMutedUserIds(), getPrivacySettings(), getRelationContext() (+44 more)

### Community 8 - "app.ts"
Cohesion: 0.06
Nodes (43): createApp(), createCsrfMiddleware(), CsrfMiddlewareOptions, MUTATIVE_METHODS, normalizeOrigin(), createErrorHandler(), createNotFoundHandler(), handleNotFound() (+35 more)

### Community 9 - "auth.ts"
Cohesion: 0.06
Nodes (50): mapAuthErrorToUiStatus(), prefersBrowserHtml(), redirectBrowserAuthError(), registerAuthRoutes(), getAuthContext(), getInstanceDefaultLocale(), OidcProviderButtonProps, adminRegistrationSettingsSchema (+42 more)

### Community 10 - "oidc.ts"
Cohesion: 0.06
Nodes (39): dependencies, drizzle-orm@^0.45.4, hono@^5.0.3, @hono/zod-openapi@^1.6.4, openid-client@^6.4.2, @oryven/config@workspace:*, @oryven/database@workspace:*, @oryven/plugin-sdk@workspace:* (+31 more)

### Community 11 - "TvShowDetailPage.tsx"
Cohesion: 0.11
Nodes (42): AddToCollectionDialog(), LogActivityModal(), LogActivityModalProps, WATCH_PROVIDERS, WhenOption, MediaActivityTabProps, MediaCardProps, MediaCastSection() (+34 more)

### Community 12 - "auth/service.ts"
Cohesion: 0.10
Nodes (29): removeSetupTokenFile(), constantTimeEqual(), generateRandomToken(), hashPassword(), sanitizeRedirectPath(), scryptAsync, sha256Hex(), verifyPassword() (+21 more)

### Community 13 - "web/package.json"
Cohesion: 0.05
Nodes (45): BASE_USER, SAMPLE_SESSION, dependencies, lucide-react@^1.94.0, motion@^15.0.3, @oryven/api-client@workspace:*, @oryven/plugin-sdk@workspace:*, @oryven/shared@workspace:* (+37 more)

### Community 14 - "useAuth"
Cohesion: 0.10
Nodes (41): RelationListDialog(), RelationListDialogProps, RelationListType, REPORT_CATEGORIES, ReportDialog(), ReportDialogProps, AppShell(), DESKTOP_SECTIONS (+33 more)

### Community 15 - "schema/catalog.ts"
Cohesion: 0.05
Nodes (40): MediaCreditRow, MediaGenreRow, MediaPersonRow, NewMediaExternalIdRow, NewMediaItemRow, NewMovieDetailsRow, TvEpisodeLocalizationRow, TvEpisodeRow (+32 more)

### Community 16 - "runtime.ts"
Cohesion: 0.06
Nodes (29): allocateUniquePluginUsername(), routeRateBuckets, sanitizePluginUsernameCandidate(), STRIPPED_PLUGIN_AUTH_HEADERS, RFC-1918, CORE_EVENT_TYPES, CoreEventType, coreEventTypeSchema (+21 more)

### Community 17 - "App.tsx"
Cohesion: 0.08
Nodes (36): AdminPage, AdminShell(), App(), AppRoutes(), CalendarPage, CollectionDetailPage, CollectionsPage, CommunityPage (+28 more)

### Community 18 - "OidcProviderClient"
Cohesion: 0.06
Nodes (23): CreateAppOptions, OidcIdentityClaims, OidcProviderClient, bootstrapAdmin(), extractCookieValue(), loginUser(), TestOidcProvider, bootstrapAdmin() (+15 more)

### Community 19 - "TmdbAdapterClient"
Cohesion: 0.08
Nodes (10): findLocalExternalMap(), registerMoviesRoutes(), MoviesService, TmdbAdapterClient, FakeTmdbAdapter, FakeTmdbAdapter, FakeTmdbAdapter, FakeTmdbAdapter (+2 more)

### Community 20 - "OverviewPage.tsx"
Cohesion: 0.16
Nodes (38): ActivityTimelineItem, MediaActivityTab(), MediaCard(), QuickAddModal(), extractActivitySource(), formatDisplayDate(), formatDisplayDateTime(), formatEpisodeCode() (+30 more)

### Community 21 - "registerPluginsRoutes"
Cohesion: 0.10
Nodes (34): buildGitHubHeaders(), checkGitHubPluginUpdate(), collectDeclarativeUiAssets(), compareSemverVersions(), createPluginZipArchive(), exchangeGitHubOAuthCode(), extractPluginBundleFromZip(), extractPluginChangelog() (+26 more)

### Community 22 - "api-client/src/client.ts"
Cohesion: 0.06
Nodes (27): PlaybackProgressControlProps, FetchLike, OryvenApiClientOptions, parseApiErrorPayload(), ActivityListQuery, PaginatedActivityResponse, PlaybackProgressEntry, PlaybackProgressListResponse (+19 more)

### Community 23 - "DatePicker"
Cohesion: 0.07
Nodes (39): [0.1.0-m0] — Milestone 0 (Foundation), [0.1.0-m1] — Milestone 1 (Authentication & Core), [0.1.0-m2] — Milestone 2 (Movies, TMDB Catalog & Watch History), [0.1.0-m3] — Milestone 3 (TV Shows & Private Personal Collections), [1.0.0] — 2026-12-20, [1.0.0-rc.1] — Release Candidate (Milestones 4–7), [1.1.0] — 2026-12-21, Account Settings & Passwordless Auth (+31 more)

### Community 24 - "tv.ts"
Cohesion: 0.08
Nodes (34): playbackProgressSummarySchema, paginationMetaSchema, catalogItemSchema, catalogListQuerySchema, createCatalogItemSchema, ExternalIdInput, externalIdInputSchema, movieDetailsInputSchema (+26 more)

### Community 25 - "collections/routes.ts"
Cohesion: 0.09
Nodes (28): buildCollectionSummaryStats(), CollectionAccessRole, loadCollectionDetailTx(), normalizeCollectionMediaType(), registerCollectionsRoutes(), toCollectionItemDto(), toCollectionSummary(), CollectionItemRow (+20 more)

### Community 26 - "email/service.ts"
Cohesion: 0.11
Nodes (30): ORYVEN_LOGO_CID, ORYVEN_LOGO_PNG_BASE64, buildSmtpMimeMessage(), EmailMessage, EmailSendResult, EmailTemplateLocale, encodeBase64Body(), encodeMimeHeader() (+22 more)

### Community 27 - "generate-language-pack.ts"
Cohesion: 0.08
Nodes (24): LOCALE_DICTIONARIES, DeepStringify, en, TranslationDictionary, detectBrowserLocale(), readInitialLocale(), it, flatten() (+16 more)

### Community 28 - "quality"
Cohesion: 0.06
Nodes (34): name, runs-on, steps, DATABASE_MIGRATE_URL, DATABASE_URL, POSTGRES_APP_PASSWORD, POSTGRES_APP_USER, POSTGRES_DB (+26 more)

### Community 29 - "ui/package.json"
Cohesion: 0.08
Nodes (31): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, motion@^15.0.3, tailwind-merge@^3.0.2, devDependencies, react@^19.1.0, react-dom@^19.1.0 (+23 more)

### Community 30 - "OryvenDatabase"
Cohesion: 0.12
Nodes (28): ActivityRoutesDeps, AnimeRoutesDeps, AuditMiddlewareOptions, AuditRoutesDependencies, registerAuditRoutes(), VALID_LOG_TYPES, VALID_SEVERITIES, AuditLogType (+20 more)

### Community 31 - "scripts"
Cohesion: 0.07
Nodes (30): description, devDependencies, @biomejs/biome@2.6.11, @types/bun@1.4.5, typescript@7.0.2, vitest@5.1.2, license, name (+22 more)

### Community 32 - "manifest.ts"
Cohesion: 0.08
Nodes (28): extractPlaceholders(), flattenDictionary(), formatManifestPath(), formatPluginManifestValidationError(), formatSingleManifestIssue(), KNOWN_MANIFEST_KEYS, LanguagePackValidationReport, PLUGIN_UI_EXTENSION_POINTS (+20 more)

### Community 33 - "activity/routes.ts"
Cohesion: 0.09
Nodes (27): toActivityDto(), toPlaybackProgressDto(), MediaActivityRow, NewMediaActivityRow, NewUserPlaybackProgressRow, NewUserTvIgnoreRow, userPlaybackProgress, UserPlaybackProgressRow (+19 more)

### Community 34 - "biome.json"
Cohesion: 0.07
Nodes (27): source, assist, actions, css, parser, files, includes, formatter (+19 more)

### Community 35 - "environment"
Cohesion: 0.07
Nodes (28): API_HOST, API_PORT, APP_URL, APP_VERSION, AUDIT_LOG_RETENTION_DAYS, AUTH_RATE_LIMIT_MAX, CORS_ORIGIN, LEGAL_CONTACT_EMAIL (+20 more)

### Community 36 - "environment"
Cohesion: 0.07
Nodes (28): API_HOST, API_PORT, APP_URL, APP_VERSION, AUDIT_LOG_RETENTION_DAYS, AUTH_RATE_LIMIT_MAX, CORS_ORIGIN, LEGAL_CONTACT_EMAIL (+20 more)

### Community 37 - "audit/service.ts"
Cohesion: 0.16
Nodes (20): ClassifiedAuditEvent, classifyAuditEvent(), createAuditMiddleware(), inferCategoryFromPath(), MUTATION_METHODS, shouldAuditDeniedRead(), AuditLogCategory, AuditLogSeverity (+12 more)

### Community 38 - "validatePluginManifest"
Cohesion: 0.10
Nodes (20): dispatchDomainEventToPlugins(), enrichDomainEventPayload(), assertSafePluginFetchUrl(), buildPluginScopedIssuer(), checkPluginRouteRateLimit(), createPluginAuthApi(), createPluginStorageApi(), createPluginTmdbApi() (+12 more)

### Community 39 - "tmdb.ts"
Cohesion: 0.09
Nodes (13): RawTmdbMovieResponse, RawTmdbPersonCombinedCreditsResponse, RawTmdbSearchItem, RawTmdbSearchResponse, RawTmdbTvResponse, RawTmdbTvSeasonResponse, TmdbDiscoverPage, TmdbProviderOptions (+5 more)

### Community 40 - "src/media.ts"
Cohesion: 0.09
Nodes (18): CalendarReleaseItem, calendarReleaseItemSchema, calendarResponseSchema, mediaExtrasResponseSchema, MediaImageAsset, mediaImageAssetSchema, MediaRecommendation, mediaRecommendationSchema (+10 more)

### Community 41 - "notifications/routes.ts"
Cohesion: 0.13
Nodes (21): maskChannelConfig(), registerNotificationsRoutes(), toChannelDto(), toReminderDto(), InstanceNotificationChannelRow, instanceNotificationChannels, MediaReminderRow, mediaReminders (+13 more)

### Community 42 - "main.tsx"
Cohesion: 0.13
Nodes (15): detectBrowser(), detectOs(), detectSessionDevice(), isLowPowerDevice(), SessionDeviceInfo, SessionDeviceType, buildCacheBustUrl(), checkPwaContainerVersion() (+7 more)

### Community 43 - "plugins/routes.ts"
Cohesion: 0.17
Nodes (19): GitHubPluginUpdateCheckResult, PluginChangelogEntry, ASSET_MIME_TYPES, resolveGitHubOAuthCredentials(), ORYVEN_PLUGIN_FONTS_CSS, ORYVEN_PLUGIN_THEME_CSS, ORYVEN_PLUGIN_UI_KIT_JS, checkAllGitHubPluginUpdates() (+11 more)

### Community 44 - "worker/package.json"
Cohesion: 0.11
Nodes (21): dependencies, drizzle-orm@^0.45.4, @oryven/config@workspace:*, @oryven/database@workspace:*, @oryven/shared@workspace:*, postgres@^4.3.0, drizzle-orm, @oryven/config (+13 more)

### Community 45 - "env.ts"
Cohesion: 0.11
Nodes (20): ApiEnv, apiEnvSchema, baseEnvSchema, booleanStringSchema, formatEnvError(), LogLevel, logLevelSchema, NodeEnv (+12 more)

### Community 46 - "database/package.json"
Cohesion: 0.10
Nodes (20): dependencies, drizzle-orm@^0.45.4, postgres@^4.3.0, devDependencies, drizzle-kit@^0.31.11, drizzle-orm, postgres, license (+12 more)

### Community 47 - "statistics.ts"
Cohesion: 0.09
Nodes (21): createGoalSchema, goalListResponseSchema, GoalMetric, goalMetricSchema, GoalPeriod, goalPeriodSchema, goalProgressSchema, portableExportResponseSchema (+13 more)

### Community 48 - "api/src/index.ts"
Cohesion: 0.12
Nodes (17): app, database, env, logger, oidcProvider, pluginUpdatePollTimer, pluginUpdateStartupTimer, realtimeAuthService (+9 more)

### Community 49 - "realtime/middleware.ts"
Cohesion: 0.17
Nodes (11): defaultResourcesForEvent(), RealtimeClient, RealtimeEvent, RealtimeEventType, RealtimeHub, realtimeHub, classifyMutation(), createRealtimeMutationMiddleware() (+3 more)

### Community 50 - "queue.ts"
Cohesion: 0.15
Nodes (10): JobHandler, ClaimedJob, JobRepository, InMemoryJobRecord, InMemoryJobRepository, OryvenWorkerOptions, WorkerStatus, jobQueue (+2 more)

### Community 51 - "src/api.ts"
Cohesion: 0.13
Nodes (14): HealthRouteDeps, BACKEND_MODULES, API_PREFIX, API_VERSION, ErrorCode, errorCodeSchema, healthResponseSchema, ModuleStatus (+6 more)

### Community 52 - "TmdbProviderAdapter"
Cohesion: 0.24
Nodes (4): resolveTmdbLanguage(), slugifyGenre(), TmdbProviderAdapter, MediaType

### Community 53 - "oryven-postgres"
Cohesion: 0.11
Nodes (18): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+10 more)

### Community 54 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, esModuleInterop, exactOptionalPropertyTypes, forceConsistentCasingInFileNames, isolatedModules, lib, module (+10 more)

### Community 55 - "with"
Cohesion: 0.11
Nodes (18): with, body, build-args, bun-version, cache-from, cache-to, context, file (+10 more)

### Community 56 - "AniListProviderAdapter"
Cohesion: 0.17
Nodes (7): AniListAnimeSummary, AniListProviderAdapter, formatAniListDate(), mapAniListMedia(), MetadataProviderAdapter, RawAniListMedia, stripHtmlTags()

### Community 57 - "updates/service.ts"
Cohesion: 0.34
Nodes (13): registerUpdatesRoutes(), CachedReleaseEntry, checkForCoreUpdate(), compareSemver(), fetchGitHubReleases(), getUpdateSettings(), isBreakingUpgrade(), isWithinMaintenanceWindow() (+5 more)

### Community 58 - "Privacy Policy (Self-Hosted Software)"
Cohesion: 0.13
Nodes (14): 1. Local Instance Data & Multi-User Isolation, 2.1 Local Username / Email & Password Authentication, 2.2 Optional OIDC (OpenID Connect) Authentication, 2.3 Sessions & Personal API Keys, 2.4 Audit & System Logs, 2.5 Browser Storage, 2. Authentication, Sessions & API Keys, 3. External Metadata Providers, Notifications & Plugins (+6 more)

### Community 59 - "shared/package.json"
Cohesion: 0.14
Nodes (14): dependencies, zod@^4.6.6, zod, license, main, name, private, scripts (+6 more)

### Community 60 - "sdk-alignment.test.ts"
Cohesion: 0.26
Nodes (9): targetDir, written, buildPluginScaffoldFiles(), escapeHtml(), normalizePluginId(), PluginScaffoldOptions, scaffoldPluginDirectory(), PLUGIN_SDK_VERSION (+1 more)

### Community 61 - "UserProfile"
Cohesion: 0.14
Nodes (10): AppShellProps, CommandPaletteProps, MobileNavigationProps, AuthContextValue, AdminUpdateUserInput, AuthProvidersResponse, BootstrapStatusResponse, SessionInfo (+2 more)

### Community 62 - "handlers.ts"
Cohesion: 0.23
Nodes (7): assertHttpUrl(), buildSanitizedPluginEnv(), createDefaultHandlers(), DefaultHandlersOptions, dispatchOutboxWebhook(), executePluginProcessIpc(), OutboxSubscriber

### Community 63 - "worker/src/index.ts"
Cohesion: 0.14
Nodes (8): database, env, handlers, healthServer, logger, repository, worker, PostgresJobRepository

### Community 64 - "oryven_migrate"
Cohesion: 0.14
Nodes (13): networks, oryven_internal, driver, command, container_name, image, networks, restart (+5 more)

### Community 65 - "oryven_worker"
Cohesion: 0.15
Nodes (14): oryven_migrate, oryven_postgres, depends_on, condition, depends_on, condition, container_name, depends_on (+6 more)

### Community 66 - "oryven_web"
Cohesion: 0.14
Nodes (14): resources, cpus, memory, deploy, deploy, container_name, deploy, image (+6 more)

### Community 67 - "environment"
Cohesion: 0.14
Nodes (14): DATABASE_URL, LOG_LEVEL, MIGRATIONS_DIR, NODE_ENV, POSTGRES_APP_PASSWORD, POSTGRES_APP_USER, WORKER_CONCURRENCY, WORKER_HEALTH_HOST (+6 more)

### Community 68 - "oryven_worker"
Cohesion: 0.15
Nodes (14): oryven_migrate, oryven_postgres, depends_on, condition, depends_on, condition, container_name, depends_on (+6 more)

### Community 69 - "oryven_api"
Cohesion: 0.14
Nodes (14): resources, cpus, memory, container_name, deploy, image, networks, stop_grace_period (+6 more)

### Community 70 - "API Overview"
Cohesion: 0.14
Nodes (14): API Overview, Append-Only Watch History & Next Up (`/api/v1/activity/*`), Bootstrap & Authentication (`/api/v1/bootstrap/*`, `/api/v1/auth/*`), Global Catalog (`/api/v1/catalog/*`), Local Community, Privacy, Polls & Moderation (`/api/v1/community/*`), Movies & TMDB Discovery (`/api/v1/movies/*`), Operational & System Endpoints (Public), Personal Library (`/api/v1/library/*`) (+6 more)

### Community 71 - "bug_report.yml"
Cohesion: 0.14
Nodes (13): description, label, placeholder, body, attributes, id, type, validations (+5 more)

### Community 72 - "api-client/package.json"
Cohesion: 0.15
Nodes (13): dependencies, @oryven/shared@workspace:*, @oryven/shared, license, main, name, private, scripts (+5 more)

### Community 73 - "config/package.json"
Cohesion: 0.15
Nodes (13): dependencies, zod@^4.6.6, zod, license, main, name, private, scripts (+5 more)

### Community 74 - "plugin-sdk/package.json"
Cohesion: 0.15
Nodes (13): dependencies, zod@^4.6.6, zod, license, main, name, private, scripts (+5 more)

### Community 75 - "shared/src/notifications.ts"
Cohesion: 0.14
Nodes (13): CreateMediaReminderInput, CreateNotificationChannelInput, createNotificationChannelSchema, MediaReminderDto, mediaReminderDtoSchema, NotificationChannelDto, notificationChannelDtoSchema, notificationProviderSchema (+5 more)

### Community 76 - "statistics/routes.ts"
Cohesion: 0.26
Nodes (11): computeMostWatchedRankings(), ActivityStatRow, computeStreaks(), evaluateGoalProgress(), fetchUserActivityStatRows(), registerStatisticsRoutes(), resolveActivityMinutes(), toUtcDayKey() (+3 more)

### Community 77 - "Milestone Rollout"
Cohesion: 0.15
Nodes (12): Database Schema Design, Entity-Relationship Overview, Implemented in Milestone 0, Implemented in Milestone 1 (Authentication, Bootstrap, Sessions, Catalog & Isolated Library), Implemented in Milestone 2 (TMDB Movies, Credits, Genres & Watch History), Implemented in Milestone 3 (TV Shows, Episodic Tracking & Private Collections), Implemented in Milestone 4 (Statistics, Goals & Registration Modes), Implemented in Milestone 5 (Local Community, Privacy, Relations, Polls & Moderation) (+4 more)

### Community 78 - "feature_request.yml"
Cohesion: 0.15
Nodes (12): description, label, body, attributes, id, type, validations, description (+4 more)

### Community 79 - "create-oryven-plugin/package.json"
Cohesion: 0.17
Nodes (12): bin, create-oryven-plugin, dependencies, @oryven/plugin-sdk@workspace:*, @oryven/plugin-sdk, name, private, scripts (+4 more)

### Community 80 - "analytics.ts"
Cohesion: 0.24
Nodes (9): AnalyticsActivityEvent, computeDeltaPct(), computePeriodComparison(), computeTimeOfDayDistribution(), resolveStatisticsWindow(), StatisticsWindow, StatisticsComparison, StatisticsRange (+1 more)

### Community 81 - "README.md"
Cohesion: 0.17
Nodes (7): Architecture Overview, Key Architectural Decisions, System Topology, External Providers & Sub-Processor Register, Reporting a Vulnerability, Security Design Baselines (`v1.0.0`), Security Policy

### Community 82 - "updates"
Cohesion: 0.17
Nodes (11): patterns, update-types, bun-dependencies, interval, updates, directory, groups, open-pull-requests-limit (+3 more)

### Community 83 - "release.yml"
Cohesion: 0.17
Nodes (11): concurrency, cancel-in-progress, group, jobs, verify, name, permissions, contents (+3 more)

### Community 84 - "tag"
Cohesion: 0.17
Nodes (12): tag, on, push, release, workflow_dispatch, branches, tags, types (+4 more)

### Community 85 - "src/library.ts"
Cohesion: 0.17
Nodes (11): addLibraryEntrySchema, libraryEntrySchema, libraryListQuerySchema, LibraryMediaSummary, libraryMediaSummarySchema, libraryProgressSummarySchema, LibrarySort, librarySortSchema (+3 more)

### Community 87 - "oryven_migrate"
Cohesion: 0.18
Nodes (11): DATABASE_URL, MIGRATIONS_DIR, POSTGRES_APP_PASSWORD, POSTGRES_APP_USER, command, container_name, environment, image (+3 more)

### Community 88 - "Authentication, OIDC Configuration & Protected Bootstrap Architecture"
Cohesion: 0.18
Nodes (9): 1. Protected First-Admin Bootstrap (`UNINITIALIZED` → `INITIALIZED`), 2. Web Setup Wizard vs. Environment Variable Configuration, 3. Secret Protection Rules, Authentication, OIDC Configuration & Protected Bootstrap Architecture, Precedence & Conflict Behavior, 1. Register Oryven in Your OIDC Provider, 2. Configure Oryven Environment Variables, 3. Protected First-Admin Bootstrap & Identity Binding (+1 more)

### Community 89 - "Plugin Architecture"
Cohesion: 0.18
Nodes (10): 1. Execution Model & Isolation, 2. Plugin Manifest (`@oryven/plugin-sdk`), 3. Lifecycle, 4. Events (Transactional Outbox), 5. UI Extension Points, 6. First-Party Reference Plugin: `oryven-plugin-streamvault`, 7. Future Registry & Scaffolding CLI, Media detail placements (+2 more)

### Community 91 - "oryven_api"
Cohesion: 0.20
Nodes (10): oryven_api, condition, container_name, image, networks, restart, stop_grace_period, volumes (+2 more)

### Community 92 - "oryven_postgres"
Cohesion: 0.20
Nodes (10): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, container_name, environment, image, networks, restart (+2 more)

### Community 93 - "oryven_web"
Cohesion: 0.20
Nodes (10): oryven_api, condition, restart, container_name, depends_on, image, networks, ports (+2 more)

### Community 94 - "oryven_postgres"
Cohesion: 0.20
Nodes (10): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, container_name, environment, image, networks, restart (+2 more)

### Community 95 - "docker"
Cohesion: 0.20
Nodes (10): name, needs, runs-on, strategy, dockerfile, service, docker, include (+2 more)

### Community 96 - "declarative-ui.ts"
Cohesion: 0.20
Nodes (9): DECLARATIVE_UI_SCHEMA_VERSION, declarativePluginUiSchema, PluginUiAction, pluginUiActionSchema, PluginUiNode, pluginUiNodeSchema, safeBindKeySchema, safePluginAssetPathSchema (+1 more)

### Community 97 - "compilerOptions"
Cohesion: 0.22
Nodes (8): compilerOptions, jsx, lib, noEmit, types, extends, include, ../../tsconfig.base.json

### Community 98 - "healthcheck"
Cohesion: 0.56
Nodes (9): interval, retries, start_period, test, timeout, healthcheck, healthcheck, healthcheck (+1 more)

### Community 99 - "options"
Cohesion: 0.33
Nodes (9): driver, options, max-file, max-size, logging, logging, logging, logging (+1 more)

### Community 100 - "environment"
Cohesion: 0.22
Nodes (9): LOG_LEVEL, NODE_ENV, WORKER_CONCURRENCY, WORKER_HEALTH_HOST, WORKER_HEALTH_PORT, WORKER_ID, WORKER_POLL_INTERVAL_MS, WORKER_SHUTDOWN_TIMEOUT_MS (+1 more)

### Community 101 - "healthcheck"
Cohesion: 0.56
Nodes (9): interval, retries, start_period, test, timeout, healthcheck, healthcheck, healthcheck (+1 more)

### Community 102 - "options"
Cohesion: 0.33
Nodes (9): driver, options, max-file, max-size, logging, logging, logging, logging (+1 more)

### Community 103 - "Terms of Service (Self-Hosted Software)"
Cohesion: 0.22
Nodes (8): 1. Software Nature & Open-Source Licensing, 2. Self-Hosted Operator Responsibilities, 3. User Accounts & Security, 4. Acceptable Use (Multi-User & Community Instances), 5. User Content, Ownership & Data Portability, 6. Third-Party Services & Plugins, 7. Limitation of Liability, Terms of Service (Self-Hosted Software)

### Community 104 - "services"
Cohesion: 0.25
Nodes (7): networks, oryven_internal, driver, services, volumes, postgres-data, storage-data

### Community 105 - "Oryven Upgrade Guide (`v0.1.x` → `v1.0.0-rc.1`)"
Cohesion: 0.25
Nodes (7): 1. Before You Upgrade, 2. Database Migrations Included in `v1.0.0-rc.1`, 3. Upgrade Steps (Docker Compose), 4. Rollback, Building from source (`docker-compose.yml`), Oryven Upgrade Guide (`v0.1.x` → `v1.0.0-rc.1`), Pre-built GHCR images (`docker-compose.prod.yml` / Portainer)

### Community 106 - "steps"
Cohesion: 0.46
Nodes (8): steps, steps, id, name, run, shell, uses, steps

### Community 107 - "LocalAuthResponse"
Cohesion: 0.25
Nodes (4): BootstrapLocalRequest, LocalAuthResponse, LocalLoginRequest, LocalRegisterRequest

### Community 108 - "ui/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, jsx, lib, noEmit, extends, include, ../../tsconfig.base.json

### Community 109 - "Oryven Repository & Agent Guidelines"
Cohesion: 0.29
Nodes (6): Branching & Verification, Codebase Knowledge Graph (Graphify), Core vs. Plugin Architecture Rule (Strict), How AI Agents Should Use It, Install & Refresh, Oryven Repository & Agent Guidelines

### Community 110 - "CalendarPage.tsx"
Cohesion: 0.57
Nodes (6): CalendarPage(), CalendarView, formatDayHeading(), monthRange(), readStoredCalendarView(), toIsoDate()

### Community 111 - "worker/src/notifications.ts"
Cohesion: 0.48
Nodes (5): assertHttpUrl(), deliverExternalNotification(), DeliverNotificationParams, requireStringField(), NotificationProvider

### Community 112 - "Environment Variables Reference"
Cohesion: 0.29
Nodes (6): API (`apps/api`), Core & Web, Environment Variables Reference, PostgreSQL, Web Push (PWA Notifications), Worker (`apps/worker`)

### Community 113 - "Getting Started (Development)"
Cohesion: 0.29
Nodes (6): Getting Started (Development), Playwright E2E Tests, Prerequisites, Quality Checks, Setup, Unit, Integration & PostgreSQL RLS Tests

### Community 114 - "Third-Party Notices"
Cohesion: 0.29
Nodes (6): DM Sans, Lucide, Oryven Brand Assets, Other Dependencies, Third-Party Notices, TMDB Metadata and Artwork

### Community 115 - "types.ts"
Cohesion: 0.53
Nodes (4): createRequireAuthMiddleware(), extractRawSessionToken(), AuthContext, UserRole

### Community 116 - "api/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 117 - "ActivityHeatmapCard.tsx"
Cohesion: 0.40
Nodes (5): ActivityHeatmapCardProps, ActivityHeatmapServerStats, DayCell, toUtcDateKey(), StatisticsDailyActivityBucket

### Community 118 - "PluginClientScripts.tsx"
Cohesion: 0.40
Nodes (5): ClientScriptItem, PluginClientScripts(), loadScripts(), onMessage(), Window

### Community 119 - "worker/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 120 - "context"
Cohesion: 0.53
Nodes (6): context, dockerfile, build, build, build, build

### Community 121 - "PollDetail"
Cohesion: 0.33
Nodes (3): CreatePollInput, PollDetail, VotePollInput

### Community 122 - "api-client/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 123 - "config/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 124 - "create-oryven-plugin/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 125 - "database/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 126 - "plugin-sdk/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 127 - "shared/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, noEmit, extends, include, ../../tsconfig.base.json

### Community 128 - "Oryven"
Cohesion: 0.33
Nodes (6): Documentation, License, Oryven, Run locally, Screenshots, TMDB attribution

### Community 129 - "PrivacySettings"
Cohesion: 0.40
Nodes (3): BatchedRelationAndPrivacy, PrivacySettings, UpdatePrivacySettingsInput

### Community 130 - "sendInstanceEmail"
Cohesion: 0.60
Nodes (5): sendInstanceEmail(), Email & SMTP Configuration, Failure Handling & Security, Flows & Runtime Ownership, Supported Providers (`apps/api`)

### Community 131 - "Docker Deployment Guide"
Cohesion: 0.40
Nodes (4): Backups, Docker Deployment Guide, Quick Deploy, Reverse Proxy Integration (Pangolin, Traefik, Caddy, Nginx)

### Community 132 - "github-release"
Cohesion: 0.40
Nodes (5): if, name, needs, runs-on, github-release

### Community 136 - "tsconfig.json"
Cohesion: 0.40
Nodes (4): extends, files, ./tsconfig.base.json, references

### Community 137 - "Modular Monolith Design"
Cohesion: 0.50
Nodes (3): Future Media Categories, Modular Monolith Design, Module Map

### Community 138 - "pull_request_template.md"
Cohesion: 0.50
Nodes (3): Milestone / Scope, Summary, Verification

### Community 139 - "Monitoring & Observability (Milestone 0)"
Cohesion: 0.50
Nodes (3): Docker Log Rotation, Endpoints, Monitoring & Observability (Milestone 0)

## Knowledge Gaps
- **14 isolated node(s):** `RFC-5321`, `RFC-2047`, `RFC-1918`, `../../tsconfig.base.json`, `../../tsconfig.base.json` (+9 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1139 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `tmdb.ts` to `tv/service.ts`, `community-and-moderation.test.ts`, `app.ts`, `auth.ts`, `oidc.ts`, `TvShowDetailPage.tsx`, `App.tsx`, `registerPluginsRoutes`, `api-client/src/client.ts`, `email/service.ts`, `generate-language-pack.ts`, `scripts`, `manifest.ts`, `audit/service.ts`, `validatePluginManifest`, `main.tsx`, `realtime/middleware.ts`, `queue.ts`, `AniListProviderAdapter`, `updates/service.ts`, `sdk-alignment.test.ts`, `handlers.ts`, `analytics.ts`, `worker/src/notifications.ts`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **What connects `RFC-5321`, `RFC-2047`, `RFC-1918` to the rest of the system?**
  _14 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useI18n` be split into smaller, more focused modules?**
  _Cohesion score 0.09680589680589681 - nodes in this community are weakly interconnected._
- **Why does `withUserContext()` connect `tv/service.ts` to `activity/routes.ts`, `community-and-moderation.test.ts`, `validatePluginManifest`, `community/routes.ts`, `app.ts`, `notifications/routes.ts`, `auth.ts`, `plugins/routes.ts`, `statistics/routes.ts`, `auth/service.ts`, `API Overview`, `runtime.ts`, `TmdbAdapterClient`, `registerPluginsRoutes`, `DatePicker`, `collections/routes.ts`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Should `OryvenApiClient` be split into smaller, more focused modules?**
  _Cohesion score 0.037296037296037296 - nodes in this community are weakly interconnected._
- **Why does `Personal Library (`/api/v1/library/*`)` connect `API Overview` to `tv/service.ts`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **Should `ui/src/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06491228070175438 - nodes in this community are weakly interconnected._