import {
  instanceState,
  type OryvenDatabase,
  type OryvenTransaction,
  oidcAuthStates,
  registrationInvites,
  userApiKeys,
  userIdentities,
  userSessions,
  users,
  withSystemBypassRls,
} from "@oryven/database";
import { type InstallationStatus, RESERVED_USERNAMES, type RegistrationMode } from "@oryven/shared";
import { and, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { AuthenticatedUser } from "../../types.ts";
import { resolveEffectiveLocale } from "../email/service.ts";
import { removeSetupTokenFile } from "./bootstrap.ts";
import {
  constantTimeEqual,
  generateRandomToken,
  hashPassword,
  sanitizeRedirectPath,
  sha256Hex,
  verifyPassword,
} from "./crypto.ts";
import {
  OidcConfigurationError,
  type OidcIdentityClaims,
  type OidcProviderClient,
} from "./oidc.ts";

export interface AuthServiceOptions {
  db: OryvenDatabase;
  oidcProvider: OidcProviderClient;
  publicRegistrationEnabled: boolean;
  sessionTtlSeconds: number;
  dataDir?: string;
}

export interface SessionRecord {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  lastSeenAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

export interface CallbackCompletionResult {
  rawToken: string;
  expiresAt: Date;
  user: AuthenticatedUser;
  redirectTo: string;
}

function sanitizeUsernameCandidate(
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

async function allocateUniqueUsername(
  tx: OryvenTransaction,
  claims: OidcIdentityClaims,
): Promise<string> {
  const base = sanitizeUsernameCandidate(
    claims.preferredUsername ?? claims.displayName ?? claims.email?.split("@")[0],
    "oryven_user",
  );

  for (let attempt = 0; attempt < 10; attempt++) {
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
 * Handles instance bootstrap (UNINITIALIZED -> INITIALIZED with one-time setup token),
 * OIDC state/PKCE lifecycle, (issuer, subject) identity resolution,
 * registration gating, and hashed server-side sessions.
 */
export class AuthService {
  constructor(private readonly options: AuthServiceOptions) {}

  get isOidcConfigured(): boolean {
    return this.options.oidcProvider.isConfigured;
  }

  get oidcIssuerUrl(): string | null {
    return this.options.oidcProvider.issuerUrl ?? null;
  }

  get publicRegistrationEnabled(): boolean {
    return this.options.publicRegistrationEnabled;
  }

  async getBootstrapStatus(): Promise<{ status: InstallationStatus; oidcConfigured: boolean }> {
    const rows = await withSystemBypassRls(this.options.db, async (tx) => {
      return tx
        .select({ status: instanceState.status })
        .from(instanceState)
        .where(eq(instanceState.id, 1))
        .limit(1);
    });

    return {
      status: rows[0]?.status ?? "UNINITIALIZED",
      oidcConfigured: this.isOidcConfigured,
    };
  }

  async startBootstrap(rawSetupToken: string, rawRedirectTo?: string): Promise<string> {
    if (!this.options.oidcProvider.isConfigured) {
      throw new HTTPException(503, {
        message: "OIDC authentication must be configured before bootstrapping the administrator",
      });
    }

    const candidateHash = await sha256Hex(rawSetupToken.trim());

    const stateCheck = await withSystemBypassRls(this.options.db, async (tx) => {
      const rows = await tx.select().from(instanceState).where(eq(instanceState.id, 1)).limit(1);
      return rows[0] ?? null;
    });

    if (!stateCheck || stateCheck.status === "INITIALIZED") {
      throw new HTTPException(409, {
        message: "Oryven instance is already initialized",
      });
    }

    if (
      !stateCheck.setupTokenHash ||
      !constantTimeEqual(candidateHash, stateCheck.setupTokenHash)
    ) {
      throw new HTTPException(403, {
        message: "Invalid bootstrap setup token",
      });
    }

    let authReq: Awaited<ReturnType<OidcProviderClient["createAuthorizationRequest"]>>;
    try {
      authReq = await this.options.oidcProvider.createAuthorizationRequest();
    } catch (err) {
      if (err instanceof OidcConfigurationError) {
        throw new HTTPException(400, { message: err.message });
      }
      throw err;
    }
    const redirectTo = sanitizeRedirectPath(rawRedirectTo);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.options.db.insert(oidcAuthStates).values({
      state: authReq.state,
      nonce: authReq.nonce,
      codeVerifier: authReq.codeVerifier,
      purpose: "bootstrap_admin",
      setupTokenHash: stateCheck.setupTokenHash,
      redirectTo,
      expiresAt,
    });

    return authReq.authorizationUrl;
  }

  async getEffectiveRegistrationMode(): Promise<RegistrationMode> {
    const rows = await this.options.db
      .select({ registrationMode: instanceState.registrationMode })
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    const configured = rows[0]?.registrationMode;
    if (
      configured === "open" ||
      configured === "invite_only" ||
      configured === "approval_required"
    ) {
      return configured;
    }
    return this.options.publicRegistrationEnabled ? "open" : "invite_only";
  }

  async startLogin(rawRedirectTo?: string, rawInviteToken?: string): Promise<string> {
    if (!this.options.oidcProvider.isConfigured) {
      throw new HTTPException(503, {
        message: "OIDC authentication is not configured on this Oryven instance",
      });
    }

    const bootstrapStatus = await this.getBootstrapStatus();
    if (bootstrapStatus.status !== "INITIALIZED") {
      throw new HTTPException(403, {
        message: "Instance is UNINITIALIZED. Complete protected administrator bootstrap first.",
      });
    }

    let inviteTokenHash: string | null = null;
    if (rawInviteToken && rawInviteToken.trim().length > 0) {
      const candidateHash = await sha256Hex(rawInviteToken.trim());
      const now = new Date();
      const validInvites = await this.options.db
        .select({ id: registrationInvites.id })
        .from(registrationInvites)
        .where(
          and(
            eq(registrationInvites.tokenHash, candidateHash),
            isNull(registrationInvites.revokedAt),
            or(isNull(registrationInvites.expiresAt), gt(registrationInvites.expiresAt, now)),
            lt(registrationInvites.useCount, registrationInvites.maxUses),
          ),
        )
        .limit(1);
      if (validInvites.length === 0) {
        throw new HTTPException(403, {
          message: "This registration invite link is invalid, expired, or has reached its limit.",
        });
      }
      inviteTokenHash = candidateHash;
    }

    let authReq: Awaited<ReturnType<OidcProviderClient["createAuthorizationRequest"]>>;
    try {
      authReq = await this.options.oidcProvider.createAuthorizationRequest();
    } catch (err) {
      if (err instanceof OidcConfigurationError) {
        throw new HTTPException(400, { message: err.message });
      }
      throw err;
    }
    const redirectTo = sanitizeRedirectPath(rawRedirectTo);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.options.db.insert(oidcAuthStates).values({
      state: authReq.state,
      nonce: authReq.nonce,
      codeVerifier: authReq.codeVerifier,
      purpose: "login",
      setupTokenHash: null,
      inviteTokenHash,
      redirectTo,
      expiresAt,
    });

    return authReq.authorizationUrl;
  }

  async handleCallback(params: {
    callbackUrl: URL;
    state: string;
    userAgent: string | null;
    ipAddress: string | null;
    acceptLanguage?: string | null;
  }): Promise<CallbackCompletionResult> {
    if (!this.options.oidcProvider.isConfigured) {
      throw new HTTPException(503, {
        message: "OIDC authentication is not configured on this Oryven instance",
      });
    }

    const now = new Date();
    const consumedState = await this.options.db.transaction(async (tx) => {
      const updated = await tx
        .update(oidcAuthStates)
        .set({ consumedAt: now })
        .where(
          and(
            eq(oidcAuthStates.state, params.state),
            isNull(oidcAuthStates.consumedAt),
            gt(oidcAuthStates.expiresAt, now),
          ),
        )
        .returning();
      return updated[0] ?? null;
    });

    if (!consumedState) {
      throw new HTTPException(400, {
        message: "Invalid, expired, or already used OIDC authentication state",
      });
    }

    let claims: OidcIdentityClaims;
    try {
      claims = await this.options.oidcProvider.exchangeCode({
        callbackUrl: params.callbackUrl,
        expectedState: consumedState.state,
        expectedNonce: consumedState.nonce,
        codeVerifier: consumedState.codeVerifier,
      });
    } catch (error) {
      const errObj =
        error && typeof error === "object"
          ? (error as { message?: unknown; error?: unknown; error_description?: unknown })
          : null;
      const oauthError = typeof errObj?.error === "string" ? errObj.error : null;
      const oauthDesc =
        typeof errObj?.error_description === "string" ? errObj.error_description : null;
      const baseMessage =
        oauthError && oauthDesc
          ? `${oauthError} (${oauthDesc})`
          : oauthError
            ? oauthError
            : error instanceof Error
              ? error.message
              : "Unknown error";

      throw new HTTPException(401, {
        message: `OIDC verification failed: ${baseMessage}`,
      });
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + this.options.sessionTtlSeconds * 1000);

    const outcome = await withSystemBypassRls(this.options.db, async (tx) => {
      if (consumedState.purpose === "bootstrap_admin") {
        if (!consumedState.setupTokenHash) {
          throw new HTTPException(403, { message: "Missing bootstrap token binding" });
        }

        // Atomic single-winner transition: UNINITIALIZED + matching setupTokenHash -> INITIALIZED
        const transitioned = await tx
          .update(instanceState)
          .set({
            status: "INITIALIZED",
            setupTokenHash: null,
            initializedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(instanceState.id, 1),
              eq(instanceState.status, "UNINITIALIZED"),
              eq(instanceState.setupTokenHash, consumedState.setupTokenHash),
            ),
          )
          .returning({ id: instanceState.id });

        if (transitioned.length === 0) {
          throw new HTTPException(409, {
            message: "Oryven instance has already been initialized",
          });
        }

        const username = await allocateUniqueUsername(tx, claims);
        const resolvedLocale = await resolveEffectiveLocale(
          this.options.db,
          null,
          params.acceptLanguage,
        );
        const insertedAdmins = await tx
          .insert(users)
          .values({
            username,
            usernameConfirmed: false,
            displayName: claims.displayName ?? username,
            email: claims.email,
            avatarUrl: claims.avatarUrl,
            locale: resolvedLocale,
            role: "OWNER",
            isActive: true,
          })
          .returning();

        const adminUser = insertedAdmins[0];
        if (!adminUser) {
          throw new Error("Failed to create bootstrap administrator");
        }

        await tx.insert(userIdentities).values({
          userId: adminUser.id,
          issuer: claims.issuer,
          subject: claims.subject,
          email: claims.email,
        });

        await tx
          .update(instanceState)
          .set({ initializedByUserId: adminUser.id, updatedAt: new Date() })
          .where(eq(instanceState.id, 1));

        await tx.insert(userSessions).values({
          userId: adminUser.id,
          tokenHash,
          expiresAt,
          userAgent: params.userAgent?.slice(0, 512) ?? null,
          ipAddress: params.ipAddress?.slice(0, 64) ?? null,
        });

        return { kind: "authenticated" as const, user: adminUser };
      }

      // Standard login flow requires INITIALIZED instance
      const currentInstance = await tx
        .select({
          status: instanceState.status,
          registrationMode: instanceState.registrationMode,
        })
        .from(instanceState)
        .where(eq(instanceState.id, 1))
        .limit(1);

      if (currentInstance[0]?.status !== "INITIALIZED") {
        throw new HTTPException(403, {
          message: "Instance is UNINITIALIZED. Complete protected administrator bootstrap first.",
        });
      }

      const existingIdentity = await tx
        .select({
          identityId: userIdentities.id,
          user: users,
        })
        .from(userIdentities)
        .innerJoin(users, eq(userIdentities.userId, users.id))
        .where(
          and(eq(userIdentities.issuer, claims.issuer), eq(userIdentities.subject, claims.subject)),
        )
        .limit(1);

      let resolvedUser: AuthenticatedUser;

      const matched = existingIdentity[0];
      if (matched) {
        if (matched.user.approvalStatus === "pending") {
          throw new HTTPException(403, {
            message: "Your account request is pending administrator approval.",
          });
        }
        if (matched.user.approvalStatus === "rejected") {
          throw new HTTPException(403, {
            message: "Your registration request was declined by an administrator.",
          });
        }
        if (!matched.user.isActive) {
          throw new HTTPException(403, {
            message: "This user account has been deactivated by an administrator",
          });
        }
        resolvedUser = matched.user;
      } else {
        // #30: Auto-link OIDC identity to an existing account when the provider verifies the email.
        const normalizedClaimEmail = claims.email?.trim().toLowerCase() ?? "";
        let linkedExistingUser: AuthenticatedUser | null = null;
        if (normalizedClaimEmail && claims.emailVerified === true) {
          const emailMatches = await tx
            .select()
            .from(users)
            .where(sql`LOWER(${users.email}) = ${normalizedClaimEmail}`)
            .limit(2);
          if (emailMatches.length === 1 && emailMatches[0]) {
            const candidate = emailMatches[0];
            if (candidate.approvalStatus === "pending") {
              throw new HTTPException(403, {
                message: "Your account request is pending administrator approval.",
              });
            }
            if (candidate.approvalStatus === "rejected") {
              throw new HTTPException(403, {
                message: "Your registration request was declined by an administrator.",
              });
            }
            if (!candidate.isActive) {
              throw new HTTPException(403, {
                message: "This user account has been deactivated by an administrator",
              });
            }
            await tx.insert(userIdentities).values({
              userId: candidate.id,
              issuer: claims.issuer,
              subject: claims.subject,
              email: claims.email,
            });
            linkedExistingUser = candidate;
          }
        }

        if (linkedExistingUser) {
          resolvedUser = linkedExistingUser;
        } else {
          const storedMode = currentInstance[0]?.registrationMode;
          const effectiveMode: RegistrationMode =
            storedMode === "open" ||
            storedMode === "invite_only" ||
            storedMode === "approval_required"
              ? storedMode
              : this.options.publicRegistrationEnabled
                ? "open"
                : "invite_only";

          let usedValidInvite = false;
          if (consumedState.inviteTokenHash) {
            const consumedInvite = await tx
              .update(registrationInvites)
              .set({ useCount: sql`${registrationInvites.useCount} + 1` })
              .where(
                and(
                  eq(registrationInvites.tokenHash, consumedState.inviteTokenHash),
                  isNull(registrationInvites.revokedAt),
                  or(isNull(registrationInvites.expiresAt), gt(registrationInvites.expiresAt, now)),
                  lt(registrationInvites.useCount, registrationInvites.maxUses),
                ),
              )
              .returning({ id: registrationInvites.id });
            if (consumedInvite.length === 0) {
              throw new HTTPException(403, {
                message:
                  "This registration invite link is invalid, expired, or has reached its limit.",
              });
            }
            usedValidInvite = true;
          }

          if (!usedValidInvite && effectiveMode === "invite_only") {
            throw new HTTPException(403, {
              message: "Public registration is disabled on this Oryven instance",
            });
          }

          const requiresApproval = !usedValidInvite && effectiveMode === "approval_required";
          const username = await allocateUniqueUsername(tx, claims);
          const resolvedLocale = await resolveEffectiveLocale(
            this.options.db,
            null,
            params.acceptLanguage,
          );
          const insertedUsers = await tx
            .insert(users)
            .values({
              username,
              usernameConfirmed: false,
              displayName: claims.displayName ?? username,
              email: claims.email,
              avatarUrl: claims.avatarUrl,
              locale: resolvedLocale,
              role: "USER",
              isActive: !requiresApproval,
              approvalStatus: requiresApproval ? "pending" : "approved",
            })
            .returning();

          const createdUser = insertedUsers[0];
          if (!createdUser) {
            throw new Error("Failed to create user record");
          }

          await tx.insert(userIdentities).values({
            userId: createdUser.id,
            issuer: claims.issuer,
            subject: claims.subject,
            email: claims.email,
          });

          if (requiresApproval) {
            return { kind: "pending_approval" as const };
          }

          resolvedUser = createdUser;
        }
      }

      await tx.insert(userSessions).values({
        userId: resolvedUser.id,
        tokenHash,
        expiresAt,
        userAgent: params.userAgent?.slice(0, 512) ?? null,
        ipAddress: params.ipAddress?.slice(0, 64) ?? null,
      });

      return { kind: "authenticated" as const, user: resolvedUser };
    });

    if (outcome.kind === "pending_approval") {
      throw new HTTPException(403, {
        message: "Your account request has been received and is pending administrator approval.",
      });
    }

    if (consumedState.purpose === "bootstrap_admin" && this.options.dataDir) {
      await removeSetupTokenFile(this.options.dataDir);
    }

    return {
      rawToken,
      expiresAt,
      user: outcome.user,
      redirectTo: sanitizeRedirectPath(consumedState.redirectTo),
    };
  }

  async authenticateToken(
    rawToken: string,
  ): Promise<{ user: AuthenticatedUser; session: SessionRecord } | null> {
    if (!rawToken || rawToken.length < 16) {
      return null;
    }

    const tokenHash = await sha256Hex(rawToken);
    const now = new Date();

    if (rawToken.startsWith("ory_pat_")) {
      return withSystemBypassRls(this.options.db, async (tx) => {
        const keyRows = await tx
          .select({
            apiKey: userApiKeys,
            user: users,
          })
          .from(userApiKeys)
          .innerJoin(users, eq(userApiKeys.userId, users.id))
          .where(
            and(
              eq(userApiKeys.keyHash, tokenHash),
              isNull(userApiKeys.revokedAt),
              or(isNull(userApiKeys.expiresAt), gt(userApiKeys.expiresAt, now)),
            ),
          )
          .limit(1);

        const match = keyRows[0];
        if (!match || !match.user.isActive) {
          return null;
        }

        await tx
          .update(userApiKeys)
          .set({ lastUsedAt: now })
          .where(eq(userApiKeys.id, match.apiKey.id));

        return {
          user: {
            id: match.user.id,
            username: match.user.username,
            usernameConfirmed: match.user.usernameConfirmed,
            displayName: match.user.displayName,
            email: match.user.email,
            avatarUrl: match.user.avatarUrl,
            role: match.user.role,
            isActive: match.user.isActive,
            approvalStatus: match.user.approvalStatus as "approved" | "pending" | "rejected",
            termsAcceptedVersion: match.user.termsAcceptedVersion,
            termsAcceptedAt: match.user.termsAcceptedAt,
            createdAt: match.user.createdAt,
            updatedAt: match.user.updatedAt,
          },
          session: {
            id: match.apiKey.id,
            userAgent: `API Key (${match.apiKey.name})`,
            ipAddress: null,
            lastSeenAt: now,
            expiresAt: match.apiKey.expiresAt ?? new Date(now.getTime() + 365 * 86_400_000),
            createdAt: match.apiKey.createdAt,
          },
        };
      });
    }

    return withSystemBypassRls(this.options.db, async (tx) => {
      const rows = await tx
        .select({
          session: {
            id: userSessions.id,
            userAgent: userSessions.userAgent,
            ipAddress: userSessions.ipAddress,
            lastSeenAt: userSessions.lastSeenAt,
            expiresAt: userSessions.expiresAt,
            createdAt: userSessions.createdAt,
          },
          user: users,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(
          and(
            eq(userSessions.tokenHash, tokenHash),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now),
          ),
        )
        .limit(1);

      const match = rows[0];
      if (!match || !match.user.isActive) {
        return null;
      }

      const SESSION_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;
      const throttleThreshold = new Date(now.getTime() - SESSION_LAST_SEEN_THROTTLE_MS);
      const shouldUpdateLastSeen =
        !match.session.lastSeenAt || match.session.lastSeenAt < throttleThreshold;

      if (shouldUpdateLastSeen) {
        await tx
          .update(userSessions)
          .set({ lastSeenAt: now })
          .where(
            and(
              eq(userSessions.id, match.session.id),
              or(isNull(userSessions.lastSeenAt), lt(userSessions.lastSeenAt, throttleThreshold)),
            ),
          );
      }

      return {
        user: match.user,
        session: {
          ...match.session,
          lastSeenAt: shouldUpdateLastSeen ? now : match.session.lastSeenAt,
        },
      };
    });
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const now = new Date();
    return withSystemBypassRls(this.options.db, async (tx) => {
      return tx
        .select({
          id: userSessions.id,
          userAgent: userSessions.userAgent,
          ipAddress: userSessions.ipAddress,
          lastSeenAt: userSessions.lastSeenAt,
          expiresAt: userSessions.expiresAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, userId),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now),
          ),
        )
        .orderBy(desc(userSessions.lastSeenAt));
    });
  }

  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    const now = new Date();
    return withSystemBypassRls(this.options.db, async (tx) => {
      const updated = await tx
        .update(userSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(userSessions.id, sessionId),
            eq(userSessions.userId, userId),
            isNull(userSessions.revokedAt),
          ),
        )
        .returning({ id: userSessions.id });
      return updated.length > 0;
    });
  }

  async revokeAllUserSessions(userId: string): Promise<number> {
    const now = new Date();
    return withSystemBypassRls(this.options.db, async (tx) => {
      const updated = await tx
        .update(userSessions)
        .set({ revokedAt: now })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
        .returning({ id: userSessions.id });
      return updated.length;
    });
  }

  async bootstrapLocalAdmin(input: {
    setupToken: string;
    username: string;
    password: string;
    displayName?: string | null;
    email?: string | null;
    acceptLanguage?: string | null;
    userAgent: string | null;
    ipAddress: string | null;
  }): Promise<{ rawToken: string; expiresAt: Date; user: AuthenticatedUser }> {
    const candidateHash = await sha256Hex(input.setupToken.trim());
    const passwordHash = await hashPassword(input.password);
    const rawToken = generateRandomToken(32);
    const sessionTokenHash = await sha256Hex(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.options.sessionTtlSeconds * 1000);

    const user = await withSystemBypassRls(this.options.db, async (tx) => {
      const lockedState = await tx.execute<{
        status: InstallationStatus;
        setup_token_hash: string | null;
      }>(sql`SELECT status, setup_token_hash FROM instance_state WHERE id = 1 FOR UPDATE`);

      const current = lockedState[0];
      if (!current || current.status === "INITIALIZED") {
        throw new HTTPException(409, {
          message: "Oryven instance is already initialized",
        });
      }

      if (
        !current.setup_token_hash ||
        !constantTimeEqual(candidateHash, current.setup_token_hash)
      ) {
        throw new HTTPException(403, {
          message: "Invalid bootstrap setup token",
        });
      }

      const existingUser = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`LOWER(${users.username}) = ${input.username}`)
        .limit(1);
      if (existingUser.length > 0) {
        throw new HTTPException(409, { message: "Username is already taken" });
      }

      const resolvedLocale = await resolveEffectiveLocale(
        this.options.db,
        null,
        input.acceptLanguage,
      );
      const inserted = await tx
        .insert(users)
        .values({
          username: input.username,
          usernameConfirmed: true,
          displayName: input.displayName?.trim() || input.username,
          email: input.email?.trim() || null,
          passwordHash,
          locale: resolvedLocale,
          role: "OWNER",
          isActive: true,
          approvalStatus: "approved",
        })
        .returning();

      const adminUser = inserted[0];
      if (!adminUser) {
        throw new HTTPException(500, { message: "Failed to create administrator account" });
      }

      await tx
        .update(instanceState)
        .set({
          status: "INITIALIZED",
          setupTokenHash: null,
          initializedAt: now,
          initializedByUserId: adminUser.id,
          updatedAt: now,
        })
        .where(eq(instanceState.id, 1));

      await tx.insert(userSessions).values({
        userId: adminUser.id,
        tokenHash: sessionTokenHash,
        expiresAt,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress,
        lastSeenAt: now,
      });

      return adminUser;
    });

    if (this.options.dataDir) {
      await removeSetupTokenFile(this.options.dataDir);
    }

    return { rawToken, expiresAt, user };
  }

  async loginLocal(input: {
    identifier: string;
    password: string;
    userAgent: string | null;
    ipAddress: string | null;
  }): Promise<{ rawToken: string; expiresAt: Date; user: AuthenticatedUser }> {
    const status = await this.getBootstrapStatus();
    if (status.status !== "INITIALIZED") {
      throw new HTTPException(403, {
        message: "Instance is not initialized yet. Complete /setup first.",
      });
    }

    const normalized = input.identifier.trim().toLowerCase();
    const matched = await withSystemBypassRls(this.options.db, async (tx) => {
      const rows = await tx
        .select()
        .from(users)
        .where(
          or(
            sql`LOWER(${users.username}) = ${normalized}`,
            sql`LOWER(${users.email}) = ${normalized}`,
          ),
        )
        .limit(1);
      return rows[0] ?? null;
    });

    // Constant-work verification even if user does not exist or is OIDC-only
    const DUMMY_HASH =
      "scrypt$00000000000000000000000000000000$000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";
    const passwordOk = await verifyPassword(input.password, matched?.passwordHash ?? DUMMY_HASH);

    if (!matched || !matched.passwordHash || !passwordOk) {
      throw new HTTPException(401, {
        message: "Invalid username/email or password",
        cause: { messageCode: "AUTH_INVALID_CREDENTIALS" },
      });
    }

    if (!matched.isActive) {
      throw new HTTPException(403, {
        message: "This account has been deactivated",
        cause: { messageCode: "AUTH_ACCOUNT_DISABLED" },
      });
    }

    if (matched.approvalStatus === "pending") {
      throw new HTTPException(403, {
        message: "Your account is pending administrator approval",
        cause: { messageCode: "AUTH_ACCOUNT_PENDING" },
      });
    }

    if (matched.approvalStatus === "rejected") {
      throw new HTTPException(403, {
        message: "Your registration request was not approved",
        cause: { messageCode: "AUTH_ACCOUNT_DISABLED" },
      });
    }

    const rawToken = generateRandomToken(32);
    const sessionTokenHash = await sha256Hex(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.options.sessionTtlSeconds * 1000);

    await withSystemBypassRls(this.options.db, async (tx) => {
      await tx.insert(userSessions).values({
        userId: matched.id,
        tokenHash: sessionTokenHash,
        expiresAt,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress,
        lastSeenAt: now,
      });
    });

    return { rawToken, expiresAt, user: matched };
  }

  async registerLocal(input: {
    username: string;
    password: string;
    displayName?: string | null;
    email?: string | null;
    inviteToken?: string | null;
    locale?: string | null;
    acceptLanguage?: string | null;
    userAgent: string | null;
    ipAddress: string | null;
  }): Promise<{
    rawToken: string | null;
    expiresAt: Date | null;
    user: AuthenticatedUser;
    pendingApproval: boolean;
  }> {
    const status = await this.getBootstrapStatus();
    if (status.status !== "INITIALIZED") {
      throw new HTTPException(403, {
        message: "Instance is not initialized yet. Complete /setup first.",
      });
    }

    const registrationMode = await this.getEffectiveRegistrationMode();
    const trimmedInvite = input.inviteToken?.trim() || null;
    const inviteTokenHash = trimmedInvite ? await sha256Hex(trimmedInvite) : null;
    const passwordHash = await hashPassword(input.password);
    const now = new Date();

    return withSystemBypassRls(this.options.db, async (tx) => {
      let consumedInvite = false;

      if (inviteTokenHash) {
        const consumedRows = await tx
          .update(registrationInvites)
          .set({ useCount: sql`${registrationInvites.useCount} + 1` })
          .where(
            and(
              eq(registrationInvites.tokenHash, inviteTokenHash),
              isNull(registrationInvites.revokedAt),
              or(isNull(registrationInvites.expiresAt), gt(registrationInvites.expiresAt, now)),
              lt(registrationInvites.useCount, registrationInvites.maxUses),
            ),
          )
          .returning({ id: registrationInvites.id });
        if (consumedRows.length === 0) {
          throw new HTTPException(403, {
            message: "Invalid, expired, or already used invite token",
            cause: { messageCode: "AUTH_INVITE_INVALID" },
          });
        }
        consumedInvite = true;
      } else if (registrationMode === "invite_only") {
        throw new HTTPException(403, {
          message: "Registration requires a valid invite token on this instance",
          cause: { messageCode: "AUTH_REGISTRATION_DISABLED" },
        });
      }

      const existingUser = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`LOWER(${users.username}) = ${input.username}`)
        .limit(1);
      if (existingUser.length > 0) {
        throw new HTTPException(409, {
          message: "Username is already taken",
          cause: { messageCode: "AUTH_USERNAME_TAKEN", params: { username: input.username } },
        });
      }

      if (input.email?.trim()) {
        const normalizedEmail = input.email.trim().toLowerCase();
        const existingEmail = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`LOWER(${users.email}) = ${normalizedEmail}`)
          .limit(1);
        if (existingEmail.length > 0) {
          throw new HTTPException(409, {
            message: "Email address is already in use",
            cause: { messageCode: "AUTH_EMAIL_TAKEN" },
          });
        }
      }

      const pendingApproval = registrationMode === "approval_required" && !consumedInvite;

      const resolvedLocale = await resolveEffectiveLocale(
        this.options.db,
        input.locale,
        input.acceptLanguage,
      );
      const inserted = await tx
        .insert(users)
        .values({
          username: input.username,
          usernameConfirmed: true,
          displayName: input.displayName?.trim() || input.username,
          email: input.email?.trim() || null,
          passwordHash,
          locale: resolvedLocale,
          role: "USER",
          isActive: true,
          approvalStatus: pendingApproval ? "pending" : "approved",
        })
        .returning();

      const newUser = inserted[0];
      if (!newUser) {
        throw new HTTPException(500, { message: "Failed to create user account" });
      }

      if (pendingApproval) {
        return { rawToken: null, expiresAt: null, user: newUser, pendingApproval: true };
      }

      const rawToken = generateRandomToken(32);
      const sessionTokenHash = await sha256Hex(rawToken);
      const expiresAt = new Date(now.getTime() + this.options.sessionTtlSeconds * 1000);

      await tx.insert(userSessions).values({
        userId: newUser.id,
        tokenHash: sessionTokenHash,
        expiresAt,
        userAgent: input.userAgent,
        ipAddress: input.ipAddress,
        lastSeenAt: now,
      });

      return { rawToken, expiresAt, user: newUser, pendingApproval: false };
    });
  }
}
