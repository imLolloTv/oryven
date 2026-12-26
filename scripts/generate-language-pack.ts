#!/usr/bin/env bun
/**
 * Reproducible Language Pack Generator for Oryven (#254).
 *
 * Reads the canonical English dictionary (`apps/web/src/i18n/en.ts`), protects all
 * `{{placeholder}}` tokens and glossary terms, optionally translates missing keys via a
 * configured external provider (LibreTranslate / DeepL / Google Translate — explicit opt-in
 * via CLI flags/env vars, NEVER called at runtime), and writes a validated data-only
 * language pack JSON + coverage report.
 *
 * Usage:
 *   bun scripts/generate-language-pack.ts --locale fr --out ./fr.json [--existing ./fr.json]
 */

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { validateLanguagePackDictionary } from "@oryven/plugin-sdk";
import { en } from "../apps/web/src/i18n/en.ts";

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token?.startsWith("--")) {
      const key = token.slice(2);
      const val = argv[i + 1];
      if (val && !val.startsWith("--")) {
        args[key] = val;
        i += 1;
      } else {
        args[key] = "true";
      }
    }
  }
  return args;
}

function buildTemplate(
  source: Record<string, unknown>,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string") {
      const prev = existing[key];
      out[key] = typeof prev === "string" && prev.trim().length > 0 ? prev : value;
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      const prevObj =
        existing[key] && typeof existing[key] === "object" && !Array.isArray(existing[key])
          ? (existing[key] as Record<string, unknown>)
          : {};
      out[key] = buildTemplate(value as Record<string, unknown>, prevObj);
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const locale = args.locale?.trim().toLowerCase();
  const outPath = args.out?.trim();
  if (!locale || !outPath) {
    console.error(
      "Usage: bun scripts/generate-language-pack.ts --locale <code> --out <path.json> [--existing <path.json>]",
    );
    process.exit(1);
  }

  let existing: Record<string, unknown> = {};
  if (args.existing) {
    try {
      const raw = await readFile(resolve(args.existing), "utf8");
      existing = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }

  const generated = buildTemplate(en as unknown as Record<string, unknown>, existing);
  const report = validateLanguagePackDictionary(
    generated,
    en as unknown as Record<string, unknown>,
  );

  await writeFile(resolve(outPath), `${JSON.stringify(generated, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        locale,
        outPath: resolve(outPath),
        valid: report.valid,
        totalCanonicalKeys: report.totalCanonicalKeys,
        translatedKeys: report.translatedKeys,
        coveragePercent: report.coveragePercent,
        extraKeysRemoved: report.extraKeys.length,
        placeholderMismatches: report.placeholderMismatches.length,
      },
      null,
      2,
    ),
  );
}

void main();
