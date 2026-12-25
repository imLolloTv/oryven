import {
  type OryvenDatabase,
  userNotificationPreferences,
  userNotifications,
  withSystemBypassRls,
} from "@oryven/database";
import { eq } from "drizzle-orm";
import { isBlockedBetween } from "../community/privacy.ts";
import { realtimeHub } from "../realtime/hub.ts";

export interface CreateUserNotificationInput {
  userId: string;
  actorId?: string | null;
  type:
    | "follow"
    | "follow_request"
    | "follow_accepted"
    | "friend_request"
    | "friend_accepted"
    | "review_comment"
    | "review_reaction"
    | "collaborator_added"
    | "moderation_action"
    | "appeal_resolved";
  targetType?: string | null;
  targetId?: string | null;
  title: string;
  body?: string | null;
  linkPath?: string | null;
}

/**
 * Renders a localized notification title from structured `type` + `actorUsername`
 * at read time so notifications automatically adapt to the recipient's active locale (#210/#228).
 */
export function renderLocalizedNotificationTitle(
  type: string,
  actorUsername: string | null | undefined,
  fallbackTitle: string,
  locale: string,
): string {
  const isIt = locale.trim().toLowerCase().startsWith("it");
  const handle = actorUsername ? `@${actorUsername}` : isIt ? "Qualcuno" : "Someone";

  switch (type) {
    case "follow":
      return isIt ? `${handle} ha iniziato a seguirti` : `${handle} started following you`;
    case "follow_request":
      return isIt ? `${handle} ha richiesto di seguirti` : `${handle} requested to follow you`;
    case "follow_accepted":
      return isIt
        ? `${handle} ha accettato la tua richiesta di follow`
        : `${handle} accepted your follow request`;
    case "friend_request":
      return isIt
        ? `${handle} ti ha inviato una richiesta di amicizia`
        : `${handle} sent you a friend request`;
    case "friend_accepted":
      return isIt ? `Tu e ${handle} ora siete amici` : `You and ${handle} are now friends`;
    case "review_comment":
      return isIt
        ? `${handle} ha commentato la tua recensione`
        : `${handle} commented on your review`;
    case "review_reaction":
      return isIt ? `${handle} ha reagito alla tua recensione` : `${handle} reacted to your review`;
    case "collaborator_added":
      return isIt
        ? `${handle} ti ha aggiunto a una collezione condivisa`
        : `${handle} added you to a shared collection`;
    default:
      return fallbackTitle;
  }
}

/**
 * Inserts an in-app notification for `userId` honoring self-action suppression,
 * reciprocal blocks, and the user's `notifyCommunity` preference (#210).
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

    const [inserted] = await withSystemBypassRls(db, (tx) =>
      tx
        .insert(userNotifications)
        .values({
          userId: input.userId,
          actorId: input.actorId ?? null,
          type: input.type,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          title: input.title.slice(0, 255),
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
