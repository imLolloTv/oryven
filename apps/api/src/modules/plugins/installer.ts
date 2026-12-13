import { deflateRawSync, inflateRawSync } from "node:zlib";
import { type PluginManifest, validatePluginManifest } from "@oryven/plugin-sdk";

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

/**
 * Fetches and validates `oryven-plugin.json` (or `plugin.json`) from a GitHub repository.
 */
export async function fetchGitHubPluginManifest(
  repositoryUrl: string,
  ref?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ manifest: PluginManifest; repo: ParsedGitHubRepo; resolvedRef: string }> {
  const repo = parseGitHubRepoUrl(repositoryUrl);
  const candidateRefs = ref?.trim() ? [ref.trim()] : ["main", "master"];
  const candidateFiles = ["oryven-plugin.json", "plugin.json"];

  for (const candidateRef of candidateRefs) {
    if (!/^[A-Za-z0-9._/-]+$/.test(candidateRef) || candidateRef.includes("..")) {
      throw new Error("Invalid Git ref specified.");
    }
    for (const fileName of candidateFiles) {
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
    `Could not find oryven-plugin.json or plugin.json in ${repo.normalizedUrl} (checked refs: ${candidateRefs.join(", ")}).`,
  );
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

  const manifest = validatePluginManifest(parsedJson);
  const files = new Map<string, Uint8Array>();
  for (const [path, bytes] of rawFiles.entries()) {
    const normalized =
      stripPrefix && path.startsWith(stripPrefix) ? path.slice(stripPrefix.length) : path;
    if (normalized) {
      files.set(normalized, bytes);
    }
  }

  return { manifest, files };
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
