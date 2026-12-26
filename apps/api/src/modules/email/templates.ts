import { translateFromDictionaries } from "@oryven/shared";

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

const FONT_DISPLAY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif";
const FONT_BODY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif";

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

function normalizeEmailLang(locale?: string | null): string {
  const cleaned = locale?.trim().toLowerCase() ?? "en";
  if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(cleaned)) {
    return cleaned.split("-")[0] ?? "en";
  }
  return "en";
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

function renderFallbackLink(url: string, hint: string): string {
  const safeUrl = escapeHtml(url);
  return `<p style="margin:0;font-family:${FONT_BODY};font-size:12px;line-height:1.6;color:#787166;word-break:break-all;">
      ${escapeHtml(hint)}<br />
      <a href="${safeUrl}" style="font-family:${FONT_BODY};color:#e5a00d;text-decoration:none;">${safeUrl}</a>
    </p>`;
}

function renderEmailShell(params: {
  lang: string;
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
<html lang="${escapeHtml(params.lang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${safeTitle}</title>
  <style>
    body, table, td, p, a { font-family: ${FONT_BODY}; }
    h1, .ory-display { font-family: ${FONT_DISPLAY}; }
  </style>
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
  packDictionary?: Record<string, unknown> | null,
): RenderedEmail {
  const resolvedLocale = locale?.trim() || "en";
  const lang = normalizeEmailLang(resolvedLocale);
  const tr = (key: string, params?: Record<string, string | number>): string =>
    translateFromDictionaries(`emails.${key}`, resolvedLocale, params, packDictionary) ?? key;

  const fallbackHint = tr("fallbackLinkHint");

  if (template.kind === "password_reset") {
    const appUrl = template.appUrl ?? extractOrigin(template.resetUrl);
    const params = { expiresMinutes: template.expiresMinutes };
    const subject = tr("passwordResetSubject");
    const text = [
      tr("passwordResetTextIntro"),
      "",
      tr("passwordResetTextAction", params),
      template.resetUrl,
      "",
      tr("passwordResetTextFooter"),
      "",
      "— Oryven",
    ].join("\n");

    const bodyHtml = `
      ${renderHeading(tr("passwordResetHeading"))}
      <p style="margin:0 0 16px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${escapeHtml(tr("passwordResetIntro"))}
      </p>
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${escapeHtml(tr("passwordResetHtmlAction", params))}
      </p>
      ${renderCtaButton({ href: template.resetUrl, label: tr("passwordResetCta") })}
      ${renderFallbackLink(template.resetUrl, fallbackHint)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: tr("passwordResetPreheader", params),
      appUrl,
      bodyHtml,
      footerText: tr("passwordResetFooter"),
    });

    return { subject, text, html };
  }

  if (template.kind === "magic_login") {
    const appUrl = template.appUrl ?? extractOrigin(template.loginUrl);
    const params = { expiresMinutes: template.expiresMinutes };
    const subject = tr("magicLoginSubject");
    const text = [
      tr("magicLoginTextIntro"),
      "",
      template.loginUrl,
      "",
      tr("magicLoginTextExpires", params),
      tr("magicLoginFooter"),
      "",
      "— Oryven",
    ].join("\n");

    const bodyHtml = `
      ${renderStatusPill(tr("magicLoginPill"), "blue")}
      ${renderHeading(tr("magicLoginHeading"))}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${escapeHtml(tr("magicLoginHtmlIntro"))}
      </p>
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${escapeHtml(tr("magicLoginHtmlAction", params))}
      </p>
      ${renderCtaButton({ href: template.loginUrl, label: tr("magicLoginCta") })}
      ${renderFallbackLink(template.loginUrl, fallbackHint)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: tr("magicLoginPreheader", params),
      appUrl,
      bodyHtml,
      footerText: tr("magicLoginFooter"),
    });

    return { subject, text, html };
  }

  if (template.kind === "email_change_confirm") {
    const appUrl = template.appUrl ?? extractOrigin(template.confirmUrl);
    const params = { newEmail: template.newEmail, expiresMinutes: template.expiresMinutes };
    const subject = tr("emailChangeConfirmSubject");
    const text = [
      tr("emailChangeConfirmTextIntro", params),
      "",
      tr("emailChangeConfirmTextAction"),
      template.confirmUrl,
      "",
      tr("emailChangeConfirmTextExpires", params),
      tr("emailChangeConfirmTextIgnore"),
      "",
      "— Oryven",
    ].join("\n");

    const bodyHtml = `
      ${renderStatusPill(tr("emailChangeConfirmPill"), "blue")}
      ${renderHeading(tr("emailChangeConfirmHeading"))}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${escapeHtml(tr("emailChangeConfirmHtmlIntro"))}
      </p>
      ${renderInfoCard([{ label: tr("emailChangeConfirmNewEmailLabel"), value: template.newEmail }])}
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${escapeHtml(tr("emailChangeConfirmHtmlAction", params))}
      </p>
      ${renderCtaButton({ href: template.confirmUrl, label: tr("emailChangeConfirmCta") })}
      ${renderFallbackLink(template.confirmUrl, fallbackHint)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: tr("emailChangeConfirmPreheader", params),
      appUrl,
      bodyHtml,
      footerText: tr("emailChangeConfirmFooter"),
    });

    return { subject, text, html };
  }

  if (template.kind === "email_change_notice") {
    const appUrl = template.appUrl ?? extractOrigin(template.settingsUrl);
    const params = { newEmail: template.newEmail };
    const subject = tr("emailChangeNoticeSubject");
    const text = [
      tr("emailChangeNoticeTextIntro", params),
      "",
      tr("emailChangeNoticeTextPending"),
      tr("emailChangeNoticeTextWarning"),
      template.settingsUrl,
      "",
      "— Oryven",
    ].join("\n");

    const bodyHtml = `
      ${renderStatusPill(tr("emailChangeNoticePill"), "rose")}
      ${renderHeading(tr("emailChangeNoticeHeading"))}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${escapeHtml(tr("emailChangeNoticeHtmlIntro"))}
      </p>
      ${renderInfoCard([
        { label: tr("emailChangeNoticeRequestedEmailLabel"), value: template.newEmail },
      ])}
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${escapeHtml(tr("emailChangeNoticeHtmlWarning"))}
      </p>
      ${renderCtaButton({ href: template.settingsUrl, label: tr("emailChangeNoticeCta") })}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: tr("emailChangeNoticePreheader", params),
      appUrl,
      bodyHtml,
      footerText: tr("emailChangeNoticeFooter"),
    });

    return { subject, text, html };
  }

  if (template.kind === "invite") {
    const appUrl = template.appUrl ?? extractOrigin(template.inviteUrl);
    const hostLabel = appUrl ? appUrl.replace(/^https?:\/\//i, "") : "Oryven";
    const labelSuffix = template.label ? ` (${template.label})` : "";
    const subject = tr("inviteSubject");
    const text = [
      tr("inviteTextIntro", { labelSuffix }),
      "",
      tr("inviteTextAction"),
      template.inviteUrl,
      "",
      tr("inviteTextIgnore"),
      "",
      "— Oryven",
    ].join("\n");

    const infoRows: Array<{ label: string; value: string }> = [
      { label: tr("instanceLabel"), value: hostLabel },
    ];
    if (template.label?.trim()) {
      infoRows.push({ label: tr("inviteLabelField"), value: template.label.trim() });
    }

    const bodyHtml = `
      ${renderStatusPill(tr("invitePill"), "blue")}
      ${renderHeading(tr("inviteHeading"))}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${escapeHtml(tr("inviteHtmlIntro"))}
      </p>
      ${renderInfoCard(infoRows)}
      <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
        ${escapeHtml(tr("inviteHtmlAction"))}
      </p>
      ${renderCtaButton({ href: template.inviteUrl, label: tr("inviteCta") })}
      ${renderFallbackLink(template.inviteUrl, fallbackHint)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: tr("invitePreheader"),
      appUrl,
      bodyHtml,
      footerText: tr("inviteFooter"),
    });

    return { subject, text, html };
  }

  if (template.kind === "approval") {
    const appUrl = template.appUrl ?? extractOrigin(template.loginUrl);
    const subject = template.approved
      ? tr("approvalApprovedSubject")
      : tr("approvalRejectedSubject");

    const text = template.approved
      ? [
          tr("approvalApprovedTextIntro"),
          "",
          tr("approvalApprovedTextAction"),
          template.loginUrl,
          "",
          "— Oryven",
        ].join("\n")
      : [tr("approvalRejectedTextIntro"), "", tr("approvalRejectedTextHelp"), "", "— Oryven"].join(
          "\n",
        );

    const bodyHtml = template.approved
      ? `
        ${renderStatusPill(tr("approvalApprovedPill"), "emerald")}
        ${renderHeading(tr("approvalApprovedHeading"))}
        <p style="margin:0 0 26px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
          ${escapeHtml(tr("approvalApprovedHtmlIntro"))}
        </p>
        ${renderCtaButton({ href: template.loginUrl, label: tr("approvalApprovedCta") })}
        ${renderFallbackLink(template.loginUrl, fallbackHint)}
      `
      : `
        ${renderStatusPill(tr("approvalRejectedPill"), "rose")}
        ${renderHeading(tr("approvalRejectedHeading"))}
        <p style="margin:0 0 14px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
          ${escapeHtml(tr("approvalRejectedHtmlIntro"))}
        </p>
        <p style="margin:0;font-family:${FONT_BODY};font-size:14px;line-height:1.65;color:#a8a093;">
          ${escapeHtml(tr("approvalRejectedHtmlHelp"))}
        </p>
      `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: template.approved
        ? tr("approvalApprovedPreheader")
        : tr("approvalRejectedPreheader"),
      appUrl,
      bodyHtml,
      footerText: tr("approvalFooter"),
    });

    return { subject, text, html };
  }

  if (template.kind === "welcome") {
    const cleanAppUrl = extractOrigin(template.appUrl);
    const hostLabel = cleanAppUrl ? cleanAppUrl.replace(/^https?:\/\//i, "") : "Oryven";
    const safeUser = escapeHtml(template.username);
    const params = { username: template.username };
    const subject = tr("welcomeSubject");
    const text = [
      tr("welcomeTextGreeting", params),
      "",
      tr("welcomeTextIntro"),
      template.appUrl,
      "",
      "— Oryven",
    ].join("\n");

    const bodyHtml = `
      ${renderHeading(tr("welcomeHeading"))}
      <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
        ${escapeHtml(tr("welcomeHtmlGreetingPrefix"))} <strong style="font-family:${FONT_BODY};color:#f2ede4;font-weight:600;">@${safeUser}</strong>${escapeHtml(tr("welcomeHtmlIntroSuffix"))}
      </p>
      ${renderInfoCard([
        { label: tr("welcomeUsernameLabel"), value: `@${template.username}` },
        { label: tr("instanceLabel"), value: hostLabel },
      ])}
      ${renderCtaButton({ href: template.appUrl, label: tr("welcomeCta") })}
      ${renderFallbackLink(template.appUrl, fallbackHint)}
    `;

    const html = renderEmailShell({
      lang,
      title: subject,
      preheader: tr("welcomePreheader", params),
      appUrl: template.appUrl,
      bodyHtml,
      footerText: tr("welcomeFooter"),
    });

    return { subject, text, html };
  }

  // Test email
  const cleanAppUrl = extractOrigin(template.appUrl);
  const adminUrl = cleanAppUrl ? `${cleanAppUrl}/admin` : template.appUrl;
  const hostLabel = cleanAppUrl ? cleanAppUrl.replace(/^https?:\/\//i, "") : template.appUrl;
  let timestamp: string;
  try {
    timestamp = new Date().toLocaleString(resolvedLocale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });
  } catch {
    timestamp = new Date().toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });
  }
  const subject = tr("testSubject");
  const text = [
    tr("testTextIntro", { appUrl: template.appUrl }),
    tr("testTextVerifiedAt", { timestamp }),
    "",
    "— Oryven",
  ].join("\n");

  const bodyHtml = `
    ${renderStatusPill(tr("testPill"), "emerald")}
    ${renderHeading(tr("testHeading"))}
    <p style="margin:0 0 18px;font-family:${FONT_BODY};font-size:15px;line-height:1.65;color:#d6cfc3;">
      ${escapeHtml(tr("testHtmlIntro"))}
    </p>
    ${renderInfoCard([
      { label: tr("instanceLabel"), value: hostLabel },
      { label: tr("testVerifiedAtLabel"), value: `${timestamp} UTC` },
    ])}
    ${renderCtaButton({
      href: adminUrl,
      label: tr("testCta"),
      margin: "0",
    })}
  `;

  const html = renderEmailShell({
    lang,
    title: subject,
    preheader: tr("testPreheader"),
    appUrl: template.appUrl,
    bodyHtml,
    footerText: tr("testFooter"),
  });

  return { subject, text, html };
}
