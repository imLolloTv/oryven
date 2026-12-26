import { normalizeUsername, updateProfileSchema, validateUsername } from "@oryven/shared";
import { describe, expect, it } from "vitest";

describe("Username normalization and validation rules", () => {
  it("normalizes case and trims whitespace", () => {
    expect(normalizeUsername("  Cinema_Fan99  ")).toBe("cinema_fan99");
  });

  it("accepts valid usernames", () => {
    for (const candidate of ["ada", "cine_phile", "film-buff-2026", "a1b"]) {
      const result = validateUsername(candidate);
      expect(result.valid).toBe(true);
    }
  });

  it("rejects too short, too long, invalid characters, consecutive separators, and reserved names", () => {
    expect(validateUsername("ab").valid).toBe(false);
    expect(validateUsername("a".repeat(33)).valid).toBe(false);
    expect(validateUsername("_leading").valid).toBe(false);
    expect(validateUsername("trailing-").valid).toBe(false);
    expect(validateUsername("bad space").valid).toBe(false);
    expect(validateUsername("bad__double").valid).toBe(false);
    expect(validateUsername("bad--double").valid).toBe(false);
    expect(validateUsername("admin").valid).toBe(false);
    expect(validateUsername("Settings").valid).toBe(false);
  });

  it("parses and normalizes username inside updateProfileSchema", () => {
    const parsed = updateProfileSchema.parse({
      username: "  Film_Lover ",
      displayName: "Film Lover",
      confirmUsername: true,
      termsAcceptedVersion: "2026-12-24",
    });
    expect(parsed.username).toBe("film_lover");
    expect(parsed.confirmUsername).toBe(true);
  });
});
