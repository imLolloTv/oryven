import { timingSafeEqual } from "node:crypto";

/**
 * Generates a cryptographically strong URL-safe random token.
 */
export function generateRandomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

/**
 * Computes lowercase SHA-256 hex digest using Web Crypto.
 */
export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Buffer.from(digest).toString("hex");
}

/**
 * Constant-time comparison of two equal-format strings (e.g. SHA-256 hex digests).
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Restricts post-login redirect targets to safe relative app paths (prevents open redirects).
 */
export function sanitizeRedirectPath(rawPath: string | undefined | null): string {
  if (!rawPath) {
    return "/";
  }
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }
  return trimmed;
}
