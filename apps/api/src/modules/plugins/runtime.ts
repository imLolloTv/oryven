import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  collections,
  installedPlugins,
  instanceState,
  mediaActivity,
  mediaItems,
  type OryvenDatabase,
  type OryvenTransaction,
  pluginKvStorage,
  userApiKeys,
  userIdentities,
  userMedia,
  userSessions,
  users,
  withSystemBypassRls,
  withUserContext,
} from "@oryven/database";
import {
  type CoreEventType,
  PLUGIN_SDK_VERSION,
  type PluginApiRoute,
  type PluginAuthApi,
  type PluginAuthBindInput,
  type PluginAuthBindResult,
  type PluginAuthIdentityStatus,
  type PluginAuthResolveInput,
  type PluginAuthResolveResult,
  type PluginAuthUser,
  type PluginManifest,
  type PluginRouteContext,
  type PluginRouteHandler,
  type PluginRouteRequest,
  type PluginRouteResponse,
  validatePluginManifest,
} from "@oryven/plugin-sdk";
import { RESERVED_USERNAMES } from "@oryven/shared";
import { and, desc, eq, like, ne, sql } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../types.ts";
import { generateRandomToken, sha256Hex } from "../auth/crypto.ts";
import { loadCalendarItems } from "../calendar/routes.ts";
import { resolveEffectiveLocale } from "../email/service.ts";
import { loadMediaLocalizationMap, normalizeLocaleCode } from "../movies/localization.ts";
import { type RealtimeEventType, realtimeHub } from "../realtime/hub.ts";

const PLUGIN_ROUTE_TIMEOUT_MS = 10_000;
const MAX_PLUGIN_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_PLUGIN_KV_VALUE_BYTES = 256 * 1024; // 256 KiB
const DEFAULT_PLUGIN_SESSION_TTL_SECONDS = 604_800; // 7 days
const STRIPPED_PLUGIN_AUTH_HEADERS = new Set(["cookie", "authorization", "proxy-authorization"]);

function sanitizePluginUsernameCandidate(
  raw: string | null | undefined,
  fallbackPrefix = "user",
): string {
  const cleaned = (raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .replace(/[_-]{2,}/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, 28);
  if (cleaned.length < 3 || RESERVED_USERNAMES.has(cleaned)) {
    return fallbackPrefix;
  }
  return cleaned;
}

async function allocateUniquePluginUsername(
  tx: OryvenTransaction,
  preferred: string | null | undefined,
  email: string | null | undefined,
): Promise<string> {
  const base = sanitizePluginUsernameCandidate(preferred ?? email?.split("@")[0], "oryven_user");
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate =
      attempt === 0 ? base : `${base.slice(0, 22)}_${generateRandomToken(3).toLowerCase()}`;
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`LOWER(${users.username}) = ${candidate}`)
      .limit(1);
    if (existing.length === 0) {
      return candidate;
    }
  }
  return `user_${crypto.randomUUID().slice(0, 12)}`;
}

/**
 * Builds the plugin-scoped `user_identities.issuer` identifier so a plugin can never collide with
 * OIDC issuers or another plugin's identities.
 */
export function buildPluginScopedIssuer(pluginId: string, issuerSuffix?: string): string {
  const cleanSuffix = issuerSuffix?.trim();
  if (!cleanSuffix) {
    return `plugin:${pluginId}`;
  }
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(cleanSuffix)) {
    throw new Error("Invalid issuerSuffix: must match /^[a-z0-9][a-z0-9._-]{0,63}$/i");
  }
  return `plugin:${pluginId}:${cleanSuffix.toLowerCase()}`;
}

/**
 * Extracts request headers for plugin route handlers.
 * Standard plugins only receive `accept` and `accept-language`; plugins with approved
 * `auth.session` permission also receive non-credential headers (e.g. reverse-proxy identity
 * headers) while `cookie`, `authorization`, and `proxy-authorization` remain strictly stripped.
 */
export function extractSanitizedPluginHeaders(
  rawHeaders: Headers,
  includeAuthHeaders: boolean,
): Record<string, string> {
  if (!includeAuthHeaders) {
    return {
      accept: rawHeaders.get("accept") ?? "*/*",
      "accept-language": rawHeaders.get("accept-language") ?? "",
    };
  }
  const out: Record<string, string> = {};
  rawHeaders.forEach((value, key) => {
    const lk = key.toLowerCase();
    if (STRIPPED_PLUGIN_AUTH_HEADERS.has(lk)) return;
    out[lk] = value;
  });
  if (!("accept" in out)) out.accept = "*/*";
  if (!("accept-language" in out)) out["accept-language"] = "";
  return out;
}

function toPluginAuthUser(row: typeof users.$inferSelect): PluginAuthUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    role: row.role,
    isActive: row.isActive,
  };
}

