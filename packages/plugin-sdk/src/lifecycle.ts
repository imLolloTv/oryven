import type { CoreEventType, EventEnvelope } from "./events.ts";
import type { PluginManifestInput } from "./manifest.ts";

/**
 * Single source of truth for the Oryven Plugin SDK version.
 * Permissions use dot-notation (`PLUGIN_PERMISSIONS`); the legacy 1.0.0 colon-permission API is not supported.
 */
export const PLUGIN_SDK_VERSION = "0.2.0" as const;

export type PluginLifecycleState =
  "discovered" | "installed" | "configured" | "initialized" | "active" | "deactivated" | "failed";

export interface PluginLogger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface PluginJobContext {
  jobId: string;
  idempotencyKey: string;
  signal: AbortSignal;
}

export interface PluginStorageApi {
  get<T = unknown>(key: string, scope?: "global" | "user"): Promise<T | null>;
  set(key: string, value: unknown, scope?: "global" | "user"): Promise<void>;
  delete(key: string, scope?: "global" | "user"): Promise<void>;
  list(prefix?: string, scope?: "global" | "user"): Promise<Array<{ key: string; value: unknown }>>;
}

export interface PluginCalendarItem {
  id: string;
  date: string;
  mediaType: "movie" | "tv_show";
  mediaItemId: string;
  title: string;
  episodeLabel?: string | null;
  episodeTitle?: string | null;
}

export interface PluginDataApi {
  getCalendarItems(fromIso: string, toIso: string): Promise<PluginCalendarItem[]>;
  getLibrary(options?: {
    limit?: number;
    status?: string;
  }): Promise<Array<Record<string, unknown>>>;
  getActivity(options?: { limit?: number }): Promise<Array<Record<string, unknown>>>;
  getCollections(): Promise<Array<Record<string, unknown>>>;
}

export interface PluginEventsApi {
  emit(type: CoreEventType, payload: Record<string, unknown>, targetUserId?: string): Promise<void>;
}

export interface PluginTmdbApi {
  /** Returns true when the Oryven instance has a TMDB_API_KEY configured. */
  isConfigured(): boolean;
  /**
   * Mediated read-only GET request against TMDB v3 (e.g. "/movie/550/watch/providers").
   * Injects the instance's TMDB_API_KEY server-side without ever exposing it to plugins or browsers.
   */
  get<T = unknown>(
    path: string,
    params?: Record<string, string | number | boolean>,
  ): Promise<T | null>;
}

export interface PluginAuthUser {
  id: string;
  username: string;
  displayName: string | null;
  email: string | null;
  role: string;
  isActive: boolean;
}

export interface PluginAuthResolveInput {
  /** Stable external user identifier (e.g. reverse-proxy Remote-User-Id or SSO sub). */
  subject: string;
  email?: string | null;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  /** Optional sub-namespace appended to the plugin's scoped issuer (`plugin:<pluginId>:<suffix>`). */
  issuerSuffix?: string;
  /** Create a new Oryven user when no matching identity exists (default: true). */
  autoProvision?: boolean;
  /** Promote USER role to ADMIN when external role policy grants admin privileges (default: false). */
  grantAdmin?: boolean;
  /**
   * When false (default), an existing account matching only by email is NEVER silently linked;
   * returns `{ status: "binding_required", existingEmail }` instead.
   */
  autoLinkByEmail?: boolean;
  /** Mark newly provisioned user's username as confirmed (default: true). */
  confirmUsername?: boolean;
}

export type PluginAuthResolveResult =
  | {
      status: "authenticated";
      provisioned: boolean;
      user: PluginAuthUser;
      session: { expiresAt: string };
    }
  | { status: "binding_required"; existingEmail: string }
  | { status: "provisioning_disabled" }
  | { status: "pending_approval" }
  | { status: "account_rejected" }
  | { status: "account_disabled" }
  | { status: "uninitialized" };

