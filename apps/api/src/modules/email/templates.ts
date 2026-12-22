export type EmailTemplatePayload =
  | { kind: "password_reset"; resetUrl: string; expiresMinutes: number; appUrl?: string }
  | { kind: "magic_login"; loginUrl: string; expiresMinutes: number; appUrl?: string }
  | {
      kind: "email_change_confirm";
      confirmUrl: string;
      newEmail: string;
      expiresMinutes: number;
      appUrl?: string;
    }
  | {
      kind: "email_change_notice";
      newEmail: string;
      settingsUrl: string;
      appUrl?: string;
    }
  | { kind: "invite"; inviteUrl: string; label?: string | null; appUrl?: string }
  | { kind: "approval"; approved: boolean; loginUrl: string; appUrl?: string }
  | { kind: "welcome"; username: string; appUrl: string }
  | { kind: "test"; appUrl: string };

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const FONT_DISPLAY =
  "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, Arial, Helvetica, sans-serif";
const FONT_BODY =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif";

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractOrigin(rawUrl?: string | null): string {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).origin.replace(/\/+$/, "");
  } catch {
    return rawUrl.trim().replace(/\/+$/, "");
  }
}

function renderHeading(text: string): string {
  return `<h1 class="ory-display" style="margin:0 0 14px;font-family:${FONT_DISPLAY};font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#f2ede4;line-height:1.25;">${escapeHtml(text)}</h1>`;
}

function renderStatusPill(label: string, tone: "blue" | "emerald" | "rose"): string {
  const palette =
    tone === "emerald"
      ? { bg: "#0f2419", border: "#1f4d35", text: "#5fb384" }
      : tone === "rose"
        ? { bg: "#291210", border: "#5c251f", text: "#f08375" }
        : { bg: "#261c0a", border: "#5c4212", text: "#f2b632" };
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">
      <tr>
        <td style="padding:4px 11px;border-radius:999px;background-color:${palette.bg};border:1px solid ${palette.border};font-family:${FONT_BODY};font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${palette.text};">
          ${escapeHtml(label)}
        </td>
      </tr>
    </table>`;
}

function renderInfoCard(rows: Array<{ label: string; value: string }>): string {
  const rowsHtml = rows
    .map(
      (row, idx) =>
        `<div style="font-family:${FONT_BODY};${idx > 0 ? "margin-top:6px;" : ""}"><span style="font-family:${FONT_BODY};color:#787166;">${escapeHtml(row.label)}:</span> <strong style="font-family:${FONT_BODY};color:#f2ede4;font-weight:600;">${escapeHtml(row.value)}</strong></div>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;background-color:#191714;border:1px solid #2a2722;border-radius:10px;font-family:${FONT_BODY};">
      <tr>
        <td style="padding:14px 16px;font-family:${FONT_BODY};font-size:13px;line-height:1.65;color:#a8a093;">
          ${rowsHtml}
        </td>
      </tr>
    </table>`;
}

function renderCtaButton(params: { href: string; label: string; margin?: string }): string {
  const safeHref = escapeHtml(params.href);
  const safeLabel = escapeHtml(params.label);
  const margin = params.margin ?? "0 0 26px";
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:${margin};">
      <tr>
        <td style="border-radius:999px;background-color:#e5a00d;font-family:${FONT_DISPLAY};">
          <a href="${safeHref}" class="ory-display" style="display:inline-block;padding:12px 26px;font-family:${FONT_DISPLAY};font-size:14px;font-weight:700;color:#0b0a09;text-decoration:none;border-radius:999px;">
            ${safeLabel}
          </a>
        </td>
      </tr>
    </table>`;
}

function renderFallbackLink(url: string, isIt: boolean): string {
  const safeUrl = escapeHtml(url);
  const hint = isIt
    ? "Se il pulsante non si apre, copia questo link nel browser:"
    : "If the button doesn&rsquo;t open, copy and paste this link into your browser:";
  return `<p style="margin:0;font-family:${FONT_BODY};font-size:12px;line-height:1.6;color:#787166;word-break:break-all;">
      ${hint}<br />
      <a href="${safeUrl}" style="font-family:${FONT_BODY};color:#e5a00d;text-decoration:none;">${safeUrl}</a>
    </p>`;
}

