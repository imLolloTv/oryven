import net from "node:net";
import tls from "node:tls";
import type { Logger } from "@oryven/config";
import {
  authActionTokens,
  type InstanceEmailSettingsRow,
  installedPlugins,
  instanceEmailSettings,
  instanceState,
  type OryvenDatabase,
} from "@oryven/database";
import { and, eq, gt, isNull } from "drizzle-orm";
import { generateRandomToken, sha256Hex } from "../auth/crypto.ts";
import { loadActiveLanguagePackDictionary } from "../plugins/language-packs.ts";
import { ORYVEN_LOGO_CID, ORYVEN_LOGO_PNG_BASE64 } from "./logo-asset.ts";
import {
  type EmailTemplatePayload,
  type RenderedEmail,
  renderLocalizedEmail as renderLocalizedEmailSync,
} from "./templates.ts";

export {
  type EmailTemplatePayload,
  escapeHtml,
  type RenderedEmail,
  renderLocalizedEmail,
} from "./templates.ts";

/**
 * Renders a localized email using built-in dictionaries (`en`, `it`) and any active
 * plugin language pack matching `locale`, falling back to `en`.
 */
export async function renderLocalizedEmailWithPacks(
  db: OryvenDatabase,
  template: EmailTemplatePayload,
  locale?: string | null,
): Promise<RenderedEmail> {
  const packDictionary = await loadActiveLanguagePackDictionary(db, locale);
  return renderLocalizedEmailSync(template, locale, packDictionary);
}

export type EmailTemplateLocale = "en" | "it";

const SUPPORTED_LOCALES = new Set<EmailTemplateLocale>(["en", "it"]);

/**
 * Parses a locale code or Accept-Language header into a supported Oryven locale,
 * or returns null when no supported language is matched.
 */
export function parseSupportedLocale(raw?: string | null): EmailTemplateLocale | null {
  if (!raw) return null;
  for (const part of raw.split(",")) {
    const token = part.split(";")[0]?.trim().toLowerCase();
    if (!token) continue;
    const base = token.split("-")[0] as EmailTemplateLocale;
    if (SUPPORTED_LOCALES.has(base)) {
      return base;
    }
  }
  return null;
}

export async function getInstanceDefaultLocale(db: OryvenDatabase): Promise<string> {
  try {
    const rows = await db
      .select({ defaultLocale: instanceState.defaultLocale })
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    const raw = rows[0]?.defaultLocale?.trim().toLowerCase();
    if (!raw) return "en";
    if (raw === "en" || raw === "it") return raw;
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(raw)) return "en";

    // Allow active plugin language packs as instance default locale (#254)
    const activePlugins = await db
      .select({ manifestJson: installedPlugins.manifestJson })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));
    for (const plugin of activePlugins) {
      const manifest = plugin.manifestJson as {
        languagePacks?: Array<{ code?: string }>;
      } | null;
      if (
        Array.isArray(manifest?.languagePacks) &&
        manifest.languagePacks.some((p) => p.code?.trim().toLowerCase() === raw)
      ) {
        return raw;
      }
    }
    return "en";
  } catch {
    return "en";
  }
}

export async function resolveEffectiveLocale(
  db: OryvenDatabase,
  preferred?: string | null,
  acceptLanguage?: string | null,
): Promise<string> {
  const cleanPreferred = preferred?.trim().toLowerCase();
  if (cleanPreferred && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(cleanPreferred)) {
    if (parseSupportedLocale(cleanPreferred)) {
      return parseSupportedLocale(cleanPreferred) ?? "en";
    }
    const pack = await loadActiveLanguagePackDictionary(db, cleanPreferred);
    if (pack) return cleanPreferred;
  }
  return parseSupportedLocale(acceptLanguage) ?? (await getInstanceDefaultLocale(db)) ?? "en";
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: string;
  error?: string;
}

export async function isInstanceEmailEnabled(db: OryvenDatabase): Promise<boolean> {
  try {
    const [row] = await db
      .select({
        enabled: instanceEmailSettings.enabled,
        provider: instanceEmailSettings.provider,
      })
      .from(instanceEmailSettings)
      .where(eq(instanceEmailSettings.id, 1))
      .limit(1);
    return Boolean(row?.enabled && row.provider !== "disabled");
  } catch {
    return false;
  }
}

