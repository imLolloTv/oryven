import { describe, expect, it } from "vitest";
import {
  compareSemver,
  isBreakingUpgrade,
  isWithinMaintenanceWindow,
  parseSemver,
} from "../service.ts";

describe("Core update checker & SemVer logic (#140)", () => {
  it("parses and compares SemVer including prereleases", () => {
    expect(parseSemver("v1.0.0-rc.1")).toEqual({
      major: 1,
      minor: 0,
      patch: 0,
      prerelease: "rc.1",
    });
    expect(compareSemver("1.0.0", "1.0.0-rc.1")).toBeGreaterThan(0);
    expect(compareSemver("1.1.0", "1.0.9")).toBeGreaterThan(0);
    expect(compareSemver("2.0.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareSemver("1.0.0", "1.0.0")).toBe(0);
    expect(compareSemver("0.9.0", "1.0.0")).toBeLessThan(0);
  });

  it("detects breaking upgrades via major bump or release notes", () => {
    expect(isBreakingUpgrade("1.2.0", "2.0.0", "")).toBe(true);
    expect(isBreakingUpgrade("1.2.0", "1.3.0", "")).toBe(false);
    expect(isBreakingUpgrade("1.2.0", "1.3.0", "### Breaking Changes\n- Removed legacy API")).toBe(
      true,
    );
    expect(isBreakingUpgrade("1.2.0", "1.2.1", "BREAKING CHANGE: env var renamed")).toBe(true);
  });

  it("evaluates UTC maintenance windows including overnight wrap", () => {
    expect(isWithinMaintenanceWindow(3, 3, 5)).toBe(true);
    expect(isWithinMaintenanceWindow(4, 3, 5)).toBe(true);
    expect(isWithinMaintenanceWindow(5, 3, 5)).toBe(false);
    expect(isWithinMaintenanceWindow(23, 22, 2)).toBe(true);
    expect(isWithinMaintenanceWindow(1, 22, 2)).toBe(true);
    expect(isWithinMaintenanceWindow(3, 22, 2)).toBe(false);
  });
});
