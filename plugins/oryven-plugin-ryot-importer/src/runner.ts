import { readFile } from "node:fs/promises";

/**
 * Standalone out-of-process Ryot Importer CLI runner (PD-042).
 * Communicates strictly with Oryven's versioned `/api/v1/imports/ryot` endpoint using
 * an explicit Bearer token — zero direct PostgreSQL access.
 */
async function main(): Promise<void> {
  const apiUrl = process.env.ORYVEN_API_URL ?? "http://127.0.0.1:8080";
  const token = process.env.ORYVEN_API_TOKEN ?? process.env.ORYVEN_PLUGIN_TOKEN;
  const exportFile = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");

  if (!token || !exportFile) {
    console.error("Usage: ORYVEN_API_TOKEN=<token> bun runner.ts <ryot-export.json> [--dry-run]");
    process.exit(1);
  }

  const raw = JSON.parse(await readFile(exportFile, "utf8")) as unknown;
  const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/imports/ryot`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ payload: raw, dryRun }),
  });

  if (!res.ok) {
    console.error(`Import failed with HTTP ${res.status}:`, await res.text());
    process.exit(1);
  }

  console.log("Import job result:", JSON.stringify(await res.json(), null, 2));
}

if (import.meta.main) {
  void main();
}
