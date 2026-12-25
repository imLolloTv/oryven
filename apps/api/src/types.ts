import type { UserRole } from "@oryven/shared";

export interface AuthenticatedUser {
  id: string;
  username: string;
  usernameConfirmed: boolean;
  displayName: string | null;
  email: string | null;
  avatarUrl: string | null;
  locale?: string;
  seasonalDecorationsEnabled?: boolean;
  role: UserRole;
  isActive: boolean;
  approvalStatus: string;
  termsAcceptedVersion?: string | null;
  termsAcceptedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthContext {
  user: AuthenticatedUser;
  sessionId: string;
}

export interface AppEnv {
  Variables: {
    requestId: string;
    auth?: AuthContext;
  };
}
