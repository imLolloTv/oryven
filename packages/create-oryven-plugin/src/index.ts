import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PLUGIN_SDK_VERSION, type PluginManifestInput } from "@oryven/plugin-sdk";

export interface PluginScaffoldOptions {
  id: string;
  name: string;
  author?: string;
  authorUrl?: string;
  description?: string;
}

function normalizePluginId(rawId: string): string {
  const cleaned = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^-+/, "");
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `p-${cleaned}`;
  return prefixed.length >= 3 ? prefixed.slice(0, 64) : `${prefixed}-plugin`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildPluginScaffoldFiles(opts: PluginScaffoldOptions): Record<string, string> {
  const cleanId = normalizePluginId(opts.id);
  const displayName = opts.name.trim();
  const description = opts.description?.trim() || "Custom Oryven external plugin";
  const authorName = opts.author?.trim() || "Oryven Community";

  const manifest: PluginManifestInput = {
    id: cleanId,
    name: displayName,
    description,
    version: "0.1.0",
    author: opts.authorUrl?.trim()
      ? { name: authorName, url: opts.authorUrl.trim() }
      : { name: authorName },
    oryvenVersion: {
      min: "0.1.0",
    },
    sdkVersion: PLUGIN_SDK_VERSION,
    permissions: ["library.read", "ui.register"],
    configSchema: [],
    events: [],
    jobs: [],
    routes: [],
    allowedDomains: [],
    uiExtensions: [
      {
        id: "main",
        point: "navigation.item",
        title: displayName.slice(0, 64),
        description,
        entryPath: "ui/index.html",
      },
    ],
    clientScripts: [],
    dependencies: [],
  };

  const safeTitle = escapeHtml(displayName);
  const safeDescription = escapeHtml(description);

  const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <link rel="stylesheet" href="/api/v1/plugins/theme.css" />
  </head>
  <body>
    <main class="oryven-plugin-page">
      <section class="oryven-card">
        <h1>${safeTitle}</h1>
        <p class="oryven-muted">${safeDescription}</p>
        <p id="status" class="oryven-muted">Loading library summary…</p>
      </section>
    </main>
    <script>
      (async () => {
        const el = document.getElementById("status");
        try {
          const res = await fetch("/api/v1/library?limit=5", { credentials: "include" });
          if (!res.ok) throw new Error("HTTP " + res.status);
          const data = await res.json();
          const count = Array.isArray(data.items) ? data.items.length : 0;
          el.textContent = "Connected to Oryven API (" + count + " recent library item(s) loaded).";
        } catch (err) {
          el.textContent = "Could not load library summary: " + (err && err.message ? err.message : "unknown error");
        }
      })();
    </script>
  </body>
</html>
`;

  return {
    "oryven-plugin.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "package.json": `${JSON.stringify(
      {
        name: cleanId,
        version: "0.1.0",
        private: true,
        type: "module",
      },
      null,
      2,
    )}\n`,
    "ui/index.html": indexHtml,
    "README.md": `# ${displayName}

${description}

Scaffolded with \`@oryven/create-oryven-plugin\` targeting Oryven Plugin SDK \`${PLUGIN_SDK_VERSION}\`.

## Structure

- \`oryven-plugin.json\` — Plugin manifest validated by Oryven against \`@oryven/plugin-sdk\` (\`sdkVersion: "${PLUGIN_SDK_VERSION}"\`).
- \`ui/index.html\` — Bundled UI extension rendered inside Oryven using \`/api/v1/plugins/theme.css\` and \`/api/v1/plugins/ui-kit.js\`.

## Installation

1. Push this directory to a GitHub repository (with \`oryven-plugin.json\` at the repository root), **or** zip its contents so \`oryven-plugin.json\` is at the root of the archive.
2. In Oryven, open **Admin → Plugins**.
3. Install from the GitHub repository URL or upload the \`.zip\` archive, then approve permissions and activate the plugin.
`,
  };
}

export function scaffoldPluginDirectory(targetDir: string, opts: PluginScaffoldOptions): string[] {
  const files = buildPluginScaffoldFiles(opts);
  const written: string[] = [];
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(targetDir, relPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, "utf8");
    written.push(fullPath);
  }
  return written;
}
