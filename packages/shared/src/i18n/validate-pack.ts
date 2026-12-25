import { en } from "./en.ts";

function flattenCanonical(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(result, flattenCanonical(value as Record<string, unknown>, fullKey));
    } else if (typeof value === "string") {
      result[fullKey] = value;
    }
  }
  return result;
}

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{\{(\w+)\}\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

const CANONICAL_FLAT_EN = flattenCanonical(en as unknown as Record<string, unknown>);
const CANONICAL_PLACEHOLDERS = new Map<string, string>(
  Object.entries(CANONICAL_FLAT_EN).map(([k, v]) => [k, extractPlaceholders(v).join(",")]),
);

export type LanguagePackValidationResult =
  | { ok: true; dictionary: Record<string, unknown>; keyCount: number }
  | { ok: false; reason: string };

/**
 * Strictly validates a plugin language pack dictionary against Oryven's canonical `en` schema:
 * - Must be a non-empty plain JSON object
 * - Every leaf value must be a non-empty string
 * - Every key path must exist in the canonical `en` dictionary (no unknown/extra keys)
 * - Every translated string must preserve the exact `{{placeholder}}` set from `en`
 */
export function validateLanguagePackDictionary(raw: unknown): LanguagePackValidationResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "Language pack dictionary must be a JSON object" };
  }

  let keyCount = 0;

  function validateNode(
    node: Record<string, unknown>,
    prefix: string,
  ): { ok: true; clean: Record<string, unknown> } | { ok: false; reason: string } {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        return { ok: false, reason: `Forbidden key "${key}" in language pack` };
      }
      const fullKey = prefix ? `${prefix}.${key}` : key;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const sub = validateNode(value as Record<string, unknown>, fullKey);
        if (!sub.ok) return sub;
        if (Object.keys(sub.clean).length === 0) {
          return { ok: false, reason: `Empty section "${fullKey}" in language pack` };
        }
        clean[key] = sub.clean;
      } else if (typeof value === "string") {
        if (!(fullKey in CANONICAL_FLAT_EN)) {
          return { ok: false, reason: `Unknown translation key "${fullKey}"` };
        }
        if (value.trim().length === 0) {
          return { ok: false, reason: `Empty translation value for key "${fullKey}"` };
        }
        const expected = CANONICAL_PLACEHOLDERS.get(fullKey) ?? "";
        const actual = extractPlaceholders(value).join(",");
        if (expected !== actual) {
          return {
            ok: false,
            reason: `Placeholder mismatch at "${fullKey}": expected [${expected}], got [${actual}]`,
          };
        }
        clean[key] = value;
        keyCount += 1;
      } else {
        return {
          ok: false,
          reason: `Invalid non-string value at key "${fullKey}"`,
        };
      }
    }
    return { ok: true, clean };
  }

  const result = validateNode(raw as Record<string, unknown>, "");
  if (!result.ok) return result;
  if (keyCount === 0) {
    return { ok: false, reason: "Language pack dictionary cannot be empty" };
  }
  return { ok: true, dictionary: result.clean, keyCount };
}
