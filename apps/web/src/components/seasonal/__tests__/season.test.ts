import { describe, expect, it } from "vitest";
import { getActiveSeason, parseSeasonalPreview } from "../season.ts";

describe("getActiveSeason", () => {
  it("returns christmas from Dec 1 to Dec 29", () => {
    expect(getActiveSeason(new Date(2026, 11, 1))).toBe("christmas");
    expect(getActiveSeason(new Date(2026, 11, 25))).toBe("christmas");
    expect(getActiveSeason(new Date(2026, 11, 29))).toBe("christmas");
  });

  it("returns new_year from Dec 30 to Jan 6", () => {
    expect(getActiveSeason(new Date(2026, 11, 30))).toBe("new_year");
    expect(getActiveSeason(new Date(2026, 11, 31))).toBe("new_year");
    expect(getActiveSeason(new Date(2027, 0, 1))).toBe("new_year");
    expect(getActiveSeason(new Date(2027, 0, 6))).toBe("new_year");
  });

  it("returns spring from Mar 20 to Apr 10", () => {
    expect(getActiveSeason(new Date(2026, 2, 20))).toBe("spring");
    expect(getActiveSeason(new Date(2026, 3, 1))).toBe("spring");
    expect(getActiveSeason(new Date(2026, 3, 10))).toBe("spring");
  });

  it("returns halloween from Oct 24 to Nov 2", () => {
    expect(getActiveSeason(new Date(2026, 9, 24))).toBe("halloween");
    expect(getActiveSeason(new Date(2026, 9, 31))).toBe("halloween");
    expect(getActiveSeason(new Date(2026, 10, 2))).toBe("halloween");
  });

  it("returns none outside seasonal windows", () => {
    expect(getActiveSeason(new Date(2026, 0, 7))).toBe("none");
    expect(getActiveSeason(new Date(2026, 2, 19))).toBe("none");
    expect(getActiveSeason(new Date(2026, 3, 11))).toBe("none");
    expect(getActiveSeason(new Date(2026, 6, 15))).toBe("none");
    expect(getActiveSeason(new Date(2026, 9, 23))).toBe("none");
    expect(getActiveSeason(new Date(2026, 10, 3))).toBe("none");
    expect(getActiveSeason(new Date(2026, 10, 30))).toBe("none");
  });
});

describe("parseSeasonalPreview", () => {
  it("parses valid seasonal preview names including hyphenated variants", () => {
    expect(parseSeasonalPreview("christmas")).toBe("christmas");
    expect(parseSeasonalPreview("new_year")).toBe("new_year");
    expect(parseSeasonalPreview("new-year")).toBe("new_year");
    expect(parseSeasonalPreview("Halloween")).toBe("halloween");
    expect(parseSeasonalPreview(" spring ")).toBe("spring");
  });

  it("returns null for unknown or empty values", () => {
    expect(parseSeasonalPreview("")).toBeNull();
    expect(parseSeasonalPreview("auto")).toBeNull();
    expect(parseSeasonalPreview("invalid")).toBeNull();
    expect(parseSeasonalPreview(null)).toBeNull();
  });
});
