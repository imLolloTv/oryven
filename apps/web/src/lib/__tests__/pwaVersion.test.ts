import { describe, expect, it } from "vitest";
import {
  buildCacheBustUrl,
  checkPwaContainerVersion,
  stripVersionQueryParam,
} from "../pwaVersion.ts";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function mockVersionFetch(version: string, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify({ version, startedAt: "2026-12-07T18:00:00Z" }), {
      status,
      headers: { "content-type": "application/json" },
    })) as unknown as typeof fetch;
}

describe("PWA container boot version auto-refresh (#57)", () => {
  it("stores initial container version without reloading on first open", async () => {
    const localStorage = createMemoryStorage();
    const sessionStorage = createMemoryStorage();
    const navigated: string[] = [];

    const result = await checkPwaContainerVersion({
      fetchImpl: mockVersionFetch("20261207T180000Z-abc123"),
      localStorage,
      sessionStorage,
      getCurrentHref: () => "https://oryven.example.com/library",
      navigateReplace: (url) => navigated.push(url),
    });

    expect(result).toEqual({ status: "initialized", version: "20261207T180000Z-abc123" });
    expect(localStorage.getItem("oryven_pwa_boot_version")).toBe("20261207T180000Z-abc123");
    expect(navigated).toHaveLength(0);
  });

  it("does not reload when stored version matches container version", async () => {
    const localStorage = createMemoryStorage({
      oryven_pwa_boot_version: "20261207T180000Z-abc123",
    });
    const sessionStorage = createMemoryStorage();
    const navigated: string[] = [];

    const result = await checkPwaContainerVersion({
      fetchImpl: mockVersionFetch("20261207T180000Z-abc123"),
      localStorage,
      sessionStorage,
      getCurrentHref: () => "https://oryven.example.com/library",
      navigateReplace: (url) => navigated.push(url),
    });

    expect(result).toEqual({ status: "up-to-date", version: "20261207T180000Z-abc123" });
    expect(navigated).toHaveLength(0);
  });

  it("clears Cache Storage, unregisters service workers, and forces cache-bypassing reload on new container boot", async () => {
    const localStorage = createMemoryStorage({
      oryven_pwa_boot_version: "20261207T170000Z-old",
    });
    const sessionStorage = createMemoryStorage();
    const deletedCaches: string[] = [];
    let swUnregistered = false;
    const navigated: string[] = [];

    const result = await checkPwaContainerVersion({
      fetchImpl: mockVersionFetch("20261207T180000Z-new"),
      localStorage,
      sessionStorage,
      caches: {
        keys: async () => ["oryven-v1", "assets-cache"],
        delete: async (key: string) => {
          deletedCaches.push(key);
          return true;
        },
      },
      serviceWorker: {
        getRegistrations: async () => [
          {
            unregister: async () => {
              swUnregistered = true;
              return true;
            },
          },
        ],
      },
      getCurrentHref: () => "https://oryven.example.com/discover?q=dune#top",
      navigateReplace: (url) => navigated.push(url),
    });

    expect(result).toEqual({
      status: "reloading",
      previousVersion: "20261207T170000Z-old",
      version: "20261207T180000Z-new",
    });
    expect(deletedCaches).toEqual(["oryven-v1", "assets-cache"]);
    expect(swUnregistered).toBe(true);
    expect(localStorage.getItem("oryven_pwa_boot_version")).toBe("20261207T180000Z-new");
    expect(sessionStorage.getItem("oryven_pwa_reloaded_version")).toBe("20261207T180000Z-new");
    expect(navigated).toEqual([
      "https://oryven.example.com/discover?q=dune&_v=20261207T180000Z-new#top",
    ]);
  });

  it("prevents infinite reload loops for the same target version in a session", async () => {
    const localStorage = createMemoryStorage({
      oryven_pwa_boot_version: "20261207T170000Z-old",
    });
    const sessionStorage = createMemoryStorage({
      oryven_pwa_reloaded_version: "20261207T180000Z-new",
    });
    const navigated: string[] = [];

    const result = await checkPwaContainerVersion({
      fetchImpl: mockVersionFetch("20261207T180000Z-new"),
      localStorage,
      sessionStorage,
      getCurrentHref: () => "https://oryven.example.com/",
      navigateReplace: (url) => navigated.push(url),
    });

    expect(result).toEqual({ status: "loop-guarded", version: "20261207T180000Z-new" });
    expect(navigated).toHaveLength(0);
  });

  it("handles network failures gracefully without throwing", async () => {
    const localStorage = createMemoryStorage({
      oryven_pwa_boot_version: "20261207T170000Z-old",
    });
    const sessionStorage = createMemoryStorage();

    const result = await checkPwaContainerVersion({
      fetchImpl: (async () => {
        throw new Error("offline");
      }) as unknown as typeof fetch,
      localStorage,
      sessionStorage,
    });

    expect(result).toEqual({ status: "unavailable" });
  });

  it("builds and strips the temporary _v cache-busting query param cleanly", () => {
    const busted = buildCacheBustUrl(
      "https://oryven.example.com/library?status=watching#list",
      "v2",
    );
    expect(busted).toBe("https://oryven.example.com/library?status=watching&_v=v2#list");

    let replaced: string | null = null;
    const stripped = stripVersionQueryParam(busted, (url) => {
      replaced = url;
    });
    expect(stripped).toBe(true);
    expect(replaced).toBe("/library?status=watching#list");
  });
});
