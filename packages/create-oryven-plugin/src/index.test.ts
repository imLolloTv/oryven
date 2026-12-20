import {
  findUnknownManifestFields,
  PLUGIN_SDK_VERSION,
  validatePluginManifest,
} from "@oryven/plugin-sdk";
import { describe, expect, it } from "vitest";
import { buildPluginScaffoldFiles } from "./index.ts";

describe("create-oryven-plugin CLI scaffold", () => {
  it("generates a manifest that passes validatePluginManifest with zero unknown fields and includes all referenced assets", () => {
    const files = buildPluginScaffoldFiles({
      id: "oryven-plugin-demo",
      name: "Demo Plugin",
      author: "Oryven",
    });

    expect(Object.keys(files).sort()).toEqual([
      "README.md",
      "oryven-plugin.json",
      "package.json",
      "ui/index.html",
    ]);

    const rawManifest = JSON.parse(files["oryven-plugin.json"] ?? "{}") as Record<string, unknown>;
    expect(findUnknownManifestFields(rawManifest)).toEqual([]);

    const validated = validatePluginManifest(rawManifest);
    expect(validated.id).toBe("oryven-plugin-demo");
    expect(validated.sdkVersion).toBe(PLUGIN_SDK_VERSION);
    expect(validated.sdkVersion).toBe("0.2.0");
    expect(validated.author).toEqual({ name: "Oryven" });
    expect(validated.oryvenVersion).toEqual({ min: "0.1.0" });
    expect(validated.permissions).toEqual(["library.read", "ui.register"]);

    // Every entryPath declared in uiExtensions must exist in the scaffolded files.
    for (const ext of validated.uiExtensions) {
      if (ext.entryPath) {
        expect(files[ext.entryPath]).toBeDefined();
      }
    }
  });
});
