import { PLUGIN_SDK_VERSION } from "@oryven/plugin-sdk";
import { describe, expect, it } from "vitest";
import {
  createPluginZipArchive,
  extractPluginManifestFromZip,
  fetchGitHubPluginManifest,
  parseGitHubRepoUrl,
} from "../modules/plugins/installer.ts";

const SAMPLE_MANIFEST = {
  id: "oryven-plugin-sample",
  name: "Sample External Plugin",
  description: "Standalone external plugin installed from GitHub or ZIP.",
  version: "1.2.0",
  author: { name: "Community Author" },
  oryvenVersion: { min: "0.1.0" },
  sdkVersion: PLUGIN_SDK_VERSION,
  permissions: ["media.read", "ui.register"],
  uiExtensions: [
    {
      id: "sample-page",
      point: "navigation.item",
      title: "Sample Workspace",
      description: "Autonomous plugin page.",
    },
  ],
};

describe("Plugin GitHub & ZIP installer (#16)", () => {
  it("parses valid GitHub URLs and blocks non-GitHub / SSRF URLs", () => {
    expect(parseGitHubRepoUrl("https://github.com/imLolloTv/oryven-plugin-sample.git")).toEqual({
      owner: "imLolloTv",
      repo: "oryven-plugin-sample",
      normalizedUrl: "https://github.com/imLolloTv/oryven-plugin-sample",
    });

    expect(() => parseGitHubRepoUrl("http://127.0.0.1:8080/owner/repo")).toThrow(/github\.com/i);
    expect(() => parseGitHubRepoUrl("https://evil.example.com/owner/repo")).toThrow(/github\.com/i);
    expect(() => parseGitHubRepoUrl("https://github.com/only-owner")).toThrow(/valid GitHub/i);
  });

  it("fetches and validates oryven-plugin.json from GitHub raw URL", async () => {
    const requestedUrls: string[] = [];
    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith("/main/oryven-plugin.json")) {
        return new Response(JSON.stringify(SAMPLE_MANIFEST), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const result = await fetchGitHubPluginManifest(
      "https://github.com/imLolloTv/oryven-plugin-sample",
      undefined,
      mockFetch,
    );

    expect(result.manifest.id).toBe("oryven-plugin-sample");
    expect(result.resolvedRef).toBe("main");
    expect(requestedUrls[0]).toBe(
      "https://raw.githubusercontent.com/imLolloTv/oryven-plugin-sample/main/oryven-plugin.json",
    );
  });

  it("extracts and validates plugin manifests from root or GitHub-nested ZIP archives", () => {
    const rootZip = createPluginZipArchive({
      "oryven-plugin.json": JSON.stringify(SAMPLE_MANIFEST),
      "README.md": "# Sample",
    });
    expect(extractPluginManifestFromZip(rootZip).id).toBe("oryven-plugin-sample");

    const nestedZip = createPluginZipArchive({
      "oryven-plugin-sample-main/oryven-plugin.json": JSON.stringify(SAMPLE_MANIFEST),
    });
    expect(extractPluginManifestFromZip(nestedZip).version).toBe("1.2.0");
  });

  it("rejects ZIP archives with unsafe path traversal or missing manifest", () => {
    const unsafeZip = createPluginZipArchive({
      "../evil/oryven-plugin.json": JSON.stringify(SAMPLE_MANIFEST),
    });
    expect(() => extractPluginManifestFromZip(unsafeZip)).toThrow(/Unsafe archive path/i);

    const missingZip = createPluginZipArchive({
      "README.md": "no manifest here",
    });
    expect(() => extractPluginManifestFromZip(missingZip)).toThrow(/oryven-plugin\.json/i);
  });
});