export function createPluginAuthApi(params: {
  db: OryvenDatabase;
  pluginId: string;
  userId: string | null;
  approvedPermissions: ReadonlySet<string>;
  sessionTtlSeconds: number;
  userAgent: string | null;
  ipAddress: string | null;
  acceptLanguage: string | null;
  onSessionIssued: (rawToken: string, expiresAt: Date) => void;
}): PluginAuthApi {
  const {
    db,
    pluginId,
    userId,
    approvedPermissions,
    sessionTtlSeconds,
    userAgent,
    ipAddress,
    acceptLanguage,
    onSessionIssued,
  } = params;

  function requireAuthPermission(): void {
    if (!approvedPermissions.has("auth.session")) {
      throw new Error("Permission 'auth.session' not approved for this plugin");
    }
  }

  return {
    async resolveOrProvisionIdentity(
      input: PluginAuthResolveInput,
    ): Promise<PluginAuthResolveResult> {
      requireAuthPermission();
      const subject = input.subject?.trim();
      if (!subject || subject.length > 255) {
        throw new Error("External identity subject is required (1-255 characters)");
      }
      const issuer = buildPluginScopedIssuer(pluginId, input.issuerSuffix);
      const normalizedEmail = input.email?.trim().toLowerCase() || null;
      const cleanDisplayName = input.displayName?.trim().slice(0, 128) || null;
      const cleanAvatarUrl = input.avatarUrl?.trim().slice(0, 2048) || null;
      const autoProvision = input.autoProvision !== false;
      const grantAdmin = input.grantAdmin === true;
      const autoLinkByEmail = input.autoLinkByEmail === true;
      const confirmUsername = input.confirmUsername !== false;

      const rawToken = generateRandomToken(32);
      const tokenHash = await sha256Hex(rawToken);
      const expiresAt = new Date(
        Date.now() + (sessionTtlSeconds || DEFAULT_PLUGIN_SESSION_TTL_SECONDS) * 1000,
      );

      const outcome = await withSystemBypassRls(
        db,
        async (tx): Promise<PluginAuthResolveResult> => {
          const [inst] = await tx
            .select({ status: instanceState.status })
            .from(instanceState)
            .where(eq(instanceState.id, 1))
            .limit(1);

          if (inst?.status !== "INITIALIZED") {
            return { status: "uninitialized" };
          }

          const [existingIdentity] = await tx
            .select({
              identityId: userIdentities.id,
              user: users,
            })
            .from(userIdentities)
            .innerJoin(users, eq(userIdentities.userId, users.id))
            .where(and(eq(userIdentities.issuer, issuer), eq(userIdentities.subject, subject)))
            .limit(1);

          if (existingIdentity) {
            let resolvedUser = existingIdentity.user;
            if (resolvedUser.approvalStatus === "pending") {
              return { status: "pending_approval" };
            }
            if (resolvedUser.approvalStatus === "rejected") {
              return { status: "account_rejected" };
            }
            if (!resolvedUser.isActive) {
              return { status: "account_disabled" };
            }

            const updates: Partial<typeof users.$inferInsert> = {};
            if (cleanDisplayName && cleanDisplayName !== resolvedUser.displayName) {
              updates.displayName = cleanDisplayName;
            }
            if (grantAdmin && resolvedUser.role === "USER") {
              updates.role = "ADMIN";
            }
            if (Object.keys(updates).length > 0) {
              updates.updatedAt = new Date();
              const [updated] = await tx
                .update(users)
                .set(updates)
                .where(eq(users.id, resolvedUser.id))
                .returning();
              if (updated) resolvedUser = updated;
            }

            await tx.insert(userSessions).values({
              userId: resolvedUser.id,
              tokenHash,
              expiresAt,
              userAgent: userAgent?.slice(0, 512) ?? null,
              ipAddress: ipAddress?.slice(0, 64) ?? null,
            });

            return {
              status: "authenticated",
              provisioned: false,
              user: toPluginAuthUser(resolvedUser),
              session: { expiresAt: expiresAt.toISOString() },
            };
          }

          if (normalizedEmail) {
            const [existingByEmail] = await tx
              .select()
              .from(users)
              .where(sql`LOWER(${users.email}) = ${normalizedEmail}`)
              .limit(1);

            if (existingByEmail) {
              if (!autoLinkByEmail) {
                return {
                  status: "binding_required",
                  existingEmail: existingByEmail.email ?? normalizedEmail,
                };
              }
              if (existingByEmail.approvalStatus === "pending") {
                return { status: "pending_approval" };
              }
              if (existingByEmail.approvalStatus === "rejected") {
                return { status: "account_rejected" };
              }
              if (!existingByEmail.isActive) {
                return { status: "account_disabled" };
              }

              await tx.insert(userIdentities).values({
                userId: existingByEmail.id,
                issuer,
                subject,
                email: normalizedEmail,
              });

              let linkedUser = existingByEmail;
              if (grantAdmin && linkedUser.role === "USER") {
                const [updated] = await tx
                  .update(users)
                  .set({ role: "ADMIN", updatedAt: new Date() })
                  .where(eq(users.id, linkedUser.id))
                  .returning();
                if (updated) linkedUser = updated;
              }

              await tx.insert(userSessions).values({
                userId: linkedUser.id,
                tokenHash,
                expiresAt,
                userAgent: userAgent?.slice(0, 512) ?? null,
                ipAddress: ipAddress?.slice(0, 64) ?? null,
              });

              return {
                status: "authenticated",
                provisioned: false,
                user: toPluginAuthUser(linkedUser),
                session: { expiresAt: expiresAt.toISOString() },
              };
            }
          }

          if (!autoProvision) {
            return { status: "provisioning_disabled" };
          }

          const username = await allocateUniquePluginUsername(
            tx,
            input.username ?? cleanDisplayName,
            normalizedEmail,
          );
          const resolvedLocale = await resolveEffectiveLocale(db, null, acceptLanguage);
          const [createdUser] = await tx
            .insert(users)
            .values({
              username,
              usernameConfirmed: confirmUsername,
              displayName: cleanDisplayName ?? username,
              email: normalizedEmail,
              avatarUrl: cleanAvatarUrl,
              locale: resolvedLocale,
              role: grantAdmin ? "ADMIN" : "USER",
              isActive: true,
              approvalStatus: "approved",
            })
            .returning();

          if (!createdUser) {
            throw new Error("Failed to provision user record");
          }

          await tx.insert(userIdentities).values({
            userId: createdUser.id,
            issuer,
            subject,
            email: normalizedEmail,
          });

          await tx.insert(userSessions).values({
            userId: createdUser.id,
            tokenHash,
            expiresAt,
            userAgent: userAgent?.slice(0, 512) ?? null,
            ipAddress: ipAddress?.slice(0, 64) ?? null,
          });

          return {
            status: "authenticated",
            provisioned: true,
            user: toPluginAuthUser(createdUser),
            session: { expiresAt: expiresAt.toISOString() },
          };
        },
      );

      if (outcome.status === "authenticated") {
        onSessionIssued(rawToken, expiresAt);
      }

      return outcome;
    },

    async bindIdentityToCurrentUser(input: PluginAuthBindInput): Promise<PluginAuthBindResult> {
      requireAuthPermission();
      if (!userId) {
        return {
          ok: false,
          status: 401,
          error: "Authentication required to bind external identity",
        };
      }
      const subject = input.subject?.trim();
      if (!subject || subject.length > 255) {
        return { ok: false, status: 400, error: "External identity subject is required" };
      }
      const issuer = buildPluginScopedIssuer(pluginId, input.issuerSuffix);
      const normalizedEmail = input.email?.trim().toLowerCase() || null;
      const cleanDisplayName = input.displayName?.trim().slice(0, 128) || null;
      const grantAdmin = input.grantAdmin === true;

      return withSystemBypassRls(db, async (tx): Promise<PluginAuthBindResult> => {
        const [boundToOther] = await tx
          .select({ userId: userIdentities.userId })
          .from(userIdentities)
          .where(
            and(
              eq(userIdentities.issuer, issuer),
              eq(userIdentities.subject, subject),
              ne(userIdentities.userId, userId),
            ),
          )
          .limit(1);

        if (boundToOther) {
          return {
            ok: false,
            status: 409,
            error: "This external identity is already linked to another account.",
          };
        }

        const [existingForUser] = await tx
          .select({ id: userIdentities.id, subject: userIdentities.subject })
          .from(userIdentities)
          .where(and(eq(userIdentities.userId, userId), eq(userIdentities.issuer, issuer)))
          .limit(1);

        if (existingForUser && existingForUser.subject !== subject) {
          return {
            ok: false,
            status: 409,
            error: "This account is already linked to another external identity.",
          };
        }

        const [targetUser] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
        if (!targetUser) {
          return { ok: false, status: 404, error: "User not found" };
        }

        if (!existingForUser) {
          await tx.insert(userIdentities).values({
            userId,
            issuer,
            subject,
            email: normalizedEmail ?? targetUser.email,
          });
        }

        let finalUser = targetUser;
        const updates: Partial<typeof users.$inferInsert> = {};
        if (cleanDisplayName && !targetUser.displayName) {
          updates.displayName = cleanDisplayName;
        }
        if (grantAdmin && targetUser.role === "USER") {
          updates.role = "ADMIN";
        }
        if (Object.keys(updates).length > 0) {
          updates.updatedAt = new Date();
          const [updated] = await tx
            .update(users)
            .set(updates)
            .where(eq(users.id, userId))
            .returning();
          if (updated) finalUser = updated;
        }

        return { ok: true, user: toPluginAuthUser(finalUser) };
      });
    },

    async getCurrentIdentityStatus(issuerSuffix?: string): Promise<PluginAuthIdentityStatus> {
      requireAuthPermission();
      if (!userId) {
        return { authenticated: false, bound: false, subject: null, email: null };
      }
      const issuer = buildPluginScopedIssuer(pluginId, issuerSuffix);
      const [row] = await withSystemBypassRls(db, async (tx) =>
        tx
          .select({ subject: userIdentities.subject, email: userIdentities.email })
          .from(userIdentities)
          .where(and(eq(userIdentities.userId, userId), eq(userIdentities.issuer, issuer)))
          .limit(1),
      );
      return {
        authenticated: true,
        bound: Boolean(row),
        subject: row?.subject ?? null,
        email: row?.email ?? null,
      };
    },

    async unbindIdentityFromCurrentUser(
      issuerSuffix?: string,
    ): Promise<{ ok: boolean; unbound: boolean }> {
      requireAuthPermission();
      if (!userId) {
        return { ok: false, unbound: false };
      }
      const issuer = buildPluginScopedIssuer(pluginId, issuerSuffix);
      const deleted = await withSystemBypassRls(db, async (tx) =>
        tx
          .delete(userIdentities)
          .where(and(eq(userIdentities.userId, userId), eq(userIdentities.issuer, issuer)))
          .returning({ id: userIdentities.id }),
      );
      return { ok: true, unbound: deleted.length > 0 };
    },
  };
}

