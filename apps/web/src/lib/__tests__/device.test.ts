import { describe, expect, it } from "vitest";
import { detectSessionDevice } from "../device.ts";

describe("detectSessionDevice", () => {
  it("detects iOS mobile Safari", () => {
    const info = detectSessionDevice(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    );
    expect(info.type).toBe("mobile");
    expect(info.os).toBe("iOS");
    expect(info.browser).toBe("Safari");
    expect(info.label).toBe("Safari on iOS");
  });

  it("detects Android smartphone Chrome", () => {
    const info = detectSessionDevice(
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    );
    expect(info.type).toBe("mobile");
    expect(info.os).toBe("Android");
    expect(info.browser).toBe("Chrome");
  });

  it("detects iPad tablet", () => {
    const info = detectSessionDevice(
      "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    );
    expect(info.type).toBe("tablet");
    expect(info.os).toBe("iPadOS");
    expect(info.browser).toBe("Safari");
  });

  it("detects Android tablet without Mobile token", () => {
    const info = detectSessionDevice(
      "Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    );
    expect(info.type).toBe("tablet");
    expect(info.os).toBe("Android");
  });

  it("detects desktop Windows, macOS, and Linux browsers", () => {
    const win = detectSessionDevice(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    );
    expect(win.type).toBe("desktop");
    expect(win.os).toBe("Windows");
    expect(win.browser).toBe("Edge");

    const mac = detectSessionDevice(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    );
    expect(mac.type).toBe("desktop");
    expect(mac.os).toBe("macOS");

    const linux = detectSessionDevice(
      "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
    );
    expect(linux.type).toBe("desktop");
    expect(linux.os).toBe("Linux");
    expect(linux.browser).toBe("Firefox");
  });

  it("falls back to unknown for empty or custom CLI user agents", () => {
    expect(detectSessionDevice(null).type).toBe("unknown");
    expect(detectSessionDevice("").type).toBe("unknown");
    expect(detectSessionDevice("curl/8.7.1").type).toBe("unknown");
    expect(detectSessionDevice("OryvenCLI/1.0").label).toBe("OryvenCLI/1.0");
  });
});