function renderEmailShell(params: {
  lang: "en" | "it";
  title: string;
  preheader: string;
  appUrl?: string;
  bodyHtml: string;
  footerText: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safePreheader = escapeHtml(params.preheader);
  const safeFooter = escapeHtml(params.footerText);
  const cleanAppUrl = extractOrigin(params.appUrl);
  const hostLabel = cleanAppUrl ? cleanAppUrl.replace(/^https?:\/\//i, "") : "Oryven";

  const isPublicHttps = cleanAppUrl.toLowerCase().startsWith("https://");
  const logoHtml = isPublicHttps
    ? `<img src="${escapeHtml(cleanAppUrl)}/icons/icon-192.png" width="28" height="28" alt="Oryven" style="display:block;width:28px;height:28px;border:0;border-radius:7px;outline:none;text-decoration:none;" />`
    : `<div style="width:28px;height:28px;line-height:26px;text-align:center;border-radius:7px;background-color:#191714;border:1px solid #e5a00d;font-family:${FONT_DISPLAY};font-size:15px;font-weight:800;color:#e5a00d;">O</div>`;

  const brandHeaderHtml = `<table role="presentation" cellspacing="0" cellpadding="0" border="0">
        <tr>
          <td style="vertical-align:middle;padding-right:10px;">
            ${logoHtml}
          </td>
          <td style="vertical-align:middle;">
            <span class="ory-display" style="font-family:${FONT_DISPLAY};font-size:19px;font-weight:700;letter-spacing:-0.025em;color:#f2ede4;line-height:1;">Oryven</span>
          </td>
        </tr>
      </table>`;

  return `<!doctype html>
<html lang="${params.lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${safeTitle}</title>
  <!--[if !mso]><!-->
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap');
    body, table, td, p, a { font-family: ${FONT_BODY}; }
    h1, .ory-display { font-family: ${FONT_DISPLAY}; }
  </style>
  <!--<![endif]-->
  <!--[if mso]>
  <style>
    body, table, td, p, a, h1, span, div { font-family: Arial, Helvetica, sans-serif !important; }
  </style>
  <![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#0b0a09;color:#f2ede4;font-family:${FONT_BODY};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-family:${FONT_BODY};">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0b0a09;padding:40px 16px;font-family:${FONT_BODY};">
    <tr>
      <td align="center" style="font-family:${FONT_BODY};">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#131210;border:1px solid #26231e;border-radius:16px;overflow:hidden;font-family:${FONT_BODY};">
          <tr>
            <td style="padding:24px 32px 20px;border-bottom:1px solid #22201c;font-family:${FONT_DISPLAY};">
              ${brandHeaderHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:32px 32px 28px;font-family:${FONT_BODY};">
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;border-top:1px solid #22201c;font-family:${FONT_BODY};font-size:12px;line-height:1.6;color:#787166;">
              ${safeFooter}
            </td>
          </tr>
        </table>
        <p style="margin:18px 0 0;font-family:${FONT_BODY};font-size:12px;color:#5c564d;">
          ${
            cleanAppUrl
              ? `<a href="${escapeHtml(cleanAppUrl)}" style="font-family:${FONT_BODY};color:#787166;text-decoration:none;">${escapeHtml(hostLabel)}</a>`
              : "Oryven"
          }
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderLocalizedEmail(
  template: EmailTemplatePayload,
  locale?: string | null,
): RenderedEmail {
  const isIt = (locale ?? "en").toLowerCase().startsWith("it");
  const lang: "en" | "it" = isIt ? "it" : "en";

  if (template.kind === "password_reset") {
    const appUrl = template.appUrl ?? extractOrigin(template.resetUrl);
    const subject = isIt ? "Reimposta la tua password Oryven" : "Reset your Oryven password";
    const text = isIt
      ? [
          "Abbiamo ricevuto una richiesta per reimpostare la password del tuo account Oryven.",
          "",
          `Apri questo link entro ${template.expiresMinutes} minuti per scegliere una nuova password:`,
          template.resetUrl,
          "",
          "Se non hai richiesto tu questa operazione, puoi ignorare questa email: la tua password attuale resterà invariata.",
          "",
          "— Oryven",
        ].join("\n")
      : [
          "We received a request to reset the password for your Oryven account.",
          "",
          `Open this link within ${template.expiresMinutes} minutes to choose a new password:`,
          template.resetUrl,
          "",
          "If you did not request this, you can safely ignore this email — your current password will remain unchanged.",
          "",
          "— Oryven",
        ].join("\n");

    const bodyHtml = `
      ${renderHeading(isIt ? "Reimposta la tua password" : "Reset your password")}
      <p style="margin:0 0 16px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${
          isIt
            ? "Abbiamo ricevuto una richiesta di recupero password per il tuo account Oryven."
            : "We received a password reset request for your Oryven account."
        }
      </p>
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${
          isIt
            ? `Usa il pulsante qui sotto per scegliere una nuova password. Il link resta valido per ${template.expiresMinutes} minuti ed &egrave; utilizzabile una sola volta.`
            : `Use the button below to choose a new password. This link stays valid for ${template.expiresMinutes} minutes and can only be used once.`
        }
      </p>
      ${renderCtaButton({
        href: template.resetUrl,
        label: isIt ? "Reimposta password" : "Reset password",
      })}
      ${renderFallbackLink(template.resetUrl, isIt)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: isIt
        ? `Link valido per ${template.expiresMinutes} minuti per reimpostare la tua password su Oryven.`
        : `One-time link valid for ${template.expiresMinutes} minutes to reset your Oryven password.`,
      appUrl,
      bodyHtml,
      footerText: isIt
        ? "Se non hai richiesto tu il reset della password, ignora questa email: la tua password attuale resterà invariata."
        : "If you did not request a password reset, you can safely ignore this email — your current password will remain unchanged.",
    });

    return { subject, text, html };
  }

  if (template.kind === "magic_login") {
    const appUrl = template.appUrl ?? extractOrigin(template.loginUrl);
    const subject = isIt ? "Il tuo link di accesso a Oryven" : "Your Oryven sign-in link";
    const text = isIt
      ? [
          "Usa questo link monouso per accedere al tuo account Oryven senza password:",
          "",
          template.loginUrl,
          "",
          `Il link scade tra ${template.expiresMinutes} minuti ed è utilizzabile una sola volta.`,
          "Se non hai richiesto questo accesso, puoi ignorare questa email.",
          "",
          "— Oryven",
        ].join("\n")
      : [
          "Use this one-time link to sign in to your Oryven account without a password:",
          "",
          template.loginUrl,
          "",
          `This link expires in ${template.expiresMinutes} minutes and can only be used once.`,
          "If you did not request this sign-in link, you can safely ignore this email.",
          "",
          "— Oryven",
        ].join("\n");

    const bodyHtml = `
      ${renderStatusPill(isIt ? "Accesso senza password" : "Passwordless sign-in", "blue")}
      ${renderHeading(isIt ? "Accedi al tuo account Oryven" : "Sign in to your Oryven account")}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${
          isIt
            ? "Abbiamo ricevuto una richiesta di accesso rapido via email per il tuo account."
            : "We received a request to sign in to your account with a one-time magic link."
        }
      </p>
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${
          isIt
            ? `Clicca il pulsante qui sotto per accedere subito. Il link scade tra ${template.expiresMinutes} minuti ed &egrave; monouso.`
            : `Click the button below to sign in immediately. This link expires in ${template.expiresMinutes} minutes and can only be used once.`
        }
      </p>
      ${renderCtaButton({
        href: template.loginUrl,
        label: isIt ? "Accedi a Oryven" : "Sign in to Oryven",
      })}
      ${renderFallbackLink(template.loginUrl, isIt)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: isIt
        ? `Link monouso valido per ${template.expiresMinutes} minuti per accedere a Oryven.`
        : `One-time sign-in link valid for ${template.expiresMinutes} minutes.`,
      appUrl,
      bodyHtml,
      footerText: isIt
        ? "Se non hai richiesto questo accesso, puoi ignorare questa email in tutta sicurezza."
        : "If you did not request this sign-in link, you can safely ignore this email.",
    });

    return { subject, text, html };
  }

  if (template.kind === "email_change_confirm") {
    const appUrl = template.appUrl ?? extractOrigin(template.confirmUrl);
    const subject = isIt
      ? "Conferma il tuo nuovo indirizzo email su Oryven"
      : "Confirm your new Oryven email address";
    const text = isIt
      ? [
          `Hai richiesto di cambiare l'indirizzo email del tuo account Oryven in ${template.newEmail}.`,
          "",
          "Clicca il link qui sotto per confermare il nuovo indirizzo email:",
          template.confirmUrl,
          "",
          `Il link scade tra ${template.expiresMinutes} minuti ed è utilizzabile una sola volta.`,
          "Se non hai richiesto tu questa modifica, ignora questa email.",
          "",
          "— Oryven",
        ].join("\n")
      : [
          `You requested to change your Oryven account email address to ${template.newEmail}.`,
          "",
          "Click the link below to confirm your new email address:",
          template.confirmUrl,
          "",
          `This link expires in ${template.expiresMinutes} minutes and can only be used once.`,
          "If you did not request this change, you can safely ignore this email.",
          "",
          "— Oryven",
        ].join("\n");

    const bodyHtml = `
      ${renderStatusPill(isIt ? "Conferma email" : "Email confirmation", "blue")}
      ${renderHeading(isIt ? "Conferma la tua nuova email" : "Confirm your new email")}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${
          isIt
            ? "Hai richiesto di associare questo indirizzo email al tuo account Oryven."
            : "You requested to associate this email address with your Oryven account."
        }
      </p>
      ${renderInfoCard([{ label: isIt ? "Nuova email" : "New email", value: template.newEmail }])}
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${
          isIt
            ? `Clicca il pulsante qui sotto per completare il cambio. Il link resta valido per ${template.expiresMinutes} minuti.`
            : `Click the button below to complete the change. This link stays valid for ${template.expiresMinutes} minutes.`
        }
      </p>
      ${renderCtaButton({
        href: template.confirmUrl,
        label: isIt ? "Conferma nuova email" : "Confirm new email",
      })}
      ${renderFallbackLink(template.confirmUrl, isIt)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: isIt
        ? `Conferma ${template.newEmail} come nuova email del tuo account Oryven.`
        : `Confirm ${template.newEmail} as your new Oryven account email.`,
      appUrl,
      bodyHtml,
      footerText: isIt
        ? "Se non hai richiesto tu il cambio email, ignora questa email: il tuo account non verrà modificato."
        : "If you did not request an email change, you can safely ignore this email.",
    });

    return { subject, text, html };
  }

  if (template.kind === "email_change_notice") {
    const appUrl = template.appUrl ?? extractOrigin(template.settingsUrl);
    const subject = isIt
      ? "Richiesta di cambio email sul tuo account Oryven"
      : "Email change requested on your Oryven account";
    const text = isIt
      ? [
          `È stata avviata una richiesta per cambiare l'indirizzo email del tuo account Oryven in ${template.newEmail}.`,
          "",
          "Il cambio diventerà effettivo solo dopo la conferma del link inviato al nuovo indirizzo.",
          "Se non sei stato tu, accedi subito alle impostazioni del tuo account per cambiare la password e revocare le sessioni attive:",
          template.settingsUrl,
          "",
          "— Oryven",
        ].join("\n")
      : [
          `A request was started to change your Oryven account email address to ${template.newEmail}.`,
          "",
          "The change will only take effect after the confirmation link sent to the new address is clicked.",
          "If this was not you, open your account settings right away to change your password and revoke active sessions:",
          template.settingsUrl,
          "",
          "— Oryven",
        ].join("\n");

    const bodyHtml = `
      ${renderStatusPill(isIt ? "Avviso di sicurezza" : "Security notice", "rose")}
      ${renderHeading(isIt ? "Richiesta di cambio email" : "Email change requested")}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${
          isIt
            ? "Qualcuno ha richiesto di cambiare l'indirizzo email associato al tuo account Oryven."
            : "Someone requested to change the email address associated with your Oryven account."
        }
      </p>
      ${renderInfoCard([
        {
          label: isIt ? "Nuovo indirizzo richiesto" : "Requested new email",
          value: template.newEmail,
        },
      ])}
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${
          isIt
            ? "La tua email attuale rester&agrave; attiva finch&eacute; il nuovo indirizzo non verr&agrave; confermato. Se non sei stato tu, cambia subito la password e revoca le altre sessioni."
            : "Your current email will remain active until the new address is confirmed. If this was not you, change your password and revoke other sessions immediately."
        }
      </p>
      ${renderCtaButton({
        href: template.settingsUrl,
        label: isIt ? "Apri impostazioni sicurezza" : "Review account security",
      })}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: isIt
        ? `Richiesto cambio email verso ${template.newEmail} sul tuo account Oryven.`
        : `Email change to ${template.newEmail} requested on your Oryven account.`,
      appUrl,
      bodyHtml,
      footerText: isIt
        ? "Se hai avviato tu questa modifica, non devi fare nulla su questa casella: conferma il link nella nuova email."
        : "If you initiated this change, no action is needed here — just confirm the link in your new inbox.",
    });

    return { subject, text, html };
  }

  if (template.kind === "invite") {
    const appUrl = template.appUrl ?? extractOrigin(template.inviteUrl);
    const hostLabel = appUrl ? appUrl.replace(/^https?:\/\//i, "") : "Oryven";
    const subject = isIt ? "Sei stato invitato su Oryven" : "You have been invited to Oryven";
    const text = isIt
      ? [
          `Sei stato invitato a creare un account su Oryven${template.label ? ` (${template.label})` : ""}.`,
          "",
          "Usa il tuo link personale per completare la registrazione:",
          template.inviteUrl,
          "",
          "Se non ti aspettavi questo invito, puoi ignorare questa email.",
          "",
          "— Oryven",
        ].join("\n")
      : [
          `You have been invited to create an account on Oryven${template.label ? ` (${template.label})` : ""}.`,
          "",
          "Use your personal link to complete registration:",
          template.inviteUrl,
          "",
          "If you were not expecting this invitation, you can safely ignore this email.",
          "",
          "— Oryven",
        ].join("\n");

    const infoRows: Array<{ label: string; value: string }> = [
      { label: isIt ? "Istanza" : "Instance", value: hostLabel },
    ];
    if (template.label?.trim()) {
      infoRows.push({ label: isIt ? "Invito" : "Invitation", value: template.label.trim() });
    }

    const bodyHtml = `
      ${renderStatusPill(isIt ? "Invito personale" : "Personal invitation", "blue")}
      ${renderHeading(isIt ? "Sei stato invitato su Oryven" : "You have been invited to Oryven")}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${
          isIt
            ? "Un amministratore ti ha invitato a unirti a questa istanza Oryven per tracciare film, serie TV, collezioni e valutazioni."
            : "An administrator has invited you to join this Oryven instance to track your movies, TV shows, collections, and ratings."
        }
      </p>
      ${renderInfoCard(infoRows)}
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${
          isIt
            ? "Usa il pulsante qui sotto per creare il tuo account personale."
            : "Use the button below to create your personal account."
        }
      </p>
      ${renderCtaButton({
        href: template.inviteUrl,
        label: isIt ? "Accetta invito" : "Accept invitation",
      })}
      ${renderFallbackLink(template.inviteUrl, isIt)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: isIt
        ? "Usa il tuo link di invito personale per creare un account su Oryven."
        : "Use your personal invite link to create your Oryven account.",
      appUrl,
      bodyHtml,
      footerText: isIt
        ? "Se non ti aspettavi questo invito, puoi ignorare tranquillamente questa email."
        : "If you were not expecting this invitation, you can safely ignore this email.",
    });

    return { subject, text, html };
  }

  if (template.kind === "approval") {
    const appUrl = template.appUrl ?? extractOrigin(template.loginUrl);
    const subject = template.approved
      ? isIt
        ? "Il tuo account Oryven è stato approvato"
        : "Your Oryven account has been approved"
      : isIt
        ? "Aggiornamento sulla tua richiesta di registrazione Oryven"
        : "Update on your Oryven registration request";

    const text = template.approved
      ? isIt
        ? [
            "Il tuo account Oryven è stato approvato da un amministratore.",
            "",
            "Puoi ora accedere qui:",
            template.loginUrl,
            "",
            "— Oryven",
          ].join("\n")
        : [
            "Your Oryven account has been approved by an administrator.",
            "",
            "You can now sign in here:",
            template.loginUrl,
            "",
            "— Oryven",
          ].join("\n")
      : isIt
        ? [
            "La tua richiesta di registrazione su questa istanza Oryven non è stata approvata.",
            "",
            "Se ritieni si tratti di un errore, contatta l'amministratore dell'istanza.",
            "",
            "— Oryven",
          ].join("\n")
        : [
            "Your registration request on this Oryven instance was not approved.",
            "",
            "If you believe this was a mistake, please contact the instance administrator.",
            "",
            "— Oryven",
          ].join("\n");

    const bodyHtml = template.approved
      ? `
        ${renderStatusPill(isIt ? "Account approvato" : "Account approved", "emerald")}
        ${renderHeading(isIt ? "Il tuo account è pronto" : "Your account is ready")}
        <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
          ${
            isIt
              ? "Un amministratore ha approvato la tua registrazione su Oryven. Puoi accedere subito e iniziare a costruire la tua libreria."
              : "An administrator has approved your registration on Oryven. You can sign in now and start building your library."
          }
        </p>
        ${renderCtaButton({
          href: template.loginUrl,
          label: isIt ? "Accedi a Oryven" : "Sign in to Oryven",
        })}
        ${renderFallbackLink(template.loginUrl, isIt)}
      `
      : `
        ${renderStatusPill(isIt ? "Richiesta non approvata" : "Request not approved", "rose")}
        ${renderHeading(isIt ? "Aggiornamento sulla registrazione" : "Registration update")}
        <p style="margin:0 0 14px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
          ${
            isIt
              ? "La tua richiesta di registrazione su questa istanza Oryven non &egrave; stata approvata."
              : "Your registration request on this Oryven instance was not approved."
          }
        </p>
        <p style="margin:0;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
          ${
            isIt
              ? "Se ritieni si tratti di un errore, contatta direttamente l&apos;amministratore dell&apos;istanza."
              : "If you believe this was a mistake, please reach out to the instance administrator directly."
          }
        </p>
      `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: template.approved
        ? isIt
          ? "Il tuo account Oryven è stato approvato. Accedi ora."
          : "Your Oryven account has been approved. Sign in now."
        : isIt
          ? "Aggiornamento sullo stato della tua richiesta di registrazione su Oryven."
          : "An update on your Oryven registration request.",
      appUrl,
      bodyHtml,
      footerText: isIt
        ? "Notifica automatica sullo stato dell'account inviata dalla tua istanza Oryven."
        : "Automated account status notification sent by your Oryven instance.",
    });

    return { subject, text, html };
  }

  if (template.kind === "welcome") {
    const cleanAppUrl = extractOrigin(template.appUrl);
    const hostLabel = cleanAppUrl ? cleanAppUrl.replace(/^https?:\/\//i, "") : "Oryven";
    const safeUser = escapeHtml(template.username);
    const subject = isIt ? "Benvenuto su Oryven!" : "Welcome to Oryven!";
    const text = isIt
      ? [
          `Ciao @${template.username},`,
          "",
          "Il tuo account Oryven è attivo. Inizia subito a tracciare film, serie TV, valutazioni e collezioni:",
          template.appUrl,
          "",
          "— Oryven",
        ].join("\n")
      : [
          `Hi @${template.username},`,
          "",
          "Your Oryven account is active. Start tracking your movies, TV shows, ratings, and collections:",
          template.appUrl,
          "",
          "— Oryven",
        ].join("\n");

    const bodyHtml = `
      ${renderHeading(isIt ? "Benvenuto su Oryven" : "Welcome to Oryven")}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${
          isIt
            ? `Ciao <strong style="font-family:${FONT_BODY};color:#f2ede4;font-weight:600;">@${safeUser}</strong>, il tuo account Oryven &egrave; pronto. La tua libreria, watchlist, valutazioni e cronologia restano sempre private nel tuo account.`
            : `Hi <strong style="font-family:${FONT_BODY};color:#f2ede4;font-weight:600;">@${safeUser}</strong>, your Oryven account is ready. Your library, watchlist, ratings, and watch history stay private to your account.`
        }
      </p>
      ${renderInfoCard([
        { label: isIt ? "Nome utente" : "Username", value: `@${template.username}` },
        { label: isIt ? "Istanza" : "Instance", value: hostLabel },
      ])}
      ${renderCtaButton({
        href: template.appUrl,
        label: isIt ? "Apri Oryven" : "Open Oryven",
      })}
      ${renderFallbackLink(template.appUrl, isIt)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: isIt
        ? `Ciao @${template.username}, il tuo account Oryven è pronto.`
        : `Hi @${template.username}, your Oryven account is ready.`,
      appUrl: template.appUrl,
      bodyHtml,
      footerText: isIt
        ? "Hai ricevuto questa email perché è stato creato un account con questo indirizzo su Oryven."
        : "You received this email because an Oryven account was created with this address.",
    });

    return { subject, text, html };
  }

  // Test email
  const cleanAppUrl = extractOrigin(template.appUrl);
  const adminUrl = cleanAppUrl ? `${cleanAppUrl}/admin` : template.appUrl;
  const hostLabel = cleanAppUrl ? cleanAppUrl.replace(/^https?:\/\//i, "") : template.appUrl;
  const timestamp = new Date().toLocaleString(isIt ? "it-IT" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const subject = isIt
    ? "Configurazione email verificata — Oryven"
    : "Email configuration verified — Oryven";
  const text = isIt
    ? [
        `La configurazione email della tua istanza Oryven (${template.appUrl}) funziona correttamente.`,
        `Verifica eseguita il ${timestamp} UTC.`,
        "",
        "— Oryven",
      ].join("\n")
    : [
        `Your Oryven instance (${template.appUrl}) email configuration is working properly.`,
        `Verified at ${timestamp} UTC.`,
        "",
        "— Oryven",
      ].join("\n");

  const bodyHtml = `
    ${renderStatusPill(isIt ? "Consegna verificata" : "Delivery verified", "emerald")}
    ${renderHeading(isIt ? "Servizio email configurato correttamente" : "Email delivery verified")}
    <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
      ${
        isIt
          ? "La tua istanza Oryven comunica correttamente con il provider email ed &egrave; pronta per inviare reset password, inviti e notifiche di approvazione."
          : "Your Oryven instance is communicating properly with the email provider and is ready to send password resets, invitations, and approval notifications."
      }
    </p>
    ${renderInfoCard([
      { label: isIt ? "Istanza" : "Instance", value: hostLabel },
      { label: isIt ? "Verificato il" : "Verified at", value: `${timestamp} UTC` },
    ])}
    ${renderCtaButton({
      href: adminUrl,
      label: isIt ? "Apri Amministrazione" : "Open Administration",
      margin: "0",
    })}
  `;

  const html = renderEmailShell({
    lang,
    title: subject,
    preheader: isIt
      ? "La configurazione email della tua istanza Oryven è attiva."
      : "Your Oryven instance email configuration is active.",
    appUrl: template.appUrl,
    bodyHtml,
    footerText: isIt
      ? "Email di verifica inviata dal pannello di amministrazione di Oryven."
      : "Verification email sent from the Oryven administration panel.",
  });

  return { subject, text, html };
}