export async function createAuthActionToken(
  db: OryvenDatabase,
  userId: string,
  purpose: "password_reset" | "email_verify" | "magic_login",
  ttlMinutes = 30,
  binding?: string,
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateRandomToken(32);
  const hashInput = binding ? `${rawToken}:${binding}` : rawToken;
  const tokenHash = await sha256Hex(hashInput);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);

  // Invalidate any previous unconsumed tokens of the same purpose for this user
  // so only the latest issued link remains valid.
  await db
    .update(authActionTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(authActionTokens.userId, userId),
        eq(authActionTokens.purpose, purpose),
        isNull(authActionTokens.consumedAt),
      ),
    );

  await db.insert(authActionTokens).values({
    userId,
    purpose,
    tokenHash,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function invalidateUserAuthActionTokens(
  db: OryvenDatabase,
  userId: string,
): Promise<void> {
  await db
    .update(authActionTokens)
    .set({ consumedAt: new Date() })
    .where(and(eq(authActionTokens.userId, userId), isNull(authActionTokens.consumedAt)));
}

export async function consumeAuthActionToken(
  db: OryvenDatabase,
  rawToken: string,
  purpose: "password_reset" | "email_verify" | "magic_login",
  binding?: string,
): Promise<{ userId: string } | null> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 16) return null;
  const hashInput = binding ? `${trimmed}:${binding}` : trimmed;
  const tokenHash = await sha256Hex(hashInput);
  const now = new Date();

  const updated = await db
    .update(authActionTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(authActionTokens.tokenHash, tokenHash),
        eq(authActionTokens.purpose, purpose),
        isNull(authActionTokens.consumedAt),
        gt(authActionTokens.expiresAt, now),
      ),
    )
    .returning({ userId: authActionTokens.userId });

  return updated[0] ? { userId: updated[0].userId } : null;
}

export function shouldUseImplicitTls(port: number, smtpSecure: boolean): boolean {
  return smtpSecure || port === 465;
}

export interface SmtpResponse {
  code: number;
  lines: string[];
}

/**
 * Extracts a complete RFC 5321 SMTP response from a raw buffer.
 * Multiline responses use `<3 digits>-<text>\r\n` for intermediate lines and
 * `<3 digits> <text>\r\n` (space at index 3) for the final line.
 */
export function extractSmtpResponse(
  buffer: string,
): { response: SmtpResponse; remaining: string } | null {
  const lines: string[] = [];
  let offset = 0;

  while (true) {
    const crlfIdx = buffer.indexOf("\r\n", offset);
    if (crlfIdx === -1) return null;

    const line = buffer.slice(offset, crlfIdx);
    offset = crlfIdx + 2;

    if (line.length < 3 || !/^\d{3}/.test(line)) {
      continue;
    }

    lines.push(line);
    // Final line of SMTP response has space (or nothing) at index 3, not '-'
    if (line.length === 3 || line[3] === " ") {
      return {
        response: {
          code: Number(line.slice(0, 3)),
          lines,
        },
        remaining: buffer.slice(offset),
      };
    }
  }
}