// Per-(pluginId, routeId) sliding-window rate limiter
const routeRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkPluginRouteRateLimit(key: string, limitPerMinute: number): boolean {
  const now = Date.now();
  const existing = routeRateBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    routeRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= limitPerMinute) {
    return false;
  }
  existing.count += 1;
  return true;
}

/**
 * Matches a declared route pattern (e.g. "/items/:id" or "/feed.ics") against an incoming path.
 */
export function matchPluginRoutePath(
  pattern: string,
  actualPath: string,
): Record<string, string> | null {
  const normPattern = pattern.startsWith("/") ? pattern : `/${pattern}`;
  const normActual = actualPath.startsWith("/") ? actualPath : `/${actualPath}`;

  const patSegs = normPattern.split("/").filter(Boolean);
  const actSegs = normActual.split("/").filter(Boolean);
  if (patSegs.length !== actSegs.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patSegs.length; i += 1) {
    const p = patSegs[i] ?? "";
    const a = actSegs[i] ?? "";
    if (p.startsWith(":")) {
      const name = p.slice(1);
      if (!name) return null;
      params[name] = decodeURIComponent(a);
    } else if (p !== a) {
      return null;
    }
  }
  return params;
}

/**
 * Blocks SSRF targets (localhost, private RFC1918/ULA/link-local IPv4/IPv6 ranges, non-http(s) schemes)
 * and enforces the manifest's `allowedDomains` allowlist.
 */
