import { describe, expect, it } from "vitest";
import { translateApiErrorMessage } from "../translate.ts";

describe("Structured API error localization (Phase 2.1)", () => {
  const frenchPack = {
    errors: {
      AUTH_USERNAME_TAKEN: 'Le nom d\'utilisateur "{{username}}" est déjà pris.',
      PLUGIN_NOT_FOUND: 'Le plugin "{{pluginId}}" est introuvable.',
      UNAUTHORIZED: "Votre session a expiré. Veuillez vous reconnecter.",
    },
  };

  it("translates the same structured API error with params across IT, EN, and a language pack", () => {
    const apiErr = {
      code: "CONFLICT",
      messageCode: "AUTH_USERNAME_TAKEN",
      params: { username: "nory" },
      message: "Username is already taken",
    };

    expect(translateApiErrorMessage(apiErr, "en", null)).toBe('Username "nory" is already taken.');
    expect(translateApiErrorMessage(apiErr, "it", null)).toBe(
      'Il nome utente "nory" è già in uso.',
    );
    expect(translateApiErrorMessage(apiErr, "fr", frenchPack)).toBe(
      'Le nom d\'utilisateur "nory" est déjà pris.',
    );
  });

  it("falls back to EN when a language pack omits a messageCode, and falls back to generic code when messageCode is absent", () => {
    const missingInPack = {
      code: "NOT_FOUND",
      messageCode: "LIBRARY_ENTRY_NOT_FOUND",
      message: "Library entry not found",
    };
    expect(translateApiErrorMessage(missingInPack, "fr", frenchPack)).toBe(
      "Library entry not found.",
    );

    const genericOnly = {
      code: "UNAUTHORIZED",
      message: "Authentication required",
    };
    expect(translateApiErrorMessage(genericOnly, "fr", frenchPack)).toBe(
      "Votre session a expiré. Veuillez vous reconnecter.",
    );
    expect(translateApiErrorMessage(genericOnly, "it", null)).toBe(
      "La tua sessione è scaduta. Effettua nuovamente l'accesso.",
    );
  });
});
