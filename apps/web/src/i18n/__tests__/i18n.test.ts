import { describe, expect, it } from "vitest";
import { LOCALE_DICTIONARIES } from "../dictionaries.ts";
import {
  detectBrowserLocale,
  formatLocalizedDuration,
} from "../I18nContext.tsx";

function flatten(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(out, flatten(v as Record<string, unknown>, key));
    } else if (typeof v === "string") {
      out[key] = v;
    }
  }
  return out;
}

function placeholders(str: string): string[] {
  return Array.from(new Set(str.match(/\{\{(\w+)\}\}/g) ?? [])).sort();
}

describe("i18n dictionaries & helpers (#21)", () => {
  it("keeps EN and IT dictionaries 100% aligned on keys, non-empty values, and placeholders", () => {
    const enFlat = flatten(LOCALE_DICTIONARIES.en as unknown as Record<string, unknown>);
    const itFlat = flatten(LOCALE_DICTIONARIES.it as unknown as Record<string, unknown>);

    expect(Object.keys(itFlat).sort()).toEqual(Object.keys(enFlat).sort());
    for (const [key, enVal] of Object.entries(enFlat)) {
      const itVal = itFlat[key] ?? "";
      expect(enVal.trim().length, `en.${key} must not be empty`).toBeGreaterThan(0);
      expect(itVal.trim().length, `it.${key} must not be empty`).toBeGreaterThan(0);
      expect(placeholders(itVal), `placeholder mismatch at ${key}`).toEqual(placeholders(enVal));
    }
  });

  it("detects browser locale with fallback to English", () => {
    expect(detectBrowserLocale(["it-IT", "en-US"])).toBe("it");
    expect(detectBrowserLocale(["fr-FR", "it"])).toBe("it");
    expect(detectBrowserLocale(["de-DE"])).toBe("en");
    expect(detectBrowserLocale([])).toBe("en");
  });

  it("formats durations cleanly across locales", () => {
    expect(formatLocalizedDuration(45, "en")).toBe("45m");
    expect(formatLocalizedDuration(120, "en")).toBe("2h");
    expect(formatLocalizedDuration(135, "it")).toBe("2h 15m");
  });
});