export function assertSafePluginFetchUrl(rawUrl: string, allowedDomains: readonly string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// URLs are permitted");
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    /^fe80:/i.test(host)
  ) {
    throw new Error(`Outbound request to private/local host "${host}" is blocked`);
  }

  const normalizedAllowed = allowedDomains.map((d) => d.toLowerCase());
  const isAllowed = normalizedAllowed.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  if (!isAllowed) {
    throw new Error(
      `Host "${host}" is not declared in manifest.allowedDomains (${normalizedAllowed.join(", ") || "none"})`,
    );
  }

  return parsed;
}

export function createPluginTmdbApi(approvedPermissions: ReadonlySet<string>) {
  return {
    isConfigured(): boolean {
      return Boolean(process.env.TMDB_API_KEY?.trim());
    },

    async get<T = unknown>(
      rawPath: string,
      params?: Record<string, string | number | boolean>,
    ): Promise<T | null> {
      if (!approvedPermissions.has("tmdb.read")) {
        throw new Error("Permission 'tmdb.read' not approved for this plugin");
      }
      const apiKey = process.env.TMDB_API_KEY?.trim();
      if (!apiKey) {
        return null;
      }
      const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
      if (!/^\/[A-Za-z0-9/_-]+$/.test(path) || path.includes("..")) {
        throw new Error("Invalid TMDB API path");
      }
      const baseUrl = (process.env.TMDB_API_BASE_URL ?? "https://api.themoviedb.org/3").replace(
        /\/+$/,
        "",
      );
      const url = new URL(`${baseUrl}${path}`);
      if (params) {
        for (const [key, value] of Object.entries(params)) {
          if (key.toLowerCase() === "api_key") continue;
          url.searchParams.set(key, String(value));
        }
      }
      url.searchParams.set("api_key", apiKey);

      const res = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        return null;
      }
      return (await res.json()) as T;
    },
  };
}

