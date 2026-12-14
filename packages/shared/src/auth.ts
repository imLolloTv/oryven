import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
export const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9_-]{1,30}[a-z0-9])$/;

export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "root",
  "system",
  "oryven",
  "api",
  "auth",
  "login",
  "logout",
  "setup",
  "onboarding",
  "settings",
  "profile",
  "discover",
  "library",
  "history",
  "movies",
  "movie",
  "tv",
  "shows",
  "collections",
  "statistics",
  "me",
  "null",
  "undefined",
  "support",
  "help",
]);

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(
  raw: string,
): { valid: true; normalized: string } | { valid: false; normalized: string; reason: string } {
  const normalized = normalizeUsername(raw);
  if (normalized.length < USERNAME_MIN_LENGTH) {
    return {
      valid: false,
      normalized,
      reason: `Username must be at least ${USERNAME_MIN_LENGTH} characters long.`,
    };
  }
  if (normalized.length > USERNAME_MAX_LENGTH) {
    return {
      valid: false,
      normalized,
      reason: `Username must be at most ${USERNAME_MAX_LENGTH} characters long.`,
    };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason:
        "Use only lowercase letters, numbers, underscores, or hyphens, starting and ending with a letter or number.",
    };
  }
  if (normalized.includes("--") || normalized.includes("__")) {
    return {
      valid: false,
      normalized,
      reason: "Username cannot contain consecutive hyphens or underscores.",
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: "This username is reserved and cannot be used.",
    };
  }
  return { valid: true, normalized };
}

export const usernameSchema = z
  .string()
  .transform(normalizeUsername)
  .superRefine((val, ctx) => {
    const check = validateUsername(val);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.reason,
      });
    }
  });

