import { z } from "zod";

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

export const userRoleSchema = z.enum(["ADMIN", "USER"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  usernameConfirmed: z.boolean().default(true),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  role: userRoleSchema,
  isActive: z.boolean(),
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
    role: userRoleSchema.optional(),
    isActive: z.boolean().optional(),
    displayName: z.string().trim().min(1).max(128).nullable().optional(),
  })
  .strict();
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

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

export const authProvidersResponseSchema = z.object({
  oidcEnabled: z.boolean(),
  publicRegistrationEnabled: z.boolean(),
  loginPath: z.string(),
});
export type AuthProvidersResponse = z.infer<typeof authProvidersResponseSchema>;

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
