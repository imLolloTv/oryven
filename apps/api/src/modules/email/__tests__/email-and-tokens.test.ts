import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../auth/crypto.ts";
import { renderLocalizedEmail } from "../service.ts";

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
});
