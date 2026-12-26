import { describe, expect, it } from "vitest";
import { renderLocalizedNotificationTitle } from "../inbox.ts";

describe("Notification title localization (Phase 1.2)", () => {
  const spanishPack = {
    notificationsInbox: {
      typeReviewComment: "{{actor}} comentó en tu reseña",
      typeReviewReaction: "{{actor}} reaccionó a tu reseña",
      typeFollow: "{{actor}} comenzó a seguirte",
      typeModerationAction: "Actualización de moderación en tu contenido",
      typeAppealResolved: "Tu apelación de moderación ha sido revisada",
    },
  };

  it("renders the same structured notification in IT, EN, and a language pack without regenerating it", () => {
    const storedParams = { actor: "@alice" };

    expect(renderLocalizedNotificationTitle("review_comment", storedParams, "", "it", null)).toBe(
      "@alice ha commentato la tua recensione",
    );

    expect(renderLocalizedNotificationTitle("review_comment", storedParams, "", "en", null)).toBe(
      "@alice commented on your review",
    );

    expect(
      renderLocalizedNotificationTitle("review_comment", storedParams, "", "es", spanishPack),
    ).toBe("@alice comentó en tu reseña");

    // Parameterless notification types
    expect(renderLocalizedNotificationTitle("moderation_action", {}, "", "it", null)).toBe(
      "Aggiornamento di moderazione sui tuoi contenuti",
    );
    expect(renderLocalizedNotificationTitle("moderation_action", {}, "", "en", null)).toBe(
      "Moderation update on your content",
    );
    expect(renderLocalizedNotificationTitle("moderation_action", {}, "", "es", spanishPack)).toBe(
      "Actualización de moderación en tu contenido",
    );

    // Verify all other notification types resolve dynamically across locales
    const actorTypes = [
      "follow",
      "follow_request",
      "follow_accepted",
      "friend_request",
      "friend_accepted",
      "review_reaction",
      "collaborator_added",
    ] as const;
    for (const type of actorTypes) {
      const itTitle = renderLocalizedNotificationTitle(type, storedParams, "", "it", null);
      const enTitle = renderLocalizedNotificationTitle(type, storedParams, "", "en", null);
      expect(itTitle).toContain("@alice");
      expect(enTitle).toContain("@alice");
      expect(itTitle).not.toBe(enTitle);
    }

    expect(renderLocalizedNotificationTitle("appeal_resolved", {}, "", "it", null)).not.toBe(
      renderLocalizedNotificationTitle("appeal_resolved", {}, "", "en", null),
    );
  });

  it("falls back to the persisted legacy title when titleParams are missing", () => {
    expect(
      renderLocalizedNotificationTitle(
        "review_comment",
        null,
        "@legacy_user commented on your review",
        "it",
        null,
      ),
    ).toBe("@legacy_user commented on your review");

    expect(
      renderLocalizedNotificationTitle(
        "moderation_action",
        null,
        "Legacy moderation notice",
        "it",
        null,
      ),
    ).toBe("Legacy moderation notice");

    expect(
      renderLocalizedNotificationTitle(
        "unknown_legacy_type",
        null,
        "Custom legacy title",
        "it",
        null,
      ),
    ).toBe("Custom legacy title");
  });
});
