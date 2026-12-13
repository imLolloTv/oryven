#!/usr/bin/env bun
import { resolve } from "node:path";
import { scaffoldPluginDirectory } from "./index.ts";

const [, , rawId, ...nameParts] = process.argv;
if (!rawId) {
  console.error("Usage: create-oryven-plugin <plugin-id> [Display Name]");
  process.exit(1);
}

const displayName = nameParts.join(" ").trim() || rawId;
const targetDir = resolve(process.cwd(), rawId);
const written = scaffoldPluginDirectory(targetDir, { id: rawId, name: displayName });
console.log(`Scaffolded Oryven plugin "${displayName}" in ${targetDir} (${written.length} files).`);
