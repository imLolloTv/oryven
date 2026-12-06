import { z } from "zod";

export const userRoleSchema = z.enum(["ADMIN", "USER"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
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
    displayName: z.string().trim().min(1).max(128).nullable().optional(),
    avatarUrl: z.string().url().max(2048).nullable().optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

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
