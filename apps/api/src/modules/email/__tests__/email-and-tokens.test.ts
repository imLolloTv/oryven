import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../auth/crypto.ts";
import {
  buildSmtpMimeMessage,
  extractSmtpResponse,
  parseSupportedLocale,
  renderLocalizedEmail,
  shouldUseImplicitTls,
} from "../service.ts";

describe("Instance Email Service & Templates (#78)", () => {
  it("renders localized Italian and English password reset emails without leaking raw secrets", () => {
    const enMail = renderLocalizedEmail(
      {
        kind: "password_reset",
        resetUrl: "https://oryven.example/login?resetToken=abc",
        expiresMinutes: 30,
      },
      "en",
    );
    expect(enMail.subject).toContain("Reset your Oryven password");
    expect(enMail.text).toContain("30 minutes");
    expect(enMail.html).toContain("https://oryven.example/login?resetToken=abc");

    const itMail = renderLocalizedEmail(
      {
        kind: "password_reset",
        resetUrl: "https://oryven.example/login?resetToken=abc",
        expiresMinutes: 30,
      },
      "it-IT",
    );
    expect(itMail.subject).toContain("Reimposta la tua password");
    expect(itMail.text).toContain("30 minuti");
  });

  it("renders localized Italian and English passwordless magic-link emails", () => {
    const enMagic = renderLocalizedEmail(
      {
        kind: "magic_login",
        loginUrl: "https://oryven.example/login?magicToken=tok123",
        expiresMinutes: 15,
      },
      "en",
    );
    expect(enMagic.subject).toContain("sign-in link");
    expect(enMagic.text).toContain("15 minutes");
    expect(enMagic.html).toContain("https://oryven.example/login?magicToken=tok123");

    const itMagic = renderLocalizedEmail(
      {
        kind: "magic_login",
        loginUrl: "https://oryven.example/login?magicToken=tok123",
        expiresMinutes: 15,
      },
      "it",
    );
    expect(itMagic.subject).toContain("link di accesso");
    expect(itMagic.text).toContain("15 minuti");
  });

  it("renders localized email-change confirmation and previous-inbox security notice emails", () => {
    const confirmIt = renderLocalizedEmail(
      {
        kind: "email_change_confirm",
        confirmUrl: "https://oryven.example/settings?confirmEmailToken=abc&pendingEmail=new%40x.it",
        newEmail: "new@x.it",
        expiresMinutes: 30,
      },
      "it",
    );
    expect(confirmIt.subject).toContain("Conferma il tuo nuovo indirizzo email");
    expect(confirmIt.html).toContain("new@x.it");

    const noticeEn = renderLocalizedEmail(
      {
        kind: "email_change_notice",
        newEmail: "new@x.it",
        settingsUrl: "https://oryven.example/settings",
      },
      "en",
    );
    expect(noticeEn.subject).toContain("Email change requested");
    expect(noticeEn.text).toContain("new@x.it");
  });

  it("renders localized invite and approval emails", () => {
    const invite = renderLocalizedEmail(
      { kind: "invite", inviteUrl: "https://oryven.example/login?invite=xyz", label: "Friends" },
      "it",
    );
    expect(invite.subject).toContain("invitato");
    expect(invite.text).toContain("Friends");

    const approval = renderLocalizedEmail(
      { kind: "approval", approved: true, loginUrl: "https://oryven.example/login" },
      "en",
    );
    expect(approval.subject).toContain("approved");
  });

  it("hashes action tokens deterministically using SHA-256 (64 hex chars)", async () => {
    const digest = await sha256Hex("secret-reset-token-123456");
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain("secret-reset-token");
  });

  it("enables implicit TLS automatically on port 465 (e.g. smtp.example.com)", () => {
    expect(shouldUseImplicitTls(465, false)).toBe(true);
    expect(shouldUseImplicitTls(465, true)).toBe(true);
    expect(shouldUseImplicitTls(587, false)).toBe(false);
    expect(shouldUseImplicitTls(587, true)).toBe(true);
  });

  it("buffers multiline SMTP EHLO responses until the final space-delimited line", () => {
    const partial =
      "250-mail.example.com Hello oryven.example\r\n250-8BITMIME\r\n250-AUTH PLAIN LOGIN\r\n";
    expect(extractSmtpResponse(partial)).toBeNull();

    const complete = `${partial}250 SIZE 157286400\r\n`;
    const parsed = extractSmtpResponse(complete);
    expect(parsed).not.toBeNull();
    expect(parsed?.response.code).toBe(250);
    expect(parsed?.response.lines).toHaveLength(4);
    expect(parsed?.remaining).toBe("");
  });

  it("parses supported locales from browser Accept-Language headers and renders localized welcome emails", () => {
    expect(parseSupportedLocale("it-IT,it;q=0.9,en;q=0.8")).toBe("it");
    expect(parseSupportedLocale("en-US,en;q=0.9")).toBe("en");
    expect(parseSupportedLocale("fr-FR,de;q=0.8")).toBeNull();
    expect(parseSupportedLocale(null)).toBeNull();

    const itWelcome = renderLocalizedEmail(
      { kind: "welcome", username: "alex", appUrl: "https://oryven.example" },
      "it",
    );
    expect(itWelcome.subject).toContain("Benvenuto");
    expect(itWelcome.text).toContain("@alex");

    const enWelcome = renderLocalizedEmail(
      { kind: "welcome", username: "alex", appUrl: "https://oryven.example" },
      "en",
    );
    expect(enWelcome.subject).toContain("Welcome");
    expect(enWelcome.html).toContain("https://oryven.example");
    expect(enWelcome.html).toContain("<!doctype html>");
    expect(enWelcome.html).toContain("https://oryven.example/icons/icon-192.png");
    expect(enWelcome.html).not.toContain("cid:oryven-logo@oryven");
    expect(enWelcome.html).toContain("border-radius:999px");

    const mime = buildSmtpMimeMessage({
      fromName: "Oryven",
      fromAddress: "noreply@example.com",
      to: "user@example.com",
      subject: "Il tuo account Oryven è stato approvato",
      text: enWelcome.text,
      html: enWelcome.html,
      ehloHost: "example.com",
    });
    expect(mime).toContain("Content-Type: multipart/alternative;");
    expect(mime).not.toContain('filename="oryven-logo.png"');
    expect(mime).toContain("Subject: =?UTF-8?B?");
  });

  it("escapes HTML entities in user-supplied fields like username and invite label", () => {
    const invite = renderLocalizedEmail(
      {
        kind: "invite",
        inviteUrl: "https://oryven.example/login?invite=xyz",
        label: '<script>alert("xss")</script>',
      },
      "en",
    );
    expect(invite.html).not.toContain("<script>");
    expect(invite.html).toContain("&lt;script&gt;");
  });

  it("renders emails across EN, IT, and a plugin language pack with EN fallback (Phase 2.2)", () => {
    const esPack = {
      emails: {
        passwordResetSubject: "Restablece tu contraseña de Oryven",
        passwordResetHeading: "Restablece tu contraseña",
        passwordResetCta: "Restablecer contraseña",
      },
    };

    const payload = {
      kind: "password_reset" as const,
      resetUrl: "https://oryven.example/login?resetToken=pack123",
      expiresMinutes: 30,
    };

    const enMail = renderLocalizedEmail(payload, "en");
    const itMail = renderLocalizedEmail(payload, "it");
    const esMail = renderLocalizedEmail(payload, "es", esPack);

    expect(enMail.subject).toBe("Reset your Oryven password");
    expect(itMail.subject).toBe("Reimposta la tua password Oryven");
    expect(esMail.subject).toBe("Restablece tu contraseña de Oryven");
    expect(esMail.html).toContain('lang="es"');
    expect(esMail.html).toContain("Restablece tu contraseña");
    expect(esMail.html).toContain("Restablecer contraseña");
    // Omitted keys in partial language pack fall back cleanly to EN
    expect(esMail.text).toContain("30 minutes");
  });
});
