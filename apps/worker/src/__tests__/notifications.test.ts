import { describe, expect, it } from "vitest";
import { deliverExternalNotification } from "../notifications.ts";

describe("External notification channel delivery (#4)", () => {
  it("delivers to Discord, Telegram, Gotify, ntfy, Apprise, and Webhook", async () => {
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: typeof input === "string" ? input : input.toString(),
        method: init?.method,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    await deliverExternalNotification({
      provider: "discord",
      config: { webhookUrl: "https://discord.com/api/webhooks/123/abc" },
      title: "New Episode",
      message: "S02E01 is out",
      fetchImpl: mockFetch,
    });

    await deliverExternalNotification({
      provider: "telegram",
      config: { botToken: "123:xyz", chatId: "999" },
      title: "New Episode",
      message: "S02E01 is out",
      fetchImpl: mockFetch,
    });

    await deliverExternalNotification({
      provider: "gotify",
      config: { serverUrl: "https://gotify.example.com", appToken: "tok_1" },
      title: "Reminder",
      message: "Watch tonight",
      fetchImpl: mockFetch,
    });

    await deliverExternalNotification({
      provider: "ntfy",
      config: { serverUrl: "https://ntfy.sh", topic: "oryven-alerts" },
      title: "Reminder",
      message: "Watch tonight",
      fetchImpl: mockFetch,
    });

    await deliverExternalNotification({
      provider: "apprise",
      config: { apiUrl: "https://apprise.example.com/notify", urls: "tgram://tok/chat" },
      title: "Reminder",
      message: "Watch tonight",
      fetchImpl: mockFetch,
    });

    await deliverExternalNotification({
      provider: "webhook",
      config: { url: "https://hooks.example.com/oryven" },
      title: "Reminder",
      message: "Watch tonight",
      fetchImpl: mockFetch,
    });

    expect(calls).toHaveLength(6);
    expect(calls[0]?.url).toContain("discord.com/api/webhooks");
    expect(calls[1]?.url).toContain("api.telegram.org/bot");
    expect(calls[2]?.url).toContain("gotify.example.com/message?token=tok_1");
    expect(calls[3]?.url).toBe("https://ntfy.sh/oryven-alerts");
    expect(calls[4]?.url).toBe("https://apprise.example.com/notify");
    expect(calls[5]?.url).toBe("https://hooks.example.com/oryven");
  });

  it("rejects missing required fields and non-HTTP URLs", async () => {
    await expect(
      deliverExternalNotification({
        provider: "discord",
        config: {},
        title: "Test",
        message: "Test",
      }),
    ).rejects.toThrow(/webhookUrl/i);

    await expect(
      deliverExternalNotification({
        provider: "webhook",
        config: { url: "file:///etc/passwd" },
        title: "Test",
        message: "Test",
      }),
    ).rejects.toThrow(/Unsupported notification URL protocol/i);
  });
});