function encodeMimeHeader(value: string): string {
  // RFC 2047 UTF-8 Base64 encoding when header contains non-ASCII characters
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function wrapBase64(b64: string): string {
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join("\r\n");
}

function encodeBase64Body(content: string): string {
  return wrapBase64(Buffer.from(content, "utf8").toString("base64"));
}

export function buildSmtpMimeMessage(params: {
  fromName: string;
  fromAddress: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  ehloHost: string;
}): string {
  const altBoundary = `oryven-alt-${generateRandomToken(8)}`;
  const messageId = `<${generateRandomToken(12)}@${params.ehloHost}>`;
  const hasInlineLogo = params.html.includes(`cid:${ORYVEN_LOGO_CID}`);
  const commonHeaders = [
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    `From: "${params.fromName.replace(/"/g, "")}" <${params.fromAddress}>`,
    `To: <${params.to}>`,
    `Subject: ${encodeMimeHeader(params.subject)}`,
    "MIME-Version: 1.0",
  ];

  const alternativeBody = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodeBase64Body(params.text),
    `--${altBoundary}`,
    'Content-Type: text/html; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodeBase64Body(params.html),
    `--${altBoundary}--`,
  ];

  if (!hasInlineLogo) {
    return [
      ...commonHeaders,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      "",
      ...alternativeBody,
      ".",
    ].join("\r\n");
  }

  const relBoundary = `oryven-rel-${generateRandomToken(8)}`;
  return [
    ...commonHeaders,
    `Content-Type: multipart/related; boundary="${relBoundary}"`,
    "",
    `--${relBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    ...alternativeBody,
    `--${relBoundary}`,
    'Content-Type: image/png; name="oryven-logo.png"',
    "Content-Transfer-Encoding: base64",
    `Content-ID: <${ORYVEN_LOGO_CID}>`,
    'Content-Disposition: inline; filename="oryven-logo.png"',
    "",
    wrapBase64(ORYVEN_LOGO_PNG_BASE64),
    `--${relBoundary}--`,
    ".",
  ].join("\r\n");
}

async function sendViaSmtp(
  settings: InstanceEmailSettingsRow,
  msg: EmailMessage,
): Promise<EmailSendResult> {
  if (!settings.smtpHost || !settings.fromAddress) {
    return { delivered: false, provider: "smtp", error: "SMTP host or fromAddress missing" };
  }

  const fromAddress = settings.fromAddress.trim();
  const host = settings.smtpHost.trim();
  const port = settings.smtpPort || 587;
  const implicitTls = shouldUseImplicitTls(port, settings.smtpSecure);
  const fromDomain = settings.fromAddress.split("@")[1]?.trim() || "oryven.local";
  const ehloHost = /^[a-zA-Z0-9.-]+$/.test(fromDomain) ? fromDomain : "oryven.local";
  const timeoutMs = 20_000;

  return new Promise<EmailSendResult>((resolve) => {
    let activeSocket: net.Socket | tls.TLSSocket = implicitTls
      ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
      : net.connect({ host, port });

    let isTls = implicitTls;
    let buffer = "";
    let settled = false;
    let waitForResponse: ((res: SmtpResponse) => void) | null = null;
    let rejectWaiter: ((err: Error) => void) | null = null;
    const queuedResponses: SmtpResponse[] = [];

    const finish = (res: EmailSendResult) => {
      if (settled) return;
      settled = true;
      try {
        activeSocket.destroy();
      } catch {
        // ignore close errors
      }
      resolve(res);
    };

    const fail = (message: string) => {
      if (rejectWaiter) {
        const rej = rejectWaiter;
        waitForResponse = null;
        rejectWaiter = null;
        rej(new Error(message));
      } else {
        finish({ delivered: false, provider: "smtp", error: message });
      }
    };

    const attachSocketListeners = (sock: net.Socket | tls.TLSSocket) => {
      sock.setTimeout(timeoutMs);
      sock.on("timeout", () => fail("SMTP timeout"));
      sock.on("error", (err: Error) => fail(err.message));
      sock.on("close", () => {
        if (!settled) fail("SMTP connection closed unexpectedly");
      });
      sock.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        while (true) {
          const extracted = extractSmtpResponse(buffer);
          if (!extracted) break;
          buffer = extracted.remaining;
          if (waitForResponse) {
            const cb = waitForResponse;
            waitForResponse = null;
            rejectWaiter = null;
            cb(extracted.response);
          } else {
            queuedResponses.push(extracted.response);
          }
        }
      });
    };

    attachSocketListeners(activeSocket);

    const nextResponse = (): Promise<SmtpResponse> => {
      const queued = queuedResponses.shift();
      if (queued) return Promise.resolve(queued);
      return new Promise<SmtpResponse>((res, rej) => {
        waitForResponse = res;
        rejectWaiter = rej;
      });
    };

    const sendCommand = async (cmd: string): Promise<SmtpResponse> => {
      activeSocket.write(`${cmd}\r\n`);
      return nextResponse();
    };

    const assertCode = (res: SmtpResponse, expected: number[], stepLabel: string) => {
      if (!expected.includes(res.code)) {
        const detail = res.lines[res.lines.length - 1] ?? `SMTP ${res.code}`;
        throw new Error(`${stepLabel} failed: ${detail}`);
      }
    };

    const upgradeToStartTls = (): Promise<void> =>
      new Promise<void>((res, rej) => {
        const prev = activeSocket;
        prev.removeAllListeners("data");
        prev.removeAllListeners("timeout");
        prev.removeAllListeners("error");
        prev.removeAllListeners("close");

        const tlsSock = tls.connect(
          {
            socket: prev,
            servername: host,
            rejectUnauthorized: true,
          },
          () => {
            isTls = true;
            res();
          },
        );
        activeSocket = tlsSock;
        buffer = "";
        attachSocketListeners(tlsSock);
        tlsSock.once("error", (err: Error) => rej(err));
      });

    const runSmtpSession = async () => {
      // 1. Wait for server greeting (220)
      const greeting = await nextResponse();
      assertCode(greeting, [220], "SMTP greeting");

      // 2. EHLO
      let ehlo = await sendCommand(`EHLO ${ehloHost}`);
      assertCode(ehlo, [250], "EHLO");

      // 3. Upgrade via STARTTLS if available and not already TLS
      const supportsStartTls = ehlo.lines.some((line) => /\bSTARTTLS\b/i.test(line));
      if (!isTls && supportsStartTls) {
        const startTlsRes = await sendCommand("STARTTLS");
        assertCode(startTlsRes, [220], "STARTTLS");
        await upgradeToStartTls();
        ehlo = await sendCommand(`EHLO ${ehloHost}`);
        assertCode(ehlo, [250], "EHLO after STARTTLS");
      }

      // 4. Authenticate if credentials are configured
      if (settings.smtpUser && settings.smtpPassword) {
        const authLine = ehlo.lines.find((line) => /\bAUTH\b/i.test(line)) ?? "";
        const supportsPlain = /\bPLAIN\b/i.test(authLine) || !/\bLOGIN\b/i.test(authLine);

        if (supportsPlain) {
          const authStr = Buffer.from(`\0${settings.smtpUser}\0${settings.smtpPassword}`).toString(
            "base64",
          );
          const authRes = await sendCommand(`AUTH PLAIN ${authStr}`);
          assertCode(authRes, [235], "AUTH PLAIN");
        } else {
          const initRes = await sendCommand("AUTH LOGIN");
          assertCode(initRes, [334], "AUTH LOGIN");
          const userRes = await sendCommand(Buffer.from(settings.smtpUser).toString("base64"));
          assertCode(userRes, [334], "AUTH LOGIN username");
          const passRes = await sendCommand(Buffer.from(settings.smtpPassword).toString("base64"));
          assertCode(passRes, [235], "AUTH LOGIN password");
        }
      }

      // 5. Envelope & DATA
      const mailFromRes = await sendCommand(`MAIL FROM:<${settings.fromAddress}>`);
      assertCode(mailFromRes, [250], "MAIL FROM");

      const rcptToRes = await sendCommand(`RCPT TO:<${msg.to}>`);
      assertCode(rcptToRes, [250, 251], "RCPT TO");

      const dataRes = await sendCommand("DATA");
      assertCode(dataRes, [354], "DATA");

      const mimePayload = buildSmtpMimeMessage({
        fromName: settings.fromName,
        fromAddress,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
        ehloHost,
      });

      const bodyRes = await sendCommand(mimePayload);
      assertCode(bodyRes, [250], "DATA commit");

      try {
        activeSocket.write("QUIT\r\n");
      } catch {
        // ignore write errors on close
      }
      finish({ delivered: true, provider: "smtp" });
    };

    void runSmtpSession().catch((err: unknown) => {
      finish({
        delivered: false,
        provider: "smtp",
        error: err instanceof Error ? err.message : "SMTP delivery failed",
      });
    });
  });
}

export async function sendInstanceEmail(
  db: OryvenDatabase,
  logger: Logger,
  msg: EmailMessage,
): Promise<EmailSendResult> {
  const [settings] = await db
    .select()
    .from(instanceEmailSettings)
    .where(eq(instanceEmailSettings.id, 1))
    .limit(1);

  if (!settings || !settings.enabled || settings.provider === "disabled") {
    return { delivered: false, provider: "disabled", error: "Instance email is not enabled" };
  }

  let result: EmailSendResult;
  if (settings.provider === "http_relay" && settings.relayUrl) {
    try {
      const res = await fetch(settings.relayUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(settings.relayApiKey ? { authorization: `Bearer ${settings.relayApiKey}` } : {}),
        },
        body: JSON.stringify({
          from: settings.fromAddress,
          fromName: settings.fromName,
          to: msg.to,
          subject: msg.subject,
          text: msg.text,
          html: msg.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      result = res.ok
        ? { delivered: true, provider: "http_relay" }
        : { delivered: false, provider: "http_relay", error: `HTTP ${res.status}` };
    } catch (err) {
      result = {
        delivered: false,
        provider: "http_relay",
        error: err instanceof Error ? err.message : "Relay error",
      };
    }
  } else if (settings.provider === "smtp") {
    result = await sendViaSmtp(settings, msg);
  } else {
    result = { delivered: false, provider: settings.provider, error: "Unsupported email provider" };
  }

  // Never log tokens, passwords, or email body contents
  logger.info("email.delivery_attempt", {
    provider: result.provider,
    delivered: result.delivered,
    error: result.error,
  });
  return result;
}
