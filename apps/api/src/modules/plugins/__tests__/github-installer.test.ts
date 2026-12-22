import { describe, expect, it } from "vitest";
import {
  checkGitHubPluginUpdate,
  compareSemverVersions,
  createPluginZipArchive,
  exchangeGitHubOAuthCode,
  fetchGitHubPluginBundle,
  listGitHubRepositories,
  parsePluginChangelogMarkdown,
  refreshGitHubOAuthToken,
} from "../installer.ts";

const sampleManifest = {
  id: "oryven-ryot-importer",
  name: "Ryot Importer",
  version: "0.2.0",
  sdkVersion: "0.1.0",
  oryvenVersion: { min: "0.1.0" },
  description: "Imports watch history from Ryot",
  author: { name: "Oryven Community" },
  permissions: ["library.write", "ui.register"],
  uiExtensions: [
    {
      id: "ryot-import",
      point: "navigation.item",
      title: "Ryot Importer",
      assetPath: "ui/index.html",
    },
  ],
};

describe("GitHub private repo plugin installer & update checker", () => {
  it("compares stable and prerelease SemVer versions", () => {
    expect(compareSemverVersions("1.0.0", "1.0.0-rc.2")).toBeGreaterThan(0);
    expect(compareSemverVersions("1.0.0-rc.10", "1.0.0-rc.2")).toBeGreaterThan(0);
    expect(compareSemverVersions("1.0.0-alpha", "1.0.0-beta")).toBeLessThan(0);
  });
  it("downloads zipball and extracts manifest + UI assets with Bearer token for private repos", async () => {
    const zipBytes = createPluginZipArchive({
      "owner-oryven-ryot-importer-abc1234/oryven-plugin.json": JSON.stringify(sampleManifest),
      "owner-oryven-ryot-importer-abc1234/ui/index.html": "<html><body>Ryot UI</body></html>",
    });

    const seenAuthHeaders: Array<string | null> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      seenAuthHeaders.push(headers.get("Authorization"));

      if (url === "https://api.github.com/repos/owner/private-plugin") {
        return new Response(JSON.stringify({ default_branch: "main", private: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://api.github.com/repos/owner/private-plugin/commits/main") {
        return new Response(JSON.stringify({ sha: "abc1234567890abcdef" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://api.github.com/repos/owner/private-plugin/zipball/main") {
        return new Response(zipBytes, { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await fetchGitHubPluginBundle(
      "https://github.com/owner/private-plugin",
      undefined,
      {
        token: "gho_secret_oauth_token",
        fetchImpl: mockFetch,
      },
    );

    expect(result.isPrivate).toBe(true);
    expect(result.resolvedRef).toBe("main");
    expect(result.commitSha).toBe("abc1234567890abcdef");
    expect(result.manifest.id).toBe("oryven-ryot-importer");
    expect(result.files.has("ui/index.html")).toBe(true);
    expect(seenAuthHeaders.every((h) => h === "Bearer gho_secret_oauth_token")).toBe(true);
  });

  it("detects updates when remote version or commit SHA changes on public or private repos", async () => {
    const updatedManifest = { ...sampleManifest, version: "0.3.0" };
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/commits/main")) {
        return new Response(JSON.stringify({ sha: "newsha9999999999" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/contents/oryven-plugin.json")) {
        return new Response(JSON.stringify(updatedManifest), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const res = await checkGitHubPluginUpdate({
      repositoryUrl: "https://github.com/owner/private-plugin",
      ref: "main",
      currentVersion: "0.2.0",
      currentCommitSha: "oldsha1111111111",
      token: "gho_token",
      fetchImpl: mockFetch,
    });

    expect(res.error).toBeNull();
    expect(res.updateAvailable).toBe(true);
    expect(res.latestVersion).toBe("0.3.0");
    expect(res.latestCommitSha).toBe("newsha9999999999");
  });

  it("reports no update when version and commit SHA match", async () => {
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/commits/main")) {
        return new Response(JSON.stringify({ sha: "samesha1234567" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("raw.githubusercontent.com") && url.endsWith("oryven-plugin.json")) {
        return new Response(JSON.stringify(sampleManifest), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const res = await checkGitHubPluginUpdate({
      repositoryUrl: "https://github.com/owner/public-plugin",
      ref: "main",
      currentVersion: "0.2.0",
      currentCommitSha: "samesha1234567",
      fetchImpl: mockFetch,
    });

    expect(res.error).toBeNull();
    expect(res.updateAvailable).toBe(false);
    expect(res.latestVersion).toBe("0.2.0");
  });

  it("lists and filters authenticated user repositories including private ones", async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify([
          {
            id: 1,
            full_name: "alice/oryven-plugin-private",
            name: "oryven-plugin-private",
            owner: { login: "alice" },
            html_url: "https://github.com/alice/oryven-plugin-private",
            private: true,
            default_branch: "main",
            description: "Private importer",
            updated_at: "2026-12-13T10:00:00Z",
          },
          {
            id: 2,
            full_name: "alice/other-repo",
            name: "other-repo",
            owner: { login: "alice" },
            html_url: "https://github.com/alice/other-repo",
            private: false,
            default_branch: "main",
            description: "Unrelated",
            updated_at: "2026-12-12T10:00:00Z",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const filtered = await listGitHubRepositories("gho_token", {
      query: "oryven",
      fetchImpl: mockFetch,
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.private).toBe(true);
    expect(filtered[0]?.fullName).toBe("alice/oryven-plugin-private");
  });

  it("exchanges OAuth code and refreshes expiring OAuth tokens (#154)", async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          access_token: "gho_exchanged_123",
          refresh_token: "ghr_refresh_456",
          expires_in: 28800,
          refresh_token_expires_in: 15897600,
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      )) as unknown as typeof fetch;

    const token = await exchangeGitHubOAuthCode({
      clientId: "cid",
      clientSecret: "csec",
      code: "oauth_code",
      redirectUri: "https://oryven.example/api/v1/admin/plugins/github/oauth/callback",
      fetchImpl: mockFetch,
    });
    expect(token.accessToken).toBe("gho_exchanged_123");
    expect(token.refreshToken).toBe("ghr_refresh_456");
    expect(token.expiresIn).toBe(28800);

    const rotated = await refreshGitHubOAuthToken({
      clientId: "cid",
      clientSecret: "csec",
      refreshToken: "ghr_refresh_456",
      fetchImpl: mockFetch,
    });
    expect(rotated.accessToken).toBe("gho_exchanged_123");
    expect(rotated.refreshToken).toBe("ghr_refresh_456");
  });

  it("parses plugin CHANGELOG.md markdown into structured entries (#155)", () => {
    const entries = parsePluginChangelogMarkdown(
      "# Changelog\n\n## [1.2.0] - 2026-12-20\n- Added declarative UI\n\n## [1.1.0] - 2026-12-10\n- Initial release\n",
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      version: "1.2.0",
      date: "2026-12-20",
      notes: "- Added declarative UI",
    });
  });
});