export const userRoleSchema = z.enum(["OWNER", "ADMIN", "USER"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export const registrationModeSchema = z.enum(["open", "invite_only", "approval_required"]);
export type RegistrationMode = z.infer<typeof registrationModeSchema>;

export const approvalStatusSchema = z.enum(["approved", "pending", "rejected"]);
export type ApprovalStatus = z.infer<typeof approvalStatusSchema>;

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  usernameConfirmed: z.boolean().default(true),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  locale: z.string().min(2).max(16).default("en"),
  role: userRoleSchema,
  isActive: z.boolean(),
  approvalStatus: approvalStatusSchema.default("approved"),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const updateProfileSchema = z
  .object({
    username: usernameSchema.optional(),
    confirmUsername: z.boolean().optional(),
    displayName: z.string().trim().min(1).max(128).nullable().optional(),
    avatarUrl: z.string().url().max(2048).nullable().optional(),
    locale: z.string().trim().min(2).max(16).optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const usernameAvailabilityQuerySchema = z.object({
  username: z.string().min(1).max(64),
});
export type UsernameAvailabilityQuery = z.infer<typeof usernameAvailabilityQuerySchema>;

export const usernameAvailabilityResponseSchema = z.object({
  available: z.boolean(),
  normalized: z.string(),
  reason: z.string().nullable(),
});
export type UsernameAvailabilityResponse = z.infer<typeof usernameAvailabilityResponseSchema>;

export const adminUpdateUserSchema = z
  .object({
    role: z.enum(["ADMIN", "USER"]).optional(),
    isActive: z.boolean().optional(),
    approvalStatus: approvalStatusSchema.optional(),
    displayName: z.string().trim().min(1).max(128).nullable().optional(),
  })
  .strict();
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export const adminUserListResponseSchema = z.object({
  items: z.array(userProfileSchema),
  pagination: paginationMetaSchema,
});
export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

export const sessionInfoSchema = z.object({
  id: z.string().uuid(),
  userAgent: z.string().nullable(),
  ipAddress: z.string().nullable(),
  lastSeenAt: z.string(),
  expiresAt: z.string(),
  createdAt: z.string(),
  isCurrent: z.boolean(),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

export const oidcProviderIdSchema = z.enum([
  "authentik",
  "authelia",
  "pocket_id",
  "keycloak",
  "google",
  "microsoft",
  "okta",
  "auth0",
  "zitadel",
  "github",
  "gitlab",
  "generic",
]);
export type OidcProviderId = z.infer<typeof oidcProviderIdSchema>;

export const oidcProviderBrandingSchema = z.object({
  id: oidcProviderIdSchema,
  displayName: z.string(),
});
export type OidcProviderBranding = z.infer<typeof oidcProviderBrandingSchema>;

export function detectOidcProviderBranding(
  issuerUrl?: string | null,
  explicitName?: string | null,
): OidcProviderBranding {
  const normalizedUrl = (issuerUrl ?? "").trim().toLowerCase();
  const normalizedName = (explicitName ?? "").trim();

  const matchers: Array<{ id: OidcProviderId; displayName: string; pattern: RegExp }> = [
    { id: "authentik", displayName: "Authentik", pattern: /authentik|\/application\/o\//i },
    { id: "authelia", displayName: "Authelia", pattern: /authelia/i },
    { id: "pocket_id", displayName: "Pocket ID", pattern: /pocket[-_.\s]?id/i },
    { id: "keycloak", displayName: "Keycloak", pattern: /keycloak|\/realms\//i },
    { id: "google", displayName: "Google", pattern: /accounts\.google\.com/i },
    {
      id: "microsoft",
      displayName: "Microsoft",
      pattern: /login\.microsoftonline\.com|sts\.windows\.net|microsoft/i,
    },
    {
      id: "okta",
      displayName: "Okta",
      pattern: /\.okta(?:preview|-emea)?\.com|\/oauth2\/default/i,
    },
    { id: "auth0", displayName: "Auth0", pattern: /\.auth0\.com/i },
    { id: "zitadel", displayName: "Zitadel", pattern: /zitadel/i },
    { id: "github", displayName: "GitHub", pattern: /github\.com/i },
    { id: "gitlab", displayName: "GitLab", pattern: /gitlab/i },
  ];

  const probe = `${normalizedUrl} ${normalizedName.toLowerCase()}`;
  for (const matcher of matchers) {
    if (matcher.pattern.test(probe)) {
      return {
        id: matcher.id,
        displayName: normalizedName || matcher.displayName,
      };
    }
  }

  return {
    id: "generic",
    displayName: normalizedName || "OIDC",
  };
}

export const authProvidersResponseSchema = z.object({
  oidcEnabled: z.boolean(),
  oidcProvider: oidcProviderBrandingSchema.nullable().optional(),
  localAuthEnabled: z.boolean().default(true),
  publicRegistrationEnabled: z.boolean(),
  registrationMode: registrationModeSchema.default("invite_only"),
  defaultLocale: z.string().default("en").optional(),
  loginPath: z.string(),
});
export type AuthProvidersResponse = z.infer<typeof authProvidersResponseSchema>;

export const adminRegistrationSettingsSchema = z.object({
  registrationMode: registrationModeSchema,
});
export type AdminRegistrationSettings = z.infer<typeof adminRegistrationSettingsSchema>;

export const createRegistrationInviteSchema = z
  .object({
    label: z.string().trim().max(128).nullable().optional(),
    maxUses: z.number().int().min(1).max(1000).default(1),
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
  })
  .strict();
export type CreateRegistrationInviteInput = z.input<typeof createRegistrationInviteSchema>;

export const registrationInviteSummarySchema = z.object({
  id: z.string().uuid(),
  label: z.string().nullable(),
  maxUses: z.number().int().positive(),
  useCount: z.number().int().nonnegative(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type RegistrationInviteSummary = z.infer<typeof registrationInviteSummarySchema>;

export const createdRegistrationInviteResponseSchema = z.object({
  invite: registrationInviteSummarySchema,
  token: z.string(),
  invitePath: z.string(),
});
export type CreatedRegistrationInviteResponse = z.infer<
  typeof createdRegistrationInviteResponseSchema
>;

export const registrationInviteListResponseSchema = z.object({
  items: z.array(registrationInviteSummarySchema),
});
export type RegistrationInviteListResponse = z.infer<typeof registrationInviteListResponseSchema>;

export const authMeResponseSchema = z.object({
  user: userProfileSchema,
  session: sessionInfoSchema,
});
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const sessionListResponseSchema = z.object({
  sessions: z.array(sessionInfoSchema),
});
export type SessionListResponse = z.infer<typeof sessionListResponseSchema>;

export const installationStatusSchema = z.enum(["UNINITIALIZED", "INITIALIZED"]);
export type InstallationStatus = z.infer<typeof installationStatusSchema>;

export const bootstrapStatusResponseSchema = z.object({
  status: installationStatusSchema,
  oidcConfigured: z.boolean(),
});
export type BootstrapStatusResponse = z.infer<typeof bootstrapStatusResponseSchema>;

export const bootstrapStartRequestSchema = z
  .object({
    setupToken: z.string().min(16).max(256),
    redirectTo: z.string().max(512).optional(),
  })
  .strict();
export type BootstrapStartRequest = z.infer<typeof bootstrapStartRequestSchema>;

export const bootstrapStartResponseSchema = z.object({
  authorizationUrl: z.string().url(),
});
export type BootstrapStartResponse = z.infer<typeof bootstrapStartResponseSchema>;

export const bootstrapLocalRequestSchema = z
  .object({
    setupToken: z.string().min(16).max(256),
    username: usernameSchema,
    password: z.string().min(8, "Password must be at least 8 characters long.").max(128),
    displayName: z.string().trim().min(1).max(128).nullable().optional(),
    email: z.string().trim().email().max(320).nullable().optional(),
  })
  .strict();
export type BootstrapLocalRequest = z.infer<typeof bootstrapLocalRequestSchema>;

export const localLoginRequestSchema = z
  .object({
    identifier: z.string().trim().min(1, "Username or email is required.").max(320),
    password: z.string().min(1, "Password is required.").max(128),
  })
  .strict();
export type LocalLoginRequest = z.infer<typeof localLoginRequestSchema>;

export const localRegisterRequestSchema = z
  .object({
    username: usernameSchema,
    password: z.string().min(8, "Password must be at least 8 characters long.").max(128),
    displayName: z.string().trim().min(1).max(128).nullable().optional(),
    email: z.string().trim().email().max(320).nullable().optional(),
    inviteToken: z.string().trim().max(256).nullable().optional(),
    locale: z.string().trim().max(16).nullable().optional(),
  })
  .strict();
export type LocalRegisterRequest = z.infer<typeof localRegisterRequestSchema>;

export const localAuthResponseSchema = z.object({
  user: userProfileSchema,
  pendingApproval: z.boolean().default(false),
});
export type LocalAuthResponse = z.infer<typeof localAuthResponseSchema>;
