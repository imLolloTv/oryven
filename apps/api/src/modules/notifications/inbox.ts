import {
  type OryvenDatabase,
  userNotificationPreferences,
  userNotifications,
  withSystemBypassRls,
} from "@oryven/database";
import { translateFromDictionaries } from "@oryven/shared";
import { eq } from "drizzle-orm";
import { isBlockedBetween } from "../community/privacy.ts";
import { realtimeHub } from "../realtime/hub.ts";

export type NotificationType =
  | "follow"
  | "follow_request"
  | "follow_accepted"
  | "friend_request"
  | "friend_accepted"
  | "review_comment"
  | "review_reaction"
  | "collaborator_added"
  | "moderation_action"
  | "appeal_resolved"
  | "media_reminder";

export interface CreateUserNotificationInput {
  userId: string;
  actorId?: string | null;
  type: NotificationType;
  targetType?: string | null;
  targetId?: string | null;
  /** Optional legacy/custom fallback title; omitted for structured notifications */
  title?: string | null;
  /** Structured interpolation parameters persisted to DB and rendered at read time */
  titleParams?: Record<string, string | number> | null;
  body?: string | null;
  linkPath?: string | null;
}

const NOTIFICATION_TYPE_TO_I18N_KEY: Record<
  NotificationType,
  { key: string; requiresActor: boolean }
> = {
  follow: { key: "notificationsInbox.typeFollow", requiresActor: true },
  follow_request: { key: "notificationsInbox.typeFollowRequest", requiresActor: true },
  follow_accepted: { key: "notificationsInbox.typeFollowAccepted", requiresActor: true },
  friend_request: { key: "notificationsInbox.typeFriendRequest", requiresActor: true },
  friend_accepted: { key: "notificationsInbox.typeFriendAccepted", requiresActor: true },
  review_comment: { key: "notificationsInbox.typeReviewComment", requiresActor: true },
  review_reaction: { key: "notificationsInbox.typeReviewReaction", requiresActor: true },
  collaborator_added: { key: "notificationsInbox.typeCollaboratorAdded", requiresActor: true },
  moderation_action: { key: "notificationsInbox.typeModerationAction", requiresActor: false },
  appeal_resolved: { key: "notificationsInbox.typeAppealResolved", requiresActor: false },
  media_reminder: { key: "notificationsInbox.typeMediaReminder", requiresActor: false },
};

/**
 * Renders a localized notification title from structured `type` + `titleParams`
 * at read time across built-in dictionaries (`en`, `it`) and active language packs (#210/#228).
 * Legacy rows without `titleParams` safely fall back to their persisted `fallbackTitle`.
 */
export function renderLocalizedNotificationTitle(
  type: string,
  paramsOrActor: Record<string, string | number> | string | null | undefined,
  fallbackTitle: string,
  locale: string,
  packDictionary?: Record<string, unknown> | null,
): string {
  const spec = NOTIFICATION_TYPE_TO_I18N_KEY[type as NotificationType];
  if (!spec) {
    return fallbackTitle;
  }

  let params: Record<string, string | number> | null = null;
  if (typeof paramsOrActor === "string") {
    const trimmed = paramsOrActor.trim();
    if (trimmed.length > 0) {
      params = { actor: trimmed.startsWith("@") ? trimmed : `@${trimmed}` };
    }
  } else if (paramsOrActor && typeof paramsOrActor === "object") {
    params = paramsOrActor;
  }

  // Legacy rows without structured params fall back to their stored title
  if (params === null) {
    return fallbackTitle;
  }

  if (spec.requiresActor) {
    const actor = params.actor;
    if (actor === undefined || actor === null || String(actor).trim().length === 0) {
      return fallbackTitle;
    }
  }

  return translateFromDictionaries(spec.key, locale, params, packDictionary) ?? fallbackTitle;
}

/**
 * Inserts an in-app notification for `userId` honoring self-action suppression,
 * reciprocal blocks, and the user's `notifyCommunity` preference (#210).
 * Persists structured `type` + `titleParams` instead of locale-baked prose.
 */
export async function createUserNotification(
  db: OryvenDatabase,
  input: CreateUserNotificationInput,
): Promise<void> {
  if (!input.userId) return;
  if (input.actorId && input.actorId === input.userId) return;

  try {
    if (input.actorId && (await isBlockedBetween(db, input.userId, input.actorId))) {
      return;
    }

    const [prefs] = await withSystemBypassRls(db, (tx) =>
      tx
        .select({ notifyCommunity: userNotificationPreferences.notifyCommunity })
        .from(userNotificationPreferences)
        .where(eq(userNotificationPreferences.userId, input.userId))
        .limit(1),
    );
    if (prefs && prefs.notifyCommunity === false) {
      return;
    }

    const structuredParams = input.titleParams !== undefined ? input.titleParams : {};
    const storedTitle = (input.title ?? "").slice(0, 255);

    const [inserted] = await withSystemBypassRls(db, (tx) =>
      tx
        .insert(userNotifications)
        .values({
          userId: input.userId,
          actorId: input.actorId ?? null,
          type: input.type,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          title: storedTitle,
          titleParams: structuredParams,
          body: input.body ? input.body.slice(0, 500) : null,
          linkPath: input.linkPath ? input.linkPath.slice(0, 512) : null,
        })
        .returning({ id: userNotifications.id }),
    );

    if (inserted) {
      realtimeHub.publish({
        type: "notification.read",
        userId: input.userId,
        resources: ["notifications"],
        payload: { notificationId: inserted.id, notificationType: input.type },
      });
    }
  } catch {
    // Non-fatal: notification failure must never break the primary user action
  }
}
