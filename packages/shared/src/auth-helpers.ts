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

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "OWNER" || role === "ADMIN";
}