export interface PluginAuthBindInput {
  /** Stable external user identifier to bind to the currently authenticated Oryven user. */
  subject: string;
  email?: string | null;
  displayName?: string | null;
  issuerSuffix?: string;
  grantAdmin?: boolean;
}

export type PluginAuthBindResult =
  { ok: true; user: PluginAuthUser } | { ok: false; status: number; error: string };

export interface PluginAuthIdentityStatus {
  authenticated: boolean;
  bound: boolean;
  subject: string | null;
  email: string | null;
}

export interface PluginAuthApi {
  /**
   * Resolves an external identity scoped to this plugin, optionally provisions a new user,
   * creates a server-side Oryven session, and instructs the host to attach the HttpOnly session cookie.
   * Requires the `auth.session` permission.
   */
  resolveOrProvisionIdentity(input: PluginAuthResolveInput): Promise<PluginAuthResolveResult>;
  /**
   * Explicitly binds an external identity to the currently authenticated Oryven user (`ctx.userId`).
   * Requires the `auth.session` permission.
   */
  bindIdentityToCurrentUser(input: PluginAuthBindInput): Promise<PluginAuthBindResult>;
  /**
   * Checks whether the currently authenticated Oryven user has an identity bound for this plugin.
   * Requires the `auth.session` permission.
   */
  getCurrentIdentityStatus(issuerSuffix?: string): Promise<PluginAuthIdentityStatus>;
  /**
   * Removes the plugin-scoped external identity binding from the currently authenticated user.
   * Requires the `auth.session` permission.
   */
  unbindIdentityFromCurrentUser(issuerSuffix?: string): Promise<{ ok: boolean; unbound: boolean }>;
}

export interface PluginRouteRequest {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
}

export interface PluginRouteResponse {
  status?: number;
  headers?: Record<string, string>;
  body?: string | Record<string, unknown> | unknown[];
  contentType?: string;
}

export interface PluginRouteContext<TConfig = Record<string, unknown>>
  extends OryvenPluginContext<TConfig> {
  readonly userId: string | null;
  readonly isAdmin: boolean;
  /** Resolved effective BCP-47 locale for the current user or request (e.g. `"en"`, `"it"`). */
  readonly locale?: string;
  readonly approvedPermissions: readonly string[];
  readonly storage: PluginStorageApi;
  readonly data: PluginDataApi;
  readonly events: PluginEventsApi;
  readonly tmdb: PluginTmdbApi;
  /** Mediated external identity & session API (provided on HTTP routes; requires `auth.session`). */
  readonly auth?: PluginAuthApi;
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
}

export type PluginRouteHandler<TConfig = Record<string, unknown>> = (
  req: PluginRouteRequest,
  ctx: PluginRouteContext<TConfig>,
) => Promise<PluginRouteResponse> | PluginRouteResponse;

export interface OryvenPluginContext<TConfig = Record<string, unknown>> {
  readonly pluginId: string;
  readonly sdkVersion: string;
  readonly config: Readonly<TConfig>;
  readonly logger: PluginLogger;
  getSecret(key: string): Promise<string | null>;
}

export interface OryvenPluginDefinition<TConfig = Record<string, unknown>> {
  manifest: PluginManifestInput;
  onInitialize?(ctx: OryvenPluginContext<TConfig>): Promise<void>;
  onActivate?(ctx: OryvenPluginContext<TConfig>): Promise<void>;
  onDeactivate?(ctx: OryvenPluginContext<TConfig>): Promise<void>;
  onEvent?(event: EventEnvelope, ctx: OryvenPluginContext<TConfig>): Promise<void>;
  routes?: Record<string, PluginRouteHandler<TConfig>>;
  jobs?: Record<
    string,
    (ctx: OryvenPluginContext<TConfig>, job: PluginJobContext) => Promise<void>
  >;
}

/**
 * Authoring helper for Oryven plugins. Provides static type inference for plugin contracts.
 */
export function definePlugin<TConfig = Record<string, unknown>>(
  definition: OryvenPluginDefinition<TConfig>,
): OryvenPluginDefinition<TConfig> {
  return definition;
}
