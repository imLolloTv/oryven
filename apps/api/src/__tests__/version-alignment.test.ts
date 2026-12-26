import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseApiEnv } from "@oryven/config";
import { describe, expect, it } from "vitest";

function readPkgVersion(relativeFromTest: string): string {
  const pkgPath = fileURLToPath(new URL(relativeFromTest, import.meta.url));
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string };
  return pkg.version ?? "";
}

describe("Core release version alignment", () => {
  it("keeps root package.json, app packages, and default APP_VERSION aligned to 1.2.0", () => {
    const rootVersion = readPkgVersion("../../../../package.json");
    expect(rootVersion).toBe("1.2.0");
    expect(readPkgVersion("../../package.json")).toBe(rootVersion);
    expect(readPkgVersion("../../../web/package.json")).toBe(rootVersion);
    expect(readPkgVersion("../../../worker/package.json")).toBe(rootVersion);

    const env = parseApiEnv({
      DATABASE_URL: "postgres://oryven_app:test@localhost:5432/oryven",
    });
    expect(env.APP_VERSION).toBe(rootVersion);
  });
});
