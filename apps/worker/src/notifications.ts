import type { NotificationProvider } from "@oryven/shared";

export interface DeliverNotificationParams {
  provider: NotificationProvider;
  config: Record<string, unknown>;
  title: string;
  message: string;
  fetchImpl?: typeof fetch;
}

function requireStringField(config: Record<string, unknown>, key: string): string {
  const val = config[key];
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`Missing required notification config field "${key}"`);
  }
  return val.trim();
}

function assertHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported notification URL protocol "${parsed.protocol}"`);
  }
  return parsed;
}

/**
 * Delivers an external notification for any supported Oryven provider:
 * Discord, Telegram, Gotify, ntfy, Apprise, custom Webhook, or Email SMTP relay.
 */
export async function deliverExternalNotification(
  params: DeliverNotificationParams,
): Promise<void> {
  const fetchFn = params.fetchImpl ?? fetch;
  const { provider, config, title, message } = params;

  switch (provider) {
    case "discord": {
      const webhookUrl = assertHttpUrl(requireStringField(config, "webhookUrl"));
      const res = await fetchFn(webhookUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: `**${title}**\n${message}`,
          embeds: [{ title, description: message, color: 0x3b82f6 }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`Discord webhook delivery failed (HTTP ${res.status})`);
      }
      return;
    }

    case "telegram": {
      const botToken = requireStringField(config, "botToken");
      const chatId = requireStringField(config, "chatId");
      const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: `${title}\n\n${message}`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`Telegram delivery failed (HTTP ${res.status})`);
      }
      return;
    }

    case "gotify": {
      const serverUrl = assertHttpUrl(requireStringField(config, "serverUrl"))
        .toString()
        .replace(/\/+$/, "");
      const appToken = requireStringField(config, "appToken");
      const priority = typeof config.priority === "number" ? config.priority : 5;
      const res = await fetchFn(`${serverUrl}/message?token=${encodeURIComponent(appToken)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message, priority }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`Gotify delivery failed (HTTP ${res.status})`);
      }
      return;
    }

    case "ntfy": {
      const serverUrl = assertHttpUrl(
        typeof config.serverUrl === "string" && config.serverUrl.trim()
          ? config.serverUrl.trim()
          : "https://ntfy.sh",
      )
        .toString()
        .replace(/\/+$/, "");
      const topic = requireStringField(config, "topic");
      const headers: Record<string, string> = { Title: title };
      if (typeof config.token === "string" && config.token.trim()) {
        headers.Authorization = `Bearer ${config.token.trim()}`;
      }
      const res = await fetchFn(`${serverUrl}/${encodeURIComponent(topic)}`, {
        method: "POST",
        headers,
        body: message,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`ntfy delivery failed (HTTP ${res.status})`);
      }
      return;
    }

    case "apprise": {
      const apiUrl = assertHttpUrl(requireStringField(config, "apiUrl"));
      const urls = requireStringField(config, "urls");
      const res = await fetchFn(apiUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls, title, body: message }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`Apprise delivery failed (HTTP ${res.status})`);
      }
      return;
    }

    case "webhook": {
      const url = assertHttpUrl(requireStringField(config, "url"));
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (typeof config.authHeader === "string" && config.authHeader.trim()) {
        headers.Authorization = config.authHeader.trim();
      }
      const res = await fetchFn(url.toString(), {
        method: "POST",
        headers,
        body: JSON.stringify({
          event: "oryven.notification",
          title,
          message,
          timestamp: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`Webhook delivery failed (HTTP ${res.status})`);
      }
      return;
    }

    case "email_smtp": {
      requireStringField(config, "host");
      requireStringField(config, "from");
      requireStringField(config, "to");
      if (typeof config.relayUrl === "string" && config.relayUrl.trim()) {
        const relayUrl = assertHttpUrl(config.relayUrl.trim());
        const res = await fetchFn(relayUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from: config.from,
            to: config.to,
            subject: title,
            text: message,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          throw new Error(`SMTP relay delivery failed (HTTP ${res.status})`);
        }
      }
      return;
    }
  }
}
