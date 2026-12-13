import { describe, expect, it } from "vitest";
import {
  auditPluginManifestSecurity,
  isSdkVersionCompatible,
  ORYVEN_PLUGIN_SDK_VERSION,
} from "../compatibility.ts";

describe("Plugin SDK Compatibility & Security Audit (#3)", () => {
  it("evaluates caret, >=, exact, and wildcard SDK semver ranges", () => {
    expect(isSdkVersionCompatible("*", "1.0.0")).toBe(true);
    expect(isSdkVersionCompatible("^1.0.0", "1.2.3")).toBe(true);
    expect(isSdkVersionCompatible("^1.0.0", "2.0.0")).toBe(false);
    expect(isSdkVersionCompatible(">=1.0.0", "1.1.0")).toBe(true);
    expect(isSdkVersionCompatible(">=2.0.0", ORYVEN_PLUGIN_SDK_VERSION)).toBe(false);
    expect(isSdkVersionCompatible("1.0.0", "1.0.0")).toBe(true);
  });

  it("blocks path traversal entrypoints, unknown permissions, and incompatible SDK versions", () => {
    const unsafe = auditPluginManifestSecurity({
      id: "bad_plugin!",
      entrypoint: "../../etc/passwd",
      sdkVersion: "^2.0.0",
      permissions: ["shell:exec"],
    });
    expect(unsafe.safe).toBe(false);
    expect(unsafe.errors.length).toBeGreaterThanOrEqual(4);
  });

  it("approves valid manifests and flags elevated permission combinations as warnings", () => {
    const valid = auditPluginManifestSecurity({
      id: "oryven-plugin-sample",
      entrypoint: "dist/index.js",
      sdkVersion: "^1.0.0",
      permissions: ["library:write", "network:outbound"],
    });
    expect(valid.safe).toBe(true);
    expect(valid.errors).toEqual([]);
    expect(valid.warnings.length).toBe(1);
  });
});
