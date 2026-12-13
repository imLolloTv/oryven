import { isDateInFuture } from "@oryven/shared";
import { describe, expect, it } from "vitest";
import { normalizeLocaleCode, resolveTmdbLanguage } from "../localization.ts";

describe("isDateInFuture (#70)", () => {
  it("detects strictly future YYYY-MM-DD dates and handles unknown dates safely", () => {
    expect(isDateInFuture("2026-12-20", "2026-12-13")).toBe(true);
    expect(isDateInFuture("2026-12-13", "2026-12-13")).toBe(false);
    expect(isDateInFuture("2026-12-01", "2026-12-13")).toBe(false);
    expect(isDateInFuture(null, "2026-12-13")).toBe(false);
    expect(isDateInFuture(undefined, "2026-12-13")).toBe(false);
    expect(isDateInFuture("", "2026-12-13")).toBe(false);
    expect(isDateInFuture("TBA", "2026-12-13")).toBe(false);
  });
});

describe("TMDB language localization helpers (#71)", () => {
  it("normalizes user locale codes and maps TMDB language + image language params", () => {
    expect(normalizeLocaleCode("it-IT")).toBe("it");
    expect(normalizeLocaleCode("EN_US")).toBe("en");
    expect(normalizeLocaleCode(null)).toBe("en");

    expect(resolveTmdbLanguage("it")).toEqual({
      locale: "it",
      language: "it-IT",
      imageLanguage: "it,null,en",
    });
    expect(resolveTmdbLanguage("en")).toEqual({
      locale: "en",
      language: "en-US",
      imageLanguage: "en,null",
    });
  });
});
