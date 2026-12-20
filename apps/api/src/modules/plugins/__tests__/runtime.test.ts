import { describe, expect, it } from "vitest";
import { assertSafePluginFetchUrl, matchPluginRoutePath } from "../runtime.ts";

describe("Plugin runtime route matching & SSRF guard (#137)", () => {
  it("matches static and parameterized plugin routes", () => {
    expect(matchPluginRoutePath("/feed.ics", "/feed.ics")).toEqual({});
    expect(matchPluginRoutePath("/items/:id", "/items/42")).toEqual({ id: "42" });
    expect(matchPluginRoutePath("/users/:uid/sync/:slot", "/users/u1/sync/daily")).toEqual({
      uid: "u1",
      slot: "daily",
    });
    expect(matchPluginRoutePath("/items/:id", "/items/42/extra")).toBeNull();
    expect(matchPluginRoutePath("/feed.ics", "/other.ics")).toBeNull();
  });

  it("blocks private/local hosts and domains outside manifest.allowedDomains", () => {
    expect(
      assertSafePluginFetchUrl("https://api.example.com/v1/test", ["api.example.com"]).hostname,
    ).toBe("api.example.com");
    expect(assertSafePluginFetchUrl("https://sub.example.com/data", ["example.com"]).hostname).toBe(
      "sub.example.com",
    );

    expect(() => assertSafePluginFetchUrl("http://127.0.0.1:5432/", ["127.0.0.1"])).toThrow(
      /blocked/i,
    );
    expect(() => assertSafePluginFetchUrl("http://localhost:8080/admin", ["localhost"])).toThrow(
      /blocked/i,
    );
    expect(() =>
      assertSafePluginFetchUrl("http://169.254.169.254/latest/meta-data/", ["169.254.169.254"]),
    ).toThrow(/blocked/i);
    expect(() => assertSafePluginFetchUrl("http://10.0.0.5/internal", ["10.0.0.5"])).toThrow(
      /blocked/i,
    );
    expect(() => assertSafePluginFetchUrl("https://evil.org/steal", ["api.example.com"])).toThrow(
      /allowedDomains/i,
    );
    expect(() => assertSafePluginFetchUrl("file:///etc/passwd", ["example.com"])).toThrow(
      /Only http/i,
    );
  });
});
