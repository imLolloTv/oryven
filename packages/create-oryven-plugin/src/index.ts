import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface PluginScaffoldOptions {
  id: string;
  name: string;
  author?: string;
  description?: string;
}

export function buildPluginScaffoldFiles(opts: PluginScaffoldOptions): Record<string, string> {
  const cleanId = opts.id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-");
  const manifest = {
    id: cleanId,
    name: opts.name.trim(),
    version: "0.1.0",
    sdkVersion: "^1.0.0",
    author: opts.author?.trim() || "Oryven Community",
    description: opts.description?.trim() || "Custom Oryven external plugin",
    entrypoint: "src/index.ts",
    permissions: ["library:read", "ui:page"],
    uiExtensions: [
      {
        id: "main",
        point: "navigation.item",
        title: opts.name.trim(),
      },
    ],
  };

  return {
    "oryven-plugin.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "package.json": `${JSON.stringify(
      {
        name: cleanId,
        version: "0.1.0",
        type: "module",
        scripts: {
          start: "bun run src/index.ts",
        },
      },
      null,
      2,
    )}\n`,
    "src/index.ts": `// Oryven external plugin entrypoint (stdio JSON IPC)
export function handlePluginRequest(request: { action: string }) {
  if (request.action === "health") {
    return { ok: true, plugin: "${cleanId}" };
  }
  return { ok: true, message: "Hello from ${opts.name.trim()}" };
}
`,
    "README.md": `# ${opts.name.trim()}

Oryven external plugin scaffolded with \`create-oryven-plugin\`.

## Installation
Install from **Admin → Plugins** using your GitHub repository URL or a \`.zip\` archive.
`,
  };
}

export function scaffoldPluginDirectory(targetDir: string, opts: PluginScaffoldOptions): string[] {
  const files = buildPluginScaffoldFiles(opts);
  mkdirSync(join(targetDir, "src"), { recursive: true });
  const written: string[] = [];
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(targetDir, relPath);
    writeFileSync(fullPath, content, "utf8");
    written.push(fullPath);
  }
  return written;
}
