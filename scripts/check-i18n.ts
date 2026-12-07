import { LOCALE_DICTIONARIES } from "../apps/web/src/i18n/I18nContext.tsx";

function flattenDict(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(result, flattenDict(value as Record<string, unknown>, fullKey));
    } else if (typeof value === "string") {
      result[fullKey] = value;
    } else {
      throw new Error(`Invalid non-string translation value at key "${fullKey}"`);
    }
  }
  return result;
}

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{\{(\w+)\}\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

const baseLocale = "en";
const baseFlat = flattenDict(LOCALE_DICTIONARIES[baseLocale] as unknown as Record<string, unknown>);
const baseKeys = Object.keys(baseFlat).sort();

const issues: string[] = [];

for (const key of baseKeys) {
  if (baseFlat[key]?.trim().length === 0) {
    issues.push(`[${baseLocale}] Empty value for key "${key}"`);
  }
}

for (const [locale, dict] of Object.entries(LOCALE_DICTIONARIES)) {
  if (locale === baseLocale) continue;
  const flat = flattenDict(dict as unknown as Record<string, unknown>);
  const localeKeys = new Set(Object.keys(flat));

  for (const key of baseKeys) {
    if (!localeKeys.has(key)) {
      issues.push(`[${locale}] Missing key "${key}"`);
      continue;
    }
    const value = flat[key] ?? "";
    if (value.trim().length === 0) {
      issues.push(`[${locale}] Empty value for key "${key}"`);
      continue;
    }
    const expectedPlaceholders = extractPlaceholders(baseFlat[key] ?? "");
    const actualPlaceholders = extractPlaceholders(value);
    if (expectedPlaceholders.join(",") !== actualPlaceholders.join(",")) {
      issues.push(
        `[${locale}] Placeholder mismatch at "${key}": expected [${expectedPlaceholders.join(", ")}], got [${actualPlaceholders.join(", ")}]`,
      );
    }
  }

  for (const key of localeKeys) {
    if (!(key in baseFlat)) {
      issues.push(`[${locale}] Orphan key "${key}" not present in "${baseLocale}"`);
    }
  }
}

if (issues.length > 0) {
  console.error(`i18n check failed with ${issues.length} issue(s):`);
  for (const issue of issues) {
    console.error(`  - ${issue}`);
  }
  process.exit(1);
}

const checkedLocales = Object.keys(LOCALE_DICTIONARIES).join(", ");
console.log(`i18n check passed: ${baseKeys.length} keys verified across [${checkedLocales}].`);
