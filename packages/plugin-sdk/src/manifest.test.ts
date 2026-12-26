import { describe, expect, it } from "vitest";
import {
  PluginManifestValidationError,
  resolveLocalizedPluginManifest,
  validateLanguagePackDictionary,
  validatePluginManifest,
} from "./manifest.ts";

describe("validatePluginManifest error formatting (#244)", () => {
  const baseManifest = {
    id: "test-plugin",
    name: "Test Plugin",
    version: "1.0.0",
    description: "Test plugin description",
    author: { name: "Test Author" },
    oryvenVersion: { min: "1.0.0" },
    sdkVersion: "0.2.0",
    permissions: [],
  };

  it("reports unsupported uiExtensions[0].point concisely without raw Zod JSON", () => {
    try {
      validatePluginManifest({
        ...baseManifest,
        uiExtensions: [
          {
            id: "ext-1",
            point: "media.unknownSlot",
            title: "Bad Slot",
            entryPath: "ui/index.html",
          },
        ],
      });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(PluginManifestValidationError);
      const valErr = err as PluginManifestValidationError;
      expect(valErr.message).toContain('Unsupported extension point "media.unknownSlot"');
      expect(valErr.message).toContain("uiExtensions[0].point");
      expect(valErr.message).not.toContain('"code":');
      expect(valErr.issues.length).toBeGreaterThan(0);
      expect(valErr.issues[0]?.path).toBe("uiExtensions[0].point");
    }
  });

  it("reports missing required fields and unsupported permissions clearly", () => {
    try {
      validatePluginManifest({
        id: "test-plugin",
        version: "1.0.0",
        description: "Test plugin description",
        author: { name: "Test Author" },
        oryvenVersion: { min: "1.0.0" },
        sdkVersion: "0.2.0",
        permissions: ["bogus.perm"],
      });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(PluginManifestValidationError);
      const valErr = err as PluginManifestValidationError;
      expect(valErr.message).toContain('Missing required field "name"');
      expect(valErr.message).toContain('Unsupported permission "bogus.perm" at permissions[0]');
      expect(valErr.issues).toHaveLength(2);
    }
  });

  it("resolves localized manifest display strings with base-language fallback (#233)", () => {
    const manifest = validatePluginManifest({
      ...baseManifest,
      uiExtensions: [
        {
          id: "ext-main",
          point: "settings.page",
          title: "English Title",
          entryPath: "ui/index.html",
        },
      ],
      locales: {
        it: {
          name: "Plugin di Test",
          description: "Descrizione italiana",
          uiExtensions: { "ext-main": "Titolo Italiano" },
        },
      },
    });
    const localized = resolveLocalizedPluginManifest(manifest, "it-IT");
    expect(localized.name).toBe("Plugin di Test");
    expect(localized.description).toBe("Descrizione italiana");
    expect(localized.uiExtensions[0]?.title).toBe("Titolo Italiano");

    const fallback = resolveLocalizedPluginManifest(manifest, "de");
    expect(fallback.name).toBe("Test Plugin");
  });

  it("validates language pack manifest declarations and placeholder parity (#254)", () => {
    const manifest = validatePluginManifest({
      ...baseManifest,
      languagePacks: [
        {
          code: "fr",
          name: "French",
          nativeName: "Français",
          filePath: "locales/fr.json",
          reviewed: false,
          provider: "deepl",
        },
      ],
    });
    expect(manifest.languagePacks).toHaveLength(1);
    expect(manifest.languagePacks?.[0]?.code).toBe("fr");

    const canonical = {
      greeting: "Hello {{name}}",
      count: "{{count}} items",
      unused: "Extra",
    };
    const report = validateLanguagePackDictionary(
      {
        greeting: "Bonjour {{name}}",
        count: "Items senza placeholder",
        staleKey: "Old",
      },
      canonical,
    );
    expect(report.valid).toBe(false);
    expect(report.translatedKeys).toBe(1);
    expect(report.missingKeys).toEqual(["unused"]);
    expect(report.extraKeys).toEqual(["staleKey"]);
    expect(report.placeholderMismatches).toHaveLength(1);
    expect(report.placeholderMismatches[0]?.key).toBe("count");
  });
});
