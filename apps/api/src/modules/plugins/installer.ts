import { deflateRawSync, inflateRawSync } from "node:zlib";
import {
  findUnknownManifestFields,
  type PluginManifest,
  type PluginUiNode,
  validatePluginManifest,
} from "@oryven/plugin-sdk";

const ZIP_LOCAL_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_DIR_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const MAX_PLUGIN_ZIP_ENTRY_BYTES = 10 * 1024 * 1024; // 10 MiB per file
const MAX_PLUGIN_ZIP_TOTAL_BYTES = 32 * 1024 * 1024; // 32 MiB total

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  normalizedUrl: string;
}

const GITHUB_SLUG_RE = /^[A-Za-z0-9._-]+$/;

/** Compares validated SemVer strings, including prerelease identifiers. */
export function compareSemverVersions(left: string, right: string): number {
  const parse = (version: string) => {
    const [core, prerelease] = version.split("-", 2);
    return {
      core: (core ?? "0.0.0").split(".").map(Number),
      prerelease: prerelease?.split(".") ?? null,
    };
  };
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    const delta = (a.core[index] ?? 0) - (b.core[index] ?? 0);
    if (delta !== 0) return Math.sign(delta);
  }
  if (!a.prerelease && !b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  const count = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < count; index += 1) {
    const aId = a.prerelease[index];
    const bId = b.prerelease[index];
    if (aId === undefined) return -1;
    if (bId === undefined) return 1;
    if (aId === bId) continue;
    const aNumber = /^\d+$/.test(aId) ? Number(aId) : null;
    const bNumber = /^\d+$/.test(bId) ? Number(bId) : null;
    if (aNumber !== null && bNumber !== null) return Math.sign(aNumber - bNumber);
    if (aNumber !== null) return -1;
    if (bNumber !== null) return 1;
    return aId < bId ? -1 : 1;
  }
  return 0;
}

/**
 * Strictly parses and validates a public GitHub repository URL (`https://github.com/owner/repo`)
 * to prevent SSRF when fetching remote plugin manifests.
 */