export function createPluginStorageApi(
  db: OryvenDatabase,
  pluginId: string,
  userId: string | null,
  approvedPermissions: ReadonlySet<string>,
) {
  function resolveScope(scope?: "global" | "user"): string {
    if (scope === "user") {
      if (!userId) {
        throw new Error("User-scoped plugin storage requires an authenticated user context");
      }
      return `user:${userId}`;
    }
    return "global";
  }

  return {
    async get<T = unknown>(key: string, scope?: "global" | "user"): Promise<T | null> {
      if (!approvedPermissions.has("storage.read")) {
        throw new Error("Permission 'storage.read' not approved for this plugin");
      }
      const scopeKey = resolveScope(scope);
      const [row] = await db
        .select({ valueJson: pluginKvStorage.valueJson })
        .from(pluginKvStorage)
        .where(
          and(
            eq(pluginKvStorage.pluginId, pluginId),
            eq(pluginKvStorage.scopeKey, scopeKey),
            eq(pluginKvStorage.key, key.slice(0, 128)),
          ),
        )
        .limit(1);
      return row ? (row.valueJson as T) : null;
    },

    async set(key: string, value: unknown, scope?: "global" | "user"): Promise<void> {
      if (!approvedPermissions.has("storage.write")) {
        throw new Error("Permission 'storage.write' not approved for this plugin");
      }
      const serialized = JSON.stringify(value ?? null);
      if (Buffer.byteLength(serialized, "utf8") > MAX_PLUGIN_KV_VALUE_BYTES) {
        throw new Error("Plugin storage value exceeds 256 KiB limit");
      }
      const scopeKey = resolveScope(scope);
      const safeKey = key.slice(0, 128);
      await db
        .insert(pluginKvStorage)
        .values({
          pluginId,
          scopeKey,
          key: safeKey,
          valueJson: value ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [pluginKvStorage.pluginId, pluginKvStorage.scopeKey, pluginKvStorage.key],
          set: {
            valueJson: value ?? null,
            updatedAt: new Date(),
          },
        });
    },

    async delete(key: string, scope?: "global" | "user"): Promise<void> {
      if (!approvedPermissions.has("storage.write")) {
        throw new Error("Permission 'storage.write' not approved for this plugin");
      }
      const scopeKey = resolveScope(scope);
      await db
        .delete(pluginKvStorage)
        .where(
          and(
            eq(pluginKvStorage.pluginId, pluginId),
            eq(pluginKvStorage.scopeKey, scopeKey),
            eq(pluginKvStorage.key, key.slice(0, 128)),
          ),
        );
    },

    async list(
      prefix?: string,
      scope?: "global" | "user",
    ): Promise<Array<{ key: string; value: unknown }>> {
      if (!approvedPermissions.has("storage.read")) {
        throw new Error("Permission 'storage.read' not approved for this plugin");
      }
      const scopeKey = resolveScope(scope);
      const conds = [
        eq(pluginKvStorage.pluginId, pluginId),
        eq(pluginKvStorage.scopeKey, scopeKey),
      ];
      if (prefix?.trim()) {
        conds.push(like(pluginKvStorage.key, `${prefix.trim().replace(/[%_]/g, "")}%`));
      }
      const rows = await db
        .select({ key: pluginKvStorage.key, valueJson: pluginKvStorage.valueJson })
        .from(pluginKvStorage)
        .where(and(...conds))
        .limit(200);
      return rows.map((r) => ({ key: r.key, value: r.valueJson }));
    },
  };
}

export function createPluginDataApi(
  db: OryvenDatabase,
  userId: string | null,
  approvedPermissions: ReadonlySet<string>,
  effectiveLocale = "en",
) {
  function requireUser(): string {
    if (!userId) {
      throw new Error("Authenticated user context is required for core data access");
    }
    return userId;
  }

  return {
    async getCalendarItems(fromIso: string, toIso: string) {
      if (!approvedPermissions.has("calendar.read") && !approvedPermissions.has("library.read")) {
        throw new Error("Permission 'calendar.read' or 'library.read' not approved");
      }
      const uid = requireUser();
      const items = await loadCalendarItems(db, uid, fromIso, toIso, undefined, effectiveLocale);
      return items.map((item) => ({
        id: item.id,
        date: item.date,
        mediaType: item.mediaType === "tv_show" ? ("tv_show" as const) : ("movie" as const),
        mediaItemId: item.mediaItemId,
        title: item.title,
        episodeLabel: item.episodeLabel ?? null,
        episodeTitle: item.episodeTitle ?? null,
      }));
    },

    async getLibrary(options?: { limit?: number; status?: string }) {
      if (!approvedPermissions.has("library.read")) {
        throw new Error("Permission 'library.read' not approved");
      }
      const uid = requireUser();
      const limit = Math.min(200, Math.max(1, options?.limit ?? 100));
      const rows = await withUserContext(db, uid, async (tx) => {
        const conds = [eq(userMedia.userId, uid)];
        if (options?.status) {
          conds.push(eq(userMedia.status, options.status as typeof userMedia.$inferSelect.status));
        }
        return tx
          .select({
            id: userMedia.id,
            mediaItemId: userMedia.mediaItemId,
            status: userMedia.status,
            rating: userMedia.rating,
            updatedAt: userMedia.updatedAt,
            title: mediaItems.title,
            mediaType: mediaItems.mediaType,
            releaseDate: mediaItems.releaseDate,
          })
          .from(userMedia)
          .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
          .where(and(...conds))
          .orderBy(desc(userMedia.updatedAt))
          .limit(limit);
      });
      const normLocale = normalizeLocaleCode(effectiveLocale);
      const locMap =
        normLocale !== "en" && rows.length > 0
          ? await loadMediaLocalizationMap(
              db,
              rows.map((r) => r.mediaItemId),
              normLocale,
            )
          : new Map<string, { title: string }>();
      return rows.map((r) => ({
        ...r,
        title: locMap.get(r.mediaItemId)?.title ?? r.title,
        updatedAt: r.updatedAt.toISOString(),
      }));
    },

    async getActivity(options?: { limit?: number }) {
      if (!approvedPermissions.has("activity.read")) {
        throw new Error("Permission 'activity.read' not approved");
      }
      const uid = requireUser();
      const limit = Math.min(200, Math.max(1, options?.limit ?? 50));
      const rows = await withUserContext(db, uid, async (tx) =>
        tx
          .select({
            id: mediaActivity.id,
            mediaItemId: mediaActivity.mediaItemId,
            tvEpisodeId: mediaActivity.tvEpisodeId,
            watchedAt: mediaActivity.watchedAt,
            notes: mediaActivity.notes,
            source: mediaActivity.source,
            createdAt: mediaActivity.createdAt,
          })
          .from(mediaActivity)
          .where(eq(mediaActivity.userId, uid))
          .orderBy(desc(mediaActivity.createdAt))
          .limit(limit),
      );
      return rows.map((r) => ({
        ...r,
        watchedAt: r.watchedAt ? r.watchedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      }));
    },

    async getCollections() {
      if (!approvedPermissions.has("collections.read")) {
        throw new Error("Permission 'collections.read' not approved");
      }
      const uid = requireUser();
      const rows = await withUserContext(db, uid, async (tx) =>
        tx
          .select({
            id: collections.id,
            name: collections.name,
            description: collections.description,
            updatedAt: collections.updatedAt,
          })
          .from(collections)
          .where(eq(collections.userId, uid))
          .orderBy(desc(collections.updatedAt))
          .limit(100),
      );
      return rows.map((r) => ({
        ...r,
        updatedAt: r.updatedAt.toISOString(),
      }));
    },
  };
}

