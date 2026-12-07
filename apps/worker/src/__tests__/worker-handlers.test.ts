import { createHmac } from "node:crypto";
import { createLogger } from "@oryven/config";
import { describe, expect, it } from "vitest";
import { createDefaultHandlers, executePluginProcessIpc } from "../handlers.ts";
import type { ClaimedJob } from "../queue.ts";

function makeJob(type: string, payload: Record<string, unknown>): ClaimedJob {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    type,
    payload,
    attempts: 1,
    maxAttempts: 3,
    idempotencyKey: "delivery-key-1",
  };
}

describe("Worker out-of-process IPC & outbox dispatch (#15)", () => {
  const logger = createLogger({ level: "error", service: "oryven-worker-test" });

  it("executes plugin.job.execute out-of-process via stdio JSON IPC", async () => {
    const script =
      'let data="";process.stdin.on("data",c=>data+=c);process.stdin.on("end",()=>{const msg=JSON.parse(data);console.log(JSON.stringify({ok:true,echoPlugin:msg.pluginId,hasDbUrl:Boolean(process.env.DATABASE_URL)}));});';

    const result = await executePluginProcessIpc({
      command: process.execPath,
      args: ["-e", script],
      stdinPayload: { pluginId: "oryven-plugin-sample", jobName: "sync" },
      timeoutMs: 5_000,
    });

    expect(result.parsed).toEqual({
      ok: true,
      echoPlugin: "oryven-plugin-sample",
      hasDbUrl: false,
    });
  });

  it("kills hanging plugin subprocesses on timeout and propagates non-zero exit errors", async () => {
    await expect(
      executePluginProcessIpc({
        command: process.execPath,
        args: ["-e", "setTimeout(() => {}, 10000)"],
        stdinPayload: {},
        timeoutMs: 500,
      }),
    ).rejects.toThrow(/timed out/i);

    await expect(
      executePluginProcessIpc({
        command: process.execPath,
        args: ["-e", 'console.error("boom"); process.exit(2);'],
        stdinPayload: {},
        timeoutMs: 5_000,
      }),
    ).rejects.toThrow(/exited with code 2/i);
  });

  it("dispatches outbox.dispatch webhooks with HMAC-SHA256 signatures", async () => {
    const deliveries: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      deliveries.push({
        url: typeof input === "string" ? input : input.toString(),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: String(init?.body ?? ""),
      });
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    const handlers = createDefaultHandlers({ fetchImpl: mockFetch });
    const handler = handlers.get("outbox.dispatch");
    expect(handler).toBeDefined();

    await handler?.(
      makeJob("outbox.dispatch", {
        eventType: "media.watched",
        subscribers: [{ url: "https://plugin.example.com/hooks", secret: "whsec_test_123" }],
        data: { mediaItemId: "item-1" },
      }),
      logger,
    );

    expect(deliveries).toHaveLength(1);
    const first = deliveries[0];
    expect(first?.url).toBe("https://plugin.example.com/hooks");
    expect(first?.headers["X-Oryven-Event"]).toBe("media.watched");
    const expectedSig = `sha256=${createHmac("sha256", "whsec_test_123")
      .update(first?.body ?? "")
      .digest("hex")}`;
    expect(first?.headers["X-Oryven-Signature"]).toBe(expectedSig);
  });
});
