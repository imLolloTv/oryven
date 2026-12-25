import { describe, expect, it } from "vitest";
import { PluginManifestValidationError, validatePluginManifest } from "./manifest.ts";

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
});
