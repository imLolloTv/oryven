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