/**
 * Resolves user identity from a Personal API Key (?token=ory_pat_... or Authorization: Bearer ory_pat_...)
 * for plugin routes configured with `auth: "token"` (e.g. subscribable ICS feeds).
 */
async function resolveTokenAuthUserId(
  db: OryvenDatabase,
  c: Context<AppEnv>,
): Promise<string | null> {
  const queryToken = c.req.query("token")?.trim();
  const header = c.req.header("authorization") ?? "";
  const bearerMatch = /^Bearer\s+(ory_pat_.+)$/i.exec(header.trim());
  const rawToken = queryToken?.startsWith("ory_pat_") ? queryToken : bearerMatch?.[1]?.trim();
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const [keyRow] = await withSystemBypassRls(db, async (tx) =>
    tx.select().from(userApiKeys).where(eq(userApiKeys.keyHash, tokenHash)).limit(1),
  );
  if (
    !keyRow ||
    keyRow.revokedAt ||
    (keyRow.expiresAt && keyRow.expiresAt.getTime() <= Date.now())
  ) {
    return null;
  }
  return keyRow.userId;
}

export async function dispatchPluginCustomRoute(params: {
  c: Context<AppEnv>;
  db: OryvenDatabase;
  pluginsRootDir: string;
  pluginId: string;
  subPath: string;
  userId: string | null;
  userRole: string | null;
  sessionCookieName?: string;
  sessionCookieSecure?: boolean;
  sessionTtlSeconds?: number;
}): Promise<Response> {
  const { c, db, pluginsRootDir, pluginId, subPath } = params;
  const requestId = c.get("requestId");

  if (!/^[a-z][a-z0-9-]{2,63}$/.test(pluginId)) {
    return c.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid plugin ID", requestId } },
      400,
    );
  }

  const [plugin] = await db
    .select()
    .from(installedPlugins)
    .where(eq(installedPlugins.id, pluginId))
    .limit(1);

  if (!plugin || plugin.status !== "active") {
    return c.json(
      { error: { code: "NOT_FOUND", message: "Plugin not found or inactive", requestId } },
      404,
    );
  }

  const approvedSet = new Set(plugin.approvedPermissions);
  if (!approvedSet.has("api.routes")) {
    return c.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "Plugin lacks approved 'api.routes' permission",
          requestId,
        },
      },
      403,
    );
  }

  let manifest: PluginManifest;
  try {
    manifest = validatePluginManifest(plugin.manifestJson);
  } catch {
    return c.json(
      {
        error: { code: "INTERNAL_ERROR", message: "Stored plugin manifest is invalid", requestId },
      },
      500,
    );
  }

  const method = c.req.method.toUpperCase();
  let matchedRoute: PluginApiRoute | null = null;
  let routeParams: Record<string, string> = {};

  for (const route of manifest.routes) {
    if (route.method !== method) continue;
    const m = matchPluginRoutePath(route.path, subPath);
    if (m) {
      matchedRoute = route;
      routeParams = m;
      break;
    }
  }

  if (!matchedRoute) {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: `No declared route matches ${method} ${subPath} on plugin "${pluginId}"`,
          requestId,
        },
      },
      404,
    );
  }

  // Enforce per-route rate limit
  const bucketKey = `${pluginId}:${matchedRoute.id}:${params.userId ?? "anon"}`;
  if (!checkPluginRouteRateLimit(bucketKey, matchedRoute.rateLimitPerMinute)) {
    return c.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Plugin route rate limit exceeded",
          requestId,
        },
      },
      429,
    );
  }

  // Enforce route auth policy
  let effectiveUserId = params.userId;
  const isAdmin = params.userRole === "ADMIN" || params.userRole === "OWNER";

  if (matchedRoute.auth === "admin") {
    if (!effectiveUserId || !isAdmin) {
      return c.json(
        { error: { code: "FORBIDDEN", message: "Admin privileges required", requestId } },
        403,
      );
    }
  } else if (matchedRoute.auth === "user") {
    if (!effectiveUserId) {
      return c.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required", requestId } },
        401,
      );
    }
  } else if (matchedRoute.auth === "token") {
    if (!effectiveUserId) {
      effectiveUserId = await resolveTokenAuthUserId(db, c);
    }
    if (!effectiveUserId) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Valid Personal API Key (?token=ory_pat_...) or session required",
            requestId,
          },
        },
        401,
      );
    }
  }

  // Prepare request payload
  let parsedBody: unknown = null;
  if (method !== "GET" && method !== "HEAD") {
    const ct = c.req.header("content-type") ?? "";
    if (ct.includes("application/json")) {
      parsedBody = await c.req.json().catch(() => null);
    } else {
      parsedBody = await c.req.text().catch(() => "");
    }
  }

  const queryObj: Record<string, string> = {};
  const reqUrl = new URL(c.req.url);
  for (const [k, v] of reqUrl.searchParams.entries()) {
    if (k === "token") continue; // never leak raw PAT into handler query logs
    queryObj[k] = v;
  }

  // Case A: Upstream out-of-process proxy
  if (matchedRoute.upstreamPath && manifest.upstreamUrl) {
    if (!approvedSet.has("network.fetch")) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Upstream plugin routes require 'network.fetch' permission",
            requestId,
          },
        },
        403,
      );
    }
    const targetUrl = new URL(matchedRoute.upstreamPath, manifest.upstreamUrl);
    for (const [k, v] of Object.entries(queryObj)) {
      targetUrl.searchParams.set(k, v);
    }
    try {
      assertSafePluginFetchUrl(targetUrl.toString(), manifest.allowedDomains);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: err instanceof Error ? err.message : "Blocked upstream URL",
            requestId,
          },
        },
        403,
      );
    }

    try {
      const upstreamRes = await fetch(targetUrl.toString(), {
        method,
        headers: {
          "content-type": "application/json",
          "x-oryven-plugin-id": pluginId,
          ...(effectiveUserId ? { "x-oryven-user-id": effectiveUserId } : {}),
        },
        ...(method !== "GET" && method !== "HEAD" && parsedBody !== null
          ? { body: typeof parsedBody === "string" ? parsedBody : JSON.stringify(parsedBody) }
          : {}),
        signal: AbortSignal.timeout(PLUGIN_ROUTE_TIMEOUT_MS),
      });
      const buf = new Uint8Array(await upstreamRes.arrayBuffer());
      if (buf.byteLength > MAX_PLUGIN_RESPONSE_BYTES) {
        return c.json(
          { error: { code: "BAD_GATEWAY", message: "Plugin response too large", requestId } },
          502,
        );
      }
      return new Response(buf, {
        status: upstreamRes.status,
        headers: {
          "content-type": upstreamRes.headers.get("content-type") ?? "application/json",
          "x-content-type-options": "nosniff",
        },
      });
    } catch (err) {
      return c.json(
        {
          error: {
            code: "UPSTREAM_ERROR",
            message: err instanceof Error ? err.message : "Plugin upstream request failed",
            requestId,
          },
        },
        502,
      );
    }
  }

  // Case B: Bundled JS/MJS route handler
  if (!matchedRoute.handler) {
    return c.json(
      { error: { code: "INTERNAL_ERROR", message: "Route has no handler configured", requestId } },
      500,
    );
  }

  const pluginDir = resolve(pluginsRootDir, pluginId);
  const handlerPath = resolve(pluginDir, matchedRoute.handler);
  if (!handlerPath.startsWith(`${pluginDir}${sep}`)) {
    return c.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid route handler path", requestId } },
      400,
    );
  }

  // Build permission-gated context
  const rawConfig =
    plugin.configJson && typeof plugin.configJson === "object" && !Array.isArray(plugin.configJson)
      ? (plugin.configJson as Record<string, unknown>)
      : {};
  const secretKeys = new Set(
    manifest.configSchema.filter((f) => f.type === "secret").map((f) => f.key),
  );
  const publicConfig: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawConfig)) {
    if (k.startsWith("_") || secretKeys.has(k)) continue;
    publicConfig[k] = v;
  }

  let pendingSessionCookie: string | null = null;
  const sessionCookieName = params.sessionCookieName ?? "oryven_session";
  const sessionCookieSecure = params.sessionCookieSecure ?? false;
  const sessionTtlSeconds = params.sessionTtlSeconds ?? DEFAULT_PLUGIN_SESSION_TTL_SECONDS;
  const requestIp =
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? null;

  let userPreferredLocale: string | null = null;
  if (effectiveUserId) {
    const [uRow] = await withSystemBypassRls(db, (tx) =>
      tx.select({ locale: users.locale }).from(users).where(eq(users.id, effectiveUserId)).limit(1),
    );
    userPreferredLocale = uRow?.locale ?? null;
  }
  const effectiveLocale = await resolveEffectiveLocale(
    db,
    userPreferredLocale,
    c.req.header("accept-language") ?? null,
  );

  const ctx: PluginRouteContext = {
    pluginId,
    sdkVersion: PLUGIN_SDK_VERSION,
    config: Object.freeze(publicConfig),
    userId: effectiveUserId,
    isAdmin,
    locale: effectiveLocale,
    approvedPermissions: Object.freeze([...plugin.approvedPermissions]),
    logger: {
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    async getSecret(key: string) {
      if (!secretKeys.has(key)) return null;
      const val = rawConfig[key];
      return typeof val === "string" ? val : null;
    },
    storage: createPluginStorageApi(db, pluginId, effectiveUserId, approvedSet),
    data: createPluginDataApi(db, effectiveUserId, approvedSet, effectiveLocale),
    tmdb: createPluginTmdbApi(approvedSet),
    auth: createPluginAuthApi({
      db,
      pluginId,
      userId: effectiveUserId,
      approvedPermissions: approvedSet,
      sessionTtlSeconds,
      userAgent: c.req.header("user-agent") ?? null,
      ipAddress: requestIp,
      acceptLanguage: c.req.header("accept-language") ?? null,
      onSessionIssued: (rawToken, expiresAt) => {
        pendingSessionCookie = `${sessionCookieName}=${rawToken}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${sessionCookieSecure ? "; Secure" : ""}`;
      },
    }),
    events: {
      async emit(type: CoreEventType, payload: Record<string, unknown>, targetUserId?: string) {
        if (!approvedSet.has("events.emit")) {
          throw new Error("Permission 'events.emit' not approved for this plugin");
        }
        const rawType = String(type ?? "plugin.event");
        if (rawType !== "plugin.event" && !rawType.startsWith(`plugin.${pluginId}.`)) {
          throw new Error(
            `Plugins may only emit 'plugin.event' or 'plugin.${pluginId}.*' events (got '${rawType}')`,
          );
        }
        if (targetUserId && !isAdmin && targetUserId !== effectiveUserId) {
          throw new Error("Plugins cannot emit events targeting another user");
        }
        realtimeHub.publish({
          type: rawType as RealtimeEventType,
          userId: targetUserId ?? effectiveUserId,
          payload: { ...payload, pluginId },
        });
      },
    },
    async fetch(url: string, init?: RequestInit) {
      if (!approvedSet.has("network.fetch")) {
        throw new Error("Permission 'network.fetch' not approved for this plugin");
      }
      const safeUrl = assertSafePluginFetchUrl(url, manifest.allowedDomains);
      return fetch(safeUrl.toString(), {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(PLUGIN_ROUTE_TIMEOUT_MS),
      });
    },
  };

  const req: PluginRouteRequest = {
    method,
    path: subPath,
    params: routeParams,
    query: queryObj,
    headers: extractSanitizedPluginHeaders(c.req.raw.headers, approvedSet.has("auth.session")),
    body: parsedBody,
  };

  try {
    // Verify file exists inside plugin bundle before importing
    await readFile(handlerPath);
    const modUrl = `${pathToFileURL(handlerPath).href}?v=${plugin.updatedAt.getTime()}`;
    const mod = (await import(modUrl)) as {
      default?: PluginRouteHandler | { handler?: PluginRouteHandler };
      handler?: PluginRouteHandler;
    };
    const handlerFn: PluginRouteHandler | undefined =
      typeof mod.handler === "function"
        ? mod.handler
        : typeof mod.default === "function"
          ? mod.default
          : typeof mod.default?.handler === "function"
            ? mod.default.handler
            : undefined;

    if (!handlerFn) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Plugin route module must export a default or named 'handler' function",
            requestId,
          },
        },
        500,
      );
    }

    const result = await Promise.race<PluginRouteResponse>([
      Promise.resolve(handlerFn(req, ctx)),
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error("Plugin route handler timed out")),
          PLUGIN_ROUTE_TIMEOUT_MS,
        );
      }),
    ]);

    const status = result?.status ?? 200;
    const extraHeaders = result?.headers ?? {};
    const safeHeaders: Record<string, string> = {
      "x-content-type-options": "nosniff",
    };
    for (const [k, v] of Object.entries(extraHeaders)) {
      const lk = k.toLowerCase();
      if (lk === "set-cookie" || lk === "access-control-allow-origin") continue;
      safeHeaders[lk] = String(v);
    }

    let bodyStr: string;
    if (typeof result?.body === "string") {
      bodyStr = result.body;
      safeHeaders["content-type"] =
        result.contentType ?? safeHeaders["content-type"] ?? "text/plain; charset=utf-8";
    } else {
      bodyStr = JSON.stringify(result?.body ?? {});
      safeHeaders["content-type"] =
        result.contentType ?? safeHeaders["content-type"] ?? "application/json; charset=utf-8";
    }

    if (Buffer.byteLength(bodyStr, "utf8") > MAX_PLUGIN_RESPONSE_BYTES) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR",
            message: "Plugin response exceeded 2 MiB limit",
            requestId,
          },
        },
        500,
      );
    }

    const responseHeaders = new Headers(safeHeaders);
    if (pendingSessionCookie) {
      responseHeaders.append("set-cookie", pendingSessionCookie);
      responseHeaders.set("cache-control", "no-store");
    }

    return new Response(bodyStr, { status, headers: responseHeaders });
  } catch (err) {
    const internalMessage = err instanceof Error ? err.message : "Plugin route execution failed";
    const message = internalMessage.includes("not approved")
      ? internalMessage
      : "Plugin route execution failed";
    const status = message.includes("not approved") ? 403 : 500;
    return c.json(
      {
        error: {
          code: status === 403 ? "FORBIDDEN" : "INTERNAL_ERROR",
          message,
          requestId,
        },
      },
      status,
    );
  }
}
