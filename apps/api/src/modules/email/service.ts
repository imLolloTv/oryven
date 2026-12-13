import net from "node:net";
import tls from "node:tls";
import type { Logger } from "@oryven/config";
import {
  type InstanceEmailSettingsRow,
  type OryvenDatabase,
  authActionTokens,
  instanceEmailSettings,
} from "@oryven/database";
import { and, eq, gt, isNull } from "drizzle-orm";
import { generateRandomToken, sha256Hex } from "../auth/crypto.ts";

export type EmailTemplateLocale = "en" | "it";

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

async function sendViaSmtp(
  settings: InstanceEmailSettingsRow,
  msg: EmailMessage,
): Promise<EmailSendResult> {
  if (!settings.smtpHost || !settings.fromAddress) {
    return { delivered: false, provider: "smtp", error: "SMTP host or fromAddress missing" };
  }

  const host = settings.smtpHost;
  const port = settings.smtpPort || 587;
  const secure = settings.smtpSecure;

  return new Promise<EmailSendResult>((resolve) => {
    const socket = secure
      ? tls.connect({ host, port, servername: host, timeout: 10_000 })
      : net.connect({ host, port, timeout: 10_000 });

    let step = 0;
    let buffer = "";
    let settled = false;
    const finish = (res: EmailSendResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    const sendLine = (line: string) => socket.write(`${line}\r\n`);
    const boundary = `oryven-${generateRandomToken(8)}`;
    const mimePayload = [
      `From: "${settings.fromName.replace(/"/g, "")}" <${settings.fromAddress}>`,
      `To: <${msg.to}>`,
      `Subject: ${msg.subject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      'Content-Type: text/plain; charset="utf-8"',
      "",
      msg.text,
      `--${boundary}`,
      'Content-Type: text/html; charset="utf-8"',
      "",
      msg.html,
      `--${boundary}--`,
      ".",
    ].join("\r\n");

    socket.on("timeout", () =>
      finish({ delivered: false, provider: "smtp", error: "SMTP timeout" }),
    );
    socket.on("error", (err: Error) =>
      finish({ delivered: false, provider: "smtp", error: err.message }),
    );
    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      if (!buffer.endsWith("\r\n")) return;
      const code = Number(buffer.slice(0, 3));
      buffer = "";
      if (code >= 400) {
        finish({ delivered: false, provider: "smtp", error: `SMTP error ${code}` });
        return;
      }

      if (step === 0) {
        step = 1;
        sendLine("EHLO oryven.local");
      } else if (step === 1) {
        if (settings.smtpUser && settings.smtpPassword) {
          step = 2;
          const authStr = Buffer.from(`\0${settings.smtpUser}\0${settings.smtpPassword}`).toString(
            "base64",
          );
          sendLine(`AUTH PLAIN ${authStr}`);
        } else {
          step = 3;
          sendLine(`MAIL FROM:<${settings.fromAddress}>`);
        }
      } else if (step === 2) {
        step = 3;
        sendLine(`MAIL FROM:<${settings.fromAddress}>`);
      } else if (step === 3) {
        step = 4;
        sendLine(`RCPT TO:<${msg.to}>`);
      } else if (step === 4) {
        step = 5;
        sendLine("DATA");
      } else if (step === 5) {
        step = 6;
        sendLine(mimePayload);
      } else if (step === 6) {
        sendLine("QUIT");
        finish({ delivered: true, provider: "smtp" });
      }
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
