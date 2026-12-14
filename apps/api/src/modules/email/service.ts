import net from "node:net";
import tls from "node:tls";
import type { Logger } from "@oryven/config";
import {
  authActionTokens,
  type InstanceEmailSettingsRow,
  instanceEmailSettings,
  instanceState,
  type OryvenDatabase,
} from "@oryven/database";
import { and, eq, gt, isNull } from "drizzle-orm";
import { generateRandomToken, sha256Hex } from "../auth/crypto.ts";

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

export async function getInstanceDefaultLocale(db: OryvenDatabase): Promise<EmailTemplateLocale> {
  try {
    const rows = await db
      .select({ defaultLocale: instanceState.defaultLocale })
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    return parseSupportedLocale(rows[0]?.defaultLocale) ?? "en";
  } catch {
    return "en";
  }
}

export async function resolveEffectiveLocale(
  db: OryvenDatabase,
  preferred?: string | null,
  acceptLanguage?: string | null,
): Promise<EmailTemplateLocale> {
  return (
    parseSupportedLocale(preferred) ??
    parseSupportedLocale(acceptLanguage) ??
    (await getInstanceDefaultLocale(db))
  );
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

export function renderLocalizedEmail(
  template:
    | { kind: "password_reset"; resetUrl: string; expiresMinutes: number }
    | { kind: "invite"; inviteUrl: string; label?: string | null }
    | { kind: "approval"; approved: boolean; loginUrl: string }
    | { kind: "welcome"; username: string; appUrl: string }
    | { kind: "test"; appUrl: string },
  locale?: string | null,
): { subject: string; text: string; html: string } {
  const isIt = (locale ?? "en").toLowerCase().startsWith("it");

  if (template.kind === "password_reset") {
    const subject = isIt ? "Reimposta la tua password Oryven" : "Reset your Oryven password";
    const text = isIt
      ? `Hai richiesto la reimpostazione della password su Oryven.\n\nApri questo link entro ${template.expiresMinutes} minuti:\n${template.resetUrl}\n\nSe non hai richiesto tu questa operazione, ignora questa email.`
      : `You requested a password reset on Oryven.\n\nOpen this link within ${template.expiresMinutes} minutes:\n${template.resetUrl}\n\nIf you did not request this, you can safely ignore this email.`;
    const html = `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0e0e10;color:#f4f4f5;border-radius:12px"><h2 style="margin:0 0 12px">${subject}</h2><p style="color:#a1a1aa;line-height:1.5">${
      isIt
        ? `Usa il pulsante qui sotto per scegliere una nuova password (valido per ${template.expiresMinutes} minuti).`
        : `Use the button below to choose a new password (valid for ${template.expiresMinutes} minutes).`
    }</p><p style="margin:20px 0"><a href="${template.resetUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600">${
      isIt ? "Reimposta password" : "Reset password"
    }</a></p><p style="font-size:12px;color:#8e8e98">${
      isIt
        ? "Se non hai richiesto tu il reset, ignora questo messaggio."
        : "If you did not request a reset, ignore this message."
    }</p></div>`;
    return { subject, text, html };
  }

  if (template.kind === "invite") {
    const subject = isIt ? "Sei stato invitato su Oryven" : "You have been invited to Oryven";
    const text = isIt
      ? `Sei stato invitato a creare un account su Oryven${template.label ? ` (${template.label})` : ""}.\n\nRegistrati qui:\n${template.inviteUrl}`
      : `You have been invited to create an account on Oryven${template.label ? ` (${template.label})` : ""}.\n\nRegister here:\n${template.inviteUrl}`;
    const html = `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0e0e10;color:#f4f4f5;border-radius:12px"><h2 style="margin:0 0 12px">${subject}</h2><p style="color:#a1a1aa;line-height:1.5">${
      isIt
        ? "Usa il link di invito personale per completare la registrazione."
        : "Use your personal invite link to complete registration."
    }</p><p style="margin:20px 0"><a href="${template.inviteUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600">${
      isIt ? "Accetta invito" : "Accept invite"
    }</a></p></div>`;
    return { subject, text, html };
  }

  if (template.kind === "approval") {
    const subject = template.approved
      ? isIt
        ? "Il tuo account Oryven è stato approvato"
        : "Your Oryven account has been approved"
      : isIt
        ? "Aggiornamento sulla tua richiesta di registrazione Oryven"
        : "Update on your Oryven registration request";
    const text = template.approved
      ? isIt
        ? `Il tuo account Oryven è stato approvato. Puoi ora accedere qui:\n${template.loginUrl}`
        : `Your Oryven account has been approved. You can now sign in here:\n${template.loginUrl}`
      : isIt
        ? "La tua richiesta di registrazione su questa istanza Oryven non è stata approvata."
        : "Your registration request on this Oryven instance was not approved.";
    const html = `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0e0e10;color:#f4f4f5;border-radius:12px"><h2 style="margin:0 0 12px">${subject}</h2><p style="color:#a1a1aa;line-height:1.5">${text.replace(/\n/g, "<br/>")}</p></div>`;
    return { subject, text, html };
  }

  if (template.kind === "welcome") {
    const subject = isIt ? "Benvenuto su Oryven!" : "Welcome to Oryven!";
    const text = isIt
      ? `Ciao @${template.username},\n\nIl tuo account Oryven è pronto. Accedi qui per iniziare a tracciare film e serie TV:\n${template.appUrl}`
      : `Hi @${template.username},\n\nYour Oryven account is ready. Sign in here to start tracking your movies and TV shows:\n${template.appUrl}`;
    const html = `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0e0e10;color:#f4f4f5;border-radius:12px"><h2 style="margin:0 0 12px">${subject}</h2><p style="color:#a1a1aa;line-height:1.5">${
      isIt
        ? `Ciao @${template.username}, il tuo account Oryven è attivo. Inizia subito a costruire la tua libreria personale.`
        : `Hi @${template.username}, your Oryven account is active. Start building your personal media library now.`
    }</p><p style="margin:20px 0"><a href="${template.appUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600">${
      isIt ? "Apri Oryven" : "Open Oryven"
    }</a></p></div>`;
    return { subject, text, html };
  }

  const subject = isIt ? "Email di test da Oryven" : "Test email from Oryven";
  const text = isIt
    ? `La configurazione email della tua istanza Oryven (${template.appUrl}) funziona correttamente.`
    : `Your Oryven instance (${template.appUrl}) email configuration is working properly.`;
  const html = `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0e0e10;color:#f4f4f5;border-radius:12px"><h2 style="margin:0 0 12px">${subject}</h2><p style="color:#a1a1aa;line-height:1.5">${text}</p></div>`;
  return { subject, text, html };
}

export async function createAuthActionToken(
  db: OryvenDatabase,
  userId: string,
  purpose: "password_reset" | "email_verify",
  ttlMinutes = 30,
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateRandomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

  await db.insert(authActionTokens).values({
    userId,
    purpose,
    tokenHash,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function consumeAuthActionToken(
  db: OryvenDatabase,
  rawToken: string,
  purpose: "password_reset" | "email_verify",
): Promise<{ userId: string } | null> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 16) return null;
  const tokenHash = await sha256Hex(trimmed);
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

function dotStuff(content: string): string {
  return content.replace(/\r?\n/g, "\r\n").replace(/(^|\r\n)\./g, "$1..");
}

async function sendViaSmtp(
  settings: InstanceEmailSettingsRow,
  msg: EmailMessage,
): Promise<EmailSendResult> {
  if (!settings.smtpHost || !settings.fromAddress) {
    return { delivered: false, provider: "smtp", error: "SMTP host or fromAddress missing" };
  }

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

      const boundary = `oryven-${generateRandomToken(8)}`;
      const messageId = `<${generateRandomToken(12)}@${ehloHost}>`;
      const mimePayload = [
        `Date: ${new Date().toUTCString()}`,
        `Message-ID: ${messageId}`,
        `From: "${settings.fromName.replace(/"/g, "")}" <${settings.fromAddress}>`,
        `To: <${msg.to}>`,
        `Subject: ${msg.subject}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        'Content-Type: text/plain; charset="utf-8"',
        "",
        dotStuff(msg.text),
        `--${boundary}`,
        'Content-Type: text/html; charset="utf-8"',
        "",
        dotStuff(msg.html),
        `--${boundary}--`,
        ".",
      ].join("\r\n");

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
