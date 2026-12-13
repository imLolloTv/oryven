import { describe, expect, it } from "vitest";
import { buildPluginScaffoldFiles } from "./index.ts";

describe("create-oryven-plugin CLI scaffold (#3)", () => {
  it("generates a valid oryven-plugin.json manifest, package.json, entrypoint, and README", () => {
    const files = buildPluginScaffoldFiles({
      id: "oryven-plugin-demo",
      name: "Demo Importer",
      author: "Oryven",
    });

    expect(Object.keys(files).sort()).toEqual([
      "README.md",
      "oryven-plugin.json",
      "package.json",
      "src/index.ts",
    ]);

    const manifest = JSON.parse(files["oryven-plugin.json"] ?? "{}") as {
      id: string;
      sdkVersion: string;
      permissions: string[];
    };
    expect(manifest.id).toBe("oryven-plugin-demo");
    expect(manifest.sdkVersion).toBe("^1.0.0");
    expect(manifest.permissions).toContain("library:read");
  });
});
