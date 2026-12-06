import { chmod, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "@oryven/config";
import { type OryvenDatabase, instanceState, users, withSystemBypassRls } from "@oryven/database";
import { and, count, eq, isNull } from "drizzle-orm";
import { generateRandomToken, sha256Hex } from "./crypto.ts";

export interface EnsureBootstrapOptions {
  db: OryvenDatabase;
  dataDir: string;
  configuredSetupToken?: string;
  logger: Logger;
}

/**
 * Ensures `instance_state (id = 1)` exists and, while `UNINITIALIZED`,
 * ensures a one-time setup token hash is persisted without ever logging the raw token.
 */
export async function ensureInstanceBootstrapState(options: EnsureBootstrapOptions): Promise<void> {
  await withSystemBypassRls(options.db, async (tx) => {
    const existingRows = await tx
      .select()
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);

    if (existingRows.length === 0) {
      const userCountRows = await tx.select({ value: count() }).from(users);
      const hasUsers = Number(userCountRows[0]?.value ?? 0) > 0;

      await tx
        .insert(instanceState)
        .values({
          id: 1,
          status: hasUsers ? "INITIALIZED" : "UNINITIALIZED",
          initializedAt: hasUsers ? new Date() : null,
        })
        .onConflictDoNothing();
    }

    const stateRows = await tx.select().from(instanceState).where(eq(instanceState.id, 1)).limit(1);

    const state = stateRows[0];
    if (!state || state.status === "INITIALIZED") {
      return;
    }

    if (options.configuredSetupToken) {
      const configuredHash = await sha256Hex(options.configuredSetupToken);
      if (state.setupTokenHash !== configuredHash) {
        await tx
          .update(instanceState)
          .set({ setupTokenHash: configuredHash, updatedAt: new Date() })
          .where(and(eq(instanceState.id, 1), eq(instanceState.status, "UNINITIALIZED")));
      }
      options.logger.info("bootstrap.setup_token_configured_from_env");
      return;
    }

    if (!state.setupTokenHash) {
      const rawToken = generateRandomToken(32);
      const tokenHash = await sha256Hex(rawToken);

      const updated = await tx
        .update(instanceState)
        .set({ setupTokenHash: tokenHash, updatedAt: new Date() })
        .where(
          and(
            eq(instanceState.id, 1),
            eq(instanceState.status, "UNINITIALIZED"),
            isNull(instanceState.setupTokenHash),
          ),
        )
        .returning({ id: instanceState.id });

      if (updated.length > 0) {
        await mkdir(options.dataDir, { recursive: true, mode: 0o700 });
        const tokenFilePath = join(options.dataDir, "setup-token.txt");
        await writeFile(tokenFilePath, `${rawToken}\n`, { encoding: "utf8", mode: 0o600 });
        try {
          await chmod(tokenFilePath, 0o600);
        } catch {
          // Windows filesystems may ignore POSIX chmod; file remains restricted to current user.
        }
        options.logger.info("bootstrap.setup_token_generated", {
          filePath: tokenFilePath,
        });
      }
    }
  });
}

export async function removeSetupTokenFile(dataDir: string): Promise<void> {
  try {
    await unlink(join(dataDir, "setup-token.txt"));
  } catch {
    // Ignore if file was not created (e.g. env-configured setup token).
  }
}