export function parseGitHubRepoUrl(rawUrl: string): ParsedGitHubRepo {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid repository URL. Expected https://github.com/<owner>/<repo>.");
  }

  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com") {
    throw new Error("Only https://github.com/<owner>/<repo> URLs are supported.");
  }

  const segments = parsed.pathname
    .replace(/\.git$/i, "")
    .split("/")
    .filter(Boolean);
  const owner = segments[0];
  const repo = segments[1];

  if (!owner || !repo || !GITHUB_SLUG_RE.test(owner) || !GITHUB_SLUG_RE.test(repo)) {
    throw new Error("Repository URL must specify a valid GitHub owner and repository name.");
  }

  return {
    owner,
    repo,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

export interface GitHubFetchOptions {
  token?: string | null;
  fetchImpl?: typeof fetch;
}

export interface GitHubPluginBundleResult {
  manifest: PluginManifest;
  unknownManifestFields: string[];
  files: Map<string, Uint8Array>;
  repo: ParsedGitHubRepo;
  resolvedRef: string;
  commitSha: string | null;
  isPrivate: boolean;
}

/**
 * Collects all local bundled file paths declared by a plugin manifest (server route handlers,
 * event handlers, HTML/JSON UI entries, declarative UI icons, and client scripts).
 */
function collectDeclarativeUiAssets(node: PluginUiNode, required: Set<string>): void {
  if (node.type === "button" && node.iconPath) {
    required.add(node.iconPath);
  }
  if ("children" in node) {
    for (const child of node.children) collectDeclarativeUiAssets(child, required);
  }
}

export function getRequiredManifestBundleFiles(manifest: PluginManifest): string[] {
  const required = new Set<string>();
  if (manifest.eventHandler) {
    required.add(manifest.eventHandler.replace(/^\/+/, ""));
  }
  for (const route of manifest.routes ?? []) {
    if (route.handler) {
      required.add(route.handler.replace(/^\/+/, ""));
    }
  }
  for (const ext of manifest.uiExtensions ?? []) {
    if (ext.entryPath) {
      required.add(ext.entryPath.replace(/^\/+/, ""));
    }
    if (ext.uiSchemaPath) {
      required.add(ext.uiSchemaPath.replace(/^\/+/, ""));
    }
    if (ext.declarativeUi) {
      collectDeclarativeUiAssets(ext.declarativeUi.root, required);
    }
  }
  for (const script of manifest.clientScripts ?? []) {
    if (script.entryPath) {
      required.add(script.entryPath.replace(/^\/+/, ""));
    }
    for (const asset of script.publicAssets ?? []) {
      required.add(asset.replace(/^\/+/, ""));
    }
  }
  for (const pack of manifest.languagePacks ?? []) {
    if (pack.filePath) {
      required.add(pack.filePath.replace(/^\/+/, ""));
    }
  }
  return Array.from(required);
}

/**
 * Verifies that every local entry file declared in the manifest exists in the extracted bundle.
 * Returns the list of missing relative file paths (empty when valid).
 */
export function validatePluginBundleAssets(
  manifest: PluginManifest,
  files: Map<string, Uint8Array>,
): string[] {
  const required = getRequiredManifestBundleFiles(manifest);
  const missing: string[] = [];
  for (const relPath of required) {
    if (!files.has(relPath)) {
      missing.push(relPath);
    }
  }
  return missing;
}

export interface PluginChangelogEntry {
  version: string;
  date?: string;
  notes: string;
}

export interface GitHubOAuthTokenResult {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number | null;
  refreshTokenExpiresIn: number | null;
}

export interface GitHubPluginUpdateCheckResult {
  updateAvailable: boolean;
  latestVersion: string | null;
  latestCommitSha: string | null;
  checkedAt: string;
  error: string | null;
  changelog?: PluginChangelogEntry[];
}

/**
 * Parses a standard Keep-a-Changelog Markdown file (`## [1.2.0] - 2026-12-20`)
 * into structured version entries (newest first).
 */
export function parsePluginChangelogMarkdown(raw: string): PluginChangelogEntry[] {
  const sections = raw.split(/^##\s+/m).slice(1);
  const entries: PluginChangelogEntry[] = [];
  for (const sec of sections.slice(0, 30)) {
    const lines = sec.split(/\r?\n/);
    const header = lines[0]?.trim() ?? "";
    const notes = lines.slice(1).join("\n").trim();
    const verMatch = /\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/.exec(header);
    if (!verMatch?.[1]) continue;
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(header);
    entries.push({
      version: verMatch[1],
      ...(dateMatch?.[1] ? { date: dateMatch[1] } : {}),
      notes,
    });
  }
  return entries;
}

/**
 * Extracts changelog entries from a plugin bundle's `CHANGELOG.md` (preferred)
 * or falls back to `manifest.changelog`.
 */
export function extractPluginChangelog(
  files: Map<string, Uint8Array> | null | undefined,
  manifest: PluginManifest,
): PluginChangelogEntry[] {
  if (files) {
    const decoder = new TextDecoder("utf-8");
    for (const [path, bytes] of files.entries()) {
      if (path.toLowerCase() === "changelog.md") {
        const parsed = parsePluginChangelogMarkdown(decoder.decode(bytes));
        if (parsed.length > 0) return parsed;
      }
    }
  }
  if (Array.isArray(manifest.changelog) && manifest.changelog.length > 0) {
    return manifest.changelog.map((c) => ({
      version: c.version,
      ...(c.date ? { date: c.date } : {}),
      notes: c.notes,
    }));
  }
  return [];
}

/**
 * Fetches changelog entries for a GitHub-hosted plugin from `CHANGELOG.md` or GitHub Releases.
 */
export async function fetchGitHubPluginChangelog(
  repositoryUrl: string,
  ref = "main",
  options: GitHubFetchOptions = {},
): Promise<PluginChangelogEntry[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const token = options.token ?? undefined;
  try {
    const repo = parseGitHubRepoUrl(repositoryUrl);
    const trackedRef = validateGitRef(ref);

    // 1. Try CHANGELOG.md at repo root
    const changelogUrl = token?.trim()
      ? `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/contents/CHANGELOG.md?ref=${encodeURIComponent(trackedRef)}`
      : `https://raw.githubusercontent.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/${trackedRef}/CHANGELOG.md`;
    const changelogRes = await fetchImpl(changelogUrl, {
      headers: token?.trim()
        ? buildGitHubHeaders(token, "application/vnd.github.raw+json")
        : { Accept: "text/plain" },
      signal: AbortSignal.timeout(8_000),
    });
    if (changelogRes.ok) {
      const text = await changelogRes.text();
      const parsed = parsePluginChangelogMarkdown(text);
      if (parsed.length > 0) return parsed;
    }

    // 2. Fallback to GitHub Releases
    const relRes = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/releases?per_page=10`,
      { headers: buildGitHubHeaders(token), signal: AbortSignal.timeout(8_000) },
    );
    if (relRes.ok) {
      const list = (await relRes.json()) as Array<{
        tag_name?: string;
        body?: string;
        published_at?: string;
        draft?: boolean;
      }>;
      const entries: PluginChangelogEntry[] = [];
      for (const rel of list) {
        if (rel.draft || !rel.tag_name) continue;
        entries.push({
          version: rel.tag_name.replace(/^v/i, ""),
          ...(rel.published_at ? { date: rel.published_at.slice(0, 10) } : {}),
          notes: (rel.body ?? "").trim(),
        });
      }
      if (entries.length > 0) return entries;
    }
  } catch {
    // Non-fatal
  }
  return [];
}

export interface GitHubRepoSummary {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  htmlUrl: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  updatedAt: string;
}

export interface GitHubUserProfile {
  login: string;
  avatarUrl: string | null;
}

function buildGitHubHeaders(
  token?: string | null,
  accept = "application/vnd.github+json",
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "Oryven-Plugin-Host",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

function validateGitRef(ref: string): string {
  const cleaned = ref.trim();
  if (!cleaned || !/^[A-Za-z0-9._/-]+$/.test(cleaned) || cleaned.includes("..")) {
    throw new Error("Invalid Git ref specified.");
  }
  return cleaned;
}

/**
 * Fetches and validates `oryven-plugin.json` (or `plugin.json`) from a GitHub repository.
 * Supports optional Bearer token for private repositories.
 */
export async function fetchGitHubPluginManifest(
  repositoryUrl: string,
  ref?: string,
  fetchImplOrOptions: typeof fetch | GitHubFetchOptions = fetch,
): Promise<{
  manifest: PluginManifest;
  repo: ParsedGitHubRepo;
  resolvedRef: string;
  commitSha?: string | null;
  isPrivate?: boolean;
}> {
  const fetchImpl =
    typeof fetchImplOrOptions === "function"
      ? fetchImplOrOptions
      : (fetchImplOrOptions.fetchImpl ?? fetch);
  const token = typeof fetchImplOrOptions === "function" ? undefined : fetchImplOrOptions.token;

  const repo = parseGitHubRepoUrl(repositoryUrl);
  const candidateRefs = ref?.trim() ? [validateGitRef(ref)] : ["main", "master"];
  const candidateFiles = ["oryven-plugin.json", "plugin.json"];

  for (const candidateRef of candidateRefs) {
    validateGitRef(candidateRef);
    for (const fileName of candidateFiles) {
      if (token?.trim()) {
        const apiUrl = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/contents/${encodeURIComponent(fileName)}?ref=${encodeURIComponent(candidateRef)}`;
        const res = await fetchImpl(apiUrl, {
          headers: buildGitHubHeaders(token, "application/vnd.github.raw+json"),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 404) {
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error(
            `GitHub authentication failed (HTTP ${res.status}). Check your connected GitHub account or token permissions.`,
          );
        }
        if (!res.ok) {
          throw new Error(`Failed to fetch manifest from GitHub (HTTP ${res.status}).`);
        }
        const rawJson: unknown = await res.json();
        const manifest = validatePluginManifest(rawJson);
        return { manifest, repo, resolvedRef: candidateRef };
      }

      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/${candidateRef}/${fileName}`;
      const res = await fetchImpl(rawUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 404) {
        continue;
      }
      if (!res.ok) {
        throw new Error(`Failed to fetch manifest from GitHub (HTTP ${res.status}).`);
      }
      const rawJson: unknown = await res.json();
      const manifest = validatePluginManifest(rawJson);
      return { manifest, repo, resolvedRef: candidateRef };
    }
  }

  throw new Error(
    `Could not find oryven-plugin.json or plugin.json in ${repo.normalizedUrl} (checked refs: ${candidateRefs.join(", ")}).${token ? "" : " If this repository is private, connect GitHub in Admin -> Plugins first."}`,
  );
}

/**
 * Downloads the full plugin archive (zipball) from a public or private GitHub repository
 * via the GitHub REST API, extracting both the validated manifest and bundled UI assets.
 */
export async function fetchGitHubPluginBundle(
  repositoryUrl: string,
  ref?: string,
  options: GitHubFetchOptions = {},
): Promise<GitHubPluginBundleResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const token = options.token ?? undefined;
  const repo = parseGitHubRepoUrl(repositoryUrl);
  const headers = buildGitHubHeaders(token);

  // 1. Inspect repo metadata (resolves default branch and private flag)
  const explicitRef = Boolean(ref?.trim());
  let resolvedRef = explicitRef ? validateGitRef(ref as string) : "";
  let isPrivate = false;
  const repoMetaRes = await fetchImpl(
    `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`,
    { headers, signal: AbortSignal.timeout(10_000) },
  );

  if (repoMetaRes.status === 404) {
    throw new Error(
      token
        ? `Repository ${repo.owner}/${repo.repo} was not found or the connected GitHub account does not have access.`
        : `Repository ${repo.owner}/${repo.repo} was not found. If it is a private repository, connect GitHub first.`,
    );
  }
  if (repoMetaRes.status === 401 || repoMetaRes.status === 403) {
    throw new Error(
      `GitHub API access denied (HTTP ${repoMetaRes.status}). Reconnect your GitHub account or check rate limits.`,
    );
  }
  let defaultBranch = "main";
  if (repoMetaRes.ok) {
    const repoMeta = (await repoMetaRes.json()) as {
      default_branch?: string;
      private?: boolean;
    };
    isPrivate = Boolean(repoMeta.private);
    defaultBranch = repoMeta.default_branch?.trim() || "main";
  }

  // When no ref is specified, prefer the latest published release or tag if available,
  // falling back to the repository's default branch (#197).
  const candidateRefs: string[] = [];
  if (explicitRef) {
    candidateRefs.push(resolvedRef);
  } else {
    try {
      const latestRelRes = await fetchImpl(
        `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/releases/latest`,
        { headers, signal: AbortSignal.timeout(8_000) },
      );
      if (latestRelRes.ok) {
        const rel = (await latestRelRes.json()) as { tag_name?: string; draft?: boolean };
        if (!rel.draft && rel.tag_name?.trim()) {
          candidateRefs.push(validateGitRef(rel.tag_name));
        }
      }
    } catch {
      // Non-fatal: continue to tags / default branch
    }
    if (candidateRefs.length === 0) {
      try {
        const tagsRes = await fetchImpl(
          `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/tags?per_page=1`,
          { headers, signal: AbortSignal.timeout(8_000) },
        );
        if (tagsRes.ok) {
          const tags = (await tagsRes.json()) as Array<{ name?: string }>;
          if (tags[0]?.name?.trim()) {
            candidateRefs.push(validateGitRef(tags[0].name));
          }
        }
      } catch {
        // Non-fatal: continue to default branch
      }
    }
    if (!candidateRefs.includes(defaultBranch)) {
      candidateRefs.push(defaultBranch);
    }
  }

  let lastError: Error | null = null;
  for (const candidateRef of candidateRefs) {
    resolvedRef = candidateRef;

    // 2. Resolve exact commit SHA for the target ref (used for accurate update detection)
    let commitSha: string | null = null;
    try {
      const commitRes = await fetchImpl(
        `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/commits/${encodeURIComponent(resolvedRef)}`,
        { headers, signal: AbortSignal.timeout(10_000) },
      );
      if (commitRes.ok) {
        const commitData = (await commitRes.json()) as { sha?: string };
        if (typeof commitData.sha === "string" && commitData.sha.length >= 7) {
          commitSha = commitData.sha;
        }
      }
    } catch {
      // Non-fatal: continue with zipball download
    }

    // 3. Download zipball archive so bundled UI & server assets are installed too
    const zipRes = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/zipball/${encodeURIComponent(resolvedRef)}`,
      {
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      },
    );

    if (!zipRes.ok) {
      lastError = new Error(
        `Failed to download GitHub archive for ${repo.owner}/${repo.repo}@${resolvedRef} (HTTP ${zipRes.status}).`,
      );
      continue;
    }

    const bytes = new Uint8Array(await zipRes.arrayBuffer());
    const { manifest, files, unknownManifestFields } = extractPluginBundleFromZip(bytes);
    const missingAssets = validatePluginBundleAssets(manifest, files);
    if (missingAssets.length > 0) {
      lastError = new Error(
        `Plugin bundle for ${repo.owner}/${repo.repo}@${resolvedRef} is missing required files declared in its manifest: ${missingAssets.join(", ")}. Specify a release tag ref or upload a built plugin ZIP.`,
      );
      continue;
    }

    return {
      manifest,
      unknownManifestFields,
      files,
      repo,
      resolvedRef,
      commitSha,
      isPrivate,
    };
  }

  throw lastError ?? new Error(`Failed to install plugin bundle from ${repo.owner}/${repo.repo}.`);
}

/**
 * Checks whether a GitHub-hosted plugin (public or private) has a newer version or commit
 * available on its tracked ref.
 */
export async function checkGitHubPluginUpdate(params: {
  repositoryUrl: string;
  ref?: string;
  currentVersion: string;
  currentCommitSha?: string | null;
  token?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<GitHubPluginUpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  const fetchImpl = params.fetchImpl ?? fetch;
  const token = params.token ?? undefined;

  try {
    const repo = parseGitHubRepoUrl(params.repositoryUrl);
    const trackedRef = params.ref?.trim() ? validateGitRef(params.ref) : "main";
    const headers = buildGitHubHeaders(token);

    let latestCommitSha: string | null = null;
    const commitRes = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/commits/${encodeURIComponent(trackedRef)}`,
      { headers, signal: AbortSignal.timeout(10_000) },
    );

    if (commitRes.status === 401 || commitRes.status === 403) {
      return {
        updateAvailable: false,
        latestVersion: null,
        latestCommitSha: null,
        checkedAt,
        error: `GitHub API access denied (HTTP ${commitRes.status}).`,
      };
    }
    if (commitRes.status === 404) {
      return {
        updateAvailable: false,
        latestVersion: null,
        latestCommitSha: null,
        checkedAt,
        error: "Repository or branch not found (if private, verify GitHub connection).",
      };
    }
    if (!commitRes.ok) {
      return {
        updateAvailable: false,
        latestVersion: null,
        latestCommitSha: null,
        checkedAt,
        error: `GitHub API returned HTTP ${commitRes.status}.`,
      };
    }

    const commitJson = (await commitRes.json()) as { sha?: string };
    latestCommitSha = typeof commitJson.sha === "string" ? commitJson.sha : null;

    // Fetch remote manifest to read latest version
    let latestVersion: string | null = null;
    try {
      const fetched = await fetchGitHubPluginManifest(params.repositoryUrl, trackedRef, {
        token,
        fetchImpl,
      });
      latestVersion = fetched.manifest.version;
    } catch {
      // Keep latestVersion null if manifest couldn't be parsed; commitSha still detects changes
    }

    const versionChanged = Boolean(latestVersion && latestVersion !== params.currentVersion);
    const commitChanged = Boolean(
      latestCommitSha && params.currentCommitSha && latestCommitSha !== params.currentCommitSha,
    );
    const updateAvailable = versionChanged || commitChanged;

    let changelog: PluginChangelogEntry[] | undefined;
    if (updateAvailable) {
      const fetchedChangelog = await fetchGitHubPluginChangelog(params.repositoryUrl, trackedRef, {
        token,
        fetchImpl,
      });
      if (fetchedChangelog.length > 0) {
        changelog = fetchedChangelog;
      }
    }

    return {
      updateAvailable,
      latestVersion: latestVersion ?? params.currentVersion,
      latestCommitSha,
      checkedAt,
      error: null,
      ...(changelog ? { changelog } : {}),
    };
  } catch (err) {
    return {
      updateAvailable: false,
      latestVersion: null,
      latestCommitSha: null,
      checkedAt,
      error: err instanceof Error ? err.message : "Failed to check for updates.",
    };
  }
}

/**
 * Fetches the authenticated GitHub user's profile (used to verify OAuth tokens and PATs).
 */
export async function fetchGitHubUserProfile(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubUserProfile> {
  const res = await fetchImpl("https://api.github.com/user", {
    headers: buildGitHubHeaders(token),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Invalid GitHub token (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { login?: string; avatar_url?: string };
  if (!data.login) {
    throw new Error("Could not read GitHub account login.");
  }
  return {
    login: data.login,
    avatarUrl: typeof data.avatar_url === "string" ? data.avatar_url : null,
  };
}

/**
 * Exchanges a GitHub OAuth authorization code for an access token (and optional refresh token + expiry).
 */
export async function exchangeGitHubOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<GitHubOAuthTokenResult> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Oryven-Plugin-Host",
    },
    body: JSON.stringify({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`GitHub OAuth token exchange failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (data.error || !data.access_token) {
    throw new Error(data.error_description ?? data.error ?? "GitHub OAuth did not return a token.");
  }
  return {
    accessToken: data.access_token,
    refreshToken:
      typeof data.refresh_token === "string" && data.refresh_token ? data.refresh_token : null,
    expiresIn:
      typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
        ? data.expires_in
        : null,
    refreshTokenExpiresIn:
      typeof data.refresh_token_expires_in === "number" &&
      Number.isFinite(data.refresh_token_expires_in)
        ? data.refresh_token_expires_in
        : null,
  };
}

/**
 * Refreshes an expiring GitHub OAuth user access token using the rotated refresh token (#154).
 */
export async function refreshGitHubOAuthToken(params: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<GitHubOAuthTokenResult> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Oryven-Plugin-Host",
    },
    body: JSON.stringify({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      grant_type: "refresh_token",
      refresh_token: params.refreshToken,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`GitHub OAuth token refresh failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (data.error || !data.access_token) {
    throw new Error(data.error_description ?? data.error ?? "GitHub OAuth refresh rejected.");
  }
  return {
    accessToken: data.access_token,
    refreshToken:
      typeof data.refresh_token === "string" && data.refresh_token ? data.refresh_token : null,
    expiresIn:
      typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
        ? data.expires_in
        : null,
    refreshTokenExpiresIn:
      typeof data.refresh_token_expires_in === "number" &&
      Number.isFinite(data.refresh_token_expires_in)
        ? data.refresh_token_expires_in
        : null,
  };
}

/**
 * Lists GitHub repositories accessible to the connected account (including private repos).
 */
export async function listGitHubRepositories(
  token: string,
  options: { query?: string; perPage?: number; fetchImpl?: typeof fetch } = {},
): Promise<GitHubRepoSummary[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const perPage = Math.min(100, Math.max(10, options.perPage ?? 50));
  const res = await fetchImpl(
    `https://api.github.com/user/repos?sort=updated&direction=desc&per_page=${perPage}&affiliation=owner,collaborator,organization_member`,
    {
      headers: buildGitHubHeaders(token),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to list GitHub repositories (HTTP ${res.status}).`);
  }
  const raw = (await res.json()) as Array<{
    id: number;
    full_name: string;
    name: string;
    owner?: { login?: string };
    html_url: string;
    private: boolean;
    default_branch?: string;
    description?: string | null;
    updated_at?: string;
  }>;

  const q = options.query?.trim().toLowerCase() ?? "";
  return raw
    .filter((r) => {
      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) || (r.description?.toLowerCase().includes(q) ?? false)
      );
    })
    .map((r) => ({
      id: r.id,
      fullName: r.full_name,
      name: r.name,
      owner: r.owner?.login ?? r.full_name.split("/")[0] ?? "",
      htmlUrl: r.html_url,
      private: Boolean(r.private),
      defaultBranch: r.default_branch ?? "main",
      description: r.description ?? null,
      updatedAt: r.updated_at ?? new Date().toISOString(),
    }));
}

function normalizeZipPath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (cleaned.includes("..")) {
    throw new Error(`Unsafe archive path rejected: "${rawPath}"`);
  }
  return cleaned;
}

/**
 * Extracts and validates `oryven-plugin.json` (or `plugin.json`) along with all bundled files
 * from a plugin `.zip` archive (stripping an optional single GitHub top-level folder prefix).
 */
export function extractPluginBundleFromZip(archive: Uint8Array): {
  manifest: PluginManifest;
  unknownManifestFields: string[];
  files: Map<string, Uint8Array>;
} {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  if (archive.byteLength < 22) {
    throw new Error("Invalid plugin ZIP archive: file is too small.");
  }

  const minOffset = Math.max(0, archive.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = archive.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid plugin ZIP archive: missing End of Central Directory.");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  if (centralDirOffset + centralDirSize > archive.byteLength) {
    throw new Error("Invalid plugin ZIP archive: central directory exceeds archive bounds.");
  }

  const decoder = new TextDecoder("utf-8");
  let offset = centralDirOffset;
  let totalUncompressed = 0;
  const rawFiles = new Map<string, Uint8Array>();

  for (let idx = 0; idx < totalEntries; idx++) {
    if (offset + 46 > archive.byteLength) {
      throw new Error("Invalid plugin ZIP archive: truncated central directory.");
    }
    if (view.getUint32(offset, true) !== ZIP_CENTRAL_DIR_SIG) {
      throw new Error("Invalid plugin ZIP archive: bad central directory signature.");
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const fileNameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const fileName = normalizeZipPath(
      decoder.decode(archive.subarray(offset + 46, offset + 46 + fileNameLen)),
    );
    offset += 46 + fileNameLen + extraLen + commentLen;

    if (fileName.endsWith("/")) continue;

    if (uncompressedSize > MAX_PLUGIN_ZIP_ENTRY_BYTES) {
      throw new Error(`Archive entry "${fileName}" exceeds size limit.`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_PLUGIN_ZIP_TOTAL_BYTES) {
      throw new Error("Plugin ZIP archive exceeds maximum allowed uncompressed size.");
    }

    if (
      localHeaderOffset + 30 > archive.byteLength ||
      view.getUint32(localHeaderOffset, true) !== ZIP_LOCAL_HEADER_SIG
    ) {
      throw new Error(`Invalid plugin ZIP archive: bad local header for "${fileName}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > archive.byteLength) {
      throw new Error(`Invalid plugin ZIP archive: truncated entry "${fileName}".`);
    }

    const payload = archive.subarray(dataStart, dataEnd);
    let content: Uint8Array;
    if (compressionMethod === 0) {
      content = new Uint8Array(payload);
    } else if (compressionMethod === 8) {
      const inflated = inflateRawSync(payload, { maxOutputLength: MAX_PLUGIN_ZIP_ENTRY_BYTES });
      content = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
    } else {
      throw new Error(`Unsupported ZIP compression method (${compressionMethod}).`);
    }

    rawFiles.set(fileName, content);
  }

  // Locate manifest at root or inside a single top-level folder (GitHub archive style)
  let manifestPath: string | null = null;
  let stripPrefix = "";
  for (const path of rawFiles.keys()) {
    const segments = path.split("/");
    const baseName = segments[segments.length - 1]?.toLowerCase();
    if ((baseName === "oryven-plugin.json" || baseName === "plugin.json") && segments.length <= 2) {
      manifestPath = path;
      stripPrefix = segments.length === 2 ? `${segments[0]}/` : "";
      if (baseName === "oryven-plugin.json") break;
    }
  }

  const manifestBytes = manifestPath ? rawFiles.get(manifestPath) : undefined;
  if (!manifestBytes) {
    throw new Error(
      "Plugin ZIP archive must contain oryven-plugin.json or plugin.json at the archive root.",
    );
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(decoder.decode(manifestBytes));
  } catch {
    throw new Error("Plugin manifest inside ZIP archive is not valid JSON.");
  }

  const unknownManifestFields = findUnknownManifestFields(parsedJson);
  const manifest = validatePluginManifest(parsedJson);
  const files = new Map<string, Uint8Array>();
  for (const [path, bytes] of rawFiles.entries()) {
    const normalized =
      stripPrefix && path.startsWith(stripPrefix) ? path.slice(stripPrefix.length) : path;
    if (normalized) {
      files.set(normalized, bytes);
    }
  }

  return { manifest, unknownManifestFields, files };
}

/**
 * Extracts and validates `oryven-plugin.json` (or `plugin.json`) from a plugin `.zip` archive.
 * Supports root-level manifests and GitHub-style single top-level folder archives.
 */
export function extractPluginManifestFromZip(archive: Uint8Array): PluginManifest {
  return extractPluginBundleFromZip(archive).manifest;
}

/**
 * Helper for building valid plugin `.zip` archives in automated tests.
 */
export function createPluginZipArchive(files: Record<string, string>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[i] = c >>> 0;
  }
  const crc32 = (bytes: Uint8Array): number => {
    let c = 0xffffffff;
    for (const b of bytes) {
      c = (crcTable[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };

  const entries = Object.entries(files);
  for (const [name, content] of entries) {
    const nameBytes = encoder.encode(name);
    const uncompressed = encoder.encode(content);
    const compressedBuf = deflateRawSync(uncompressed);
    const compressed = new Uint8Array(
      compressedBuf.buffer,
      compressedBuf.byteOffset,
      compressedBuf.byteLength,
    );
    const crc = crc32(uncompressed);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, ZIP_LOCAL_HEADER_SIG, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, uncompressed.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, compressed);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, ZIP_CENTRAL_DIR_SIG, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, uncompressed.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    localOffset += localHeader.length + compressed.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, ZIP_EOCD_SIG, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);

  const output = new Uint8Array(localOffset + centralSize + eocd.length);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}
