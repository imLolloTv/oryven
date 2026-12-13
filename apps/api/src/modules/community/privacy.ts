import {
  type OryvenDatabase,
  userBlocks,
  userFollows,
  userFriendships,
  userMutes,
  userPrivacySettings,
  withUserContext,
} from "@oryven/database";
import type { PrivacySettings, SectionVisibility } from "@oryven/shared";
import { and, eq, or } from "drizzle-orm";

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  bio: null,
  profileVisibility: "community",
  libraryVisibility: "followers",
  activityVisibility: "community",
  reviewsVisibility: "community",
  listsVisibility: "friends",
  requireFollowApproval: false,
  autoPublishActivity: false,
};

export function normalizeVisibility(raw?: string | null): SectionVisibility {
  if (raw === "private" || raw === "friends" || raw === "followers" || raw === "community") {
    return raw;
  }
  return "private";
}

export async function getPrivacySettings(
  db: OryvenDatabase,
  userId: string,
): Promise<PrivacySettings> {
  const [row] = await db
    .select()
    .from(userPrivacySettings)
    .where(eq(userPrivacySettings.userId, userId))
    .limit(1);

  if (!row) {
    return { ...DEFAULT_PRIVACY_SETTINGS };
  }

  return {
    bio: row.bio,
    profileVisibility: normalizeVisibility(row.profileVisibility),
    libraryVisibility: normalizeVisibility(row.libraryVisibility),
    activityVisibility: normalizeVisibility(row.activityVisibility),
    reviewsVisibility: normalizeVisibility(row.reviewsVisibility),
    listsVisibility: normalizeVisibility(row.listsVisibility),
    requireFollowApproval: row.requireFollowApproval,
    autoPublishActivity: row.autoPublishActivity,
  };
}

/**
 * Returns every user ID blocked by `userId` OR who has blocked `userId` (PD-031 strict reciprocal block).
 */
export async function getBlockedUserIds(db: OryvenDatabase, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({
      blockerId: userBlocks.blockerId,
      blockedId: userBlocks.blockedId,
    })
    .from(userBlocks)
    .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));

  const set = new Set<string>();
  for (const row of rows) {
    if (row.blockerId === userId) set.add(row.blockedId);
    if (row.blockedId === userId) set.add(row.blockerId);
  }
  return set;
}

export async function isBlockedBetween(
  db: OryvenDatabase,
  userA: string,
  userB: string,
): Promise<boolean> {
  if (userA === userB) return false;
  const rows = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, userA), eq(userBlocks.blockedId, userB)),
        and(eq(userBlocks.blockerId, userB), eq(userBlocks.blockedId, userA)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function getMutedUserIds(db: OryvenDatabase, userId: string): Promise<Set<string>> {
  const rows = await withUserContext(db, userId, async (tx) =>
    tx.select({ mutedId: userMutes.mutedId }).from(userMutes).where(eq(userMutes.muterId, userId)),
  );
  return new Set(rows.map((r) => r.mutedId));
}

export interface RelationContext {
  isSelf: boolean;
  isBlocked: boolean;
  isFollowing: boolean;
  followPending: boolean;
  isFriend: boolean;
  friendRequestPending: boolean;
  isMuted: boolean;
}

export async function getRelationContext(
  db: OryvenDatabase,
  viewerId: string,
  targetId: string,
): Promise<RelationContext> {
  if (viewerId === targetId) {
    return {
      isSelf: true,
      isBlocked: false,
      isFollowing: false,
      followPending: false,
      isFriend: false,
      friendRequestPending: false,
      isMuted: false,
    };
  }

  const [blocked, followRows, friendRows, mutedSet] = await Promise.all([
    isBlockedBetween(db, viewerId, targetId),
    db
      .select({ status: userFollows.status })
      .from(userFollows)
      .where(and(eq(userFollows.followerId, viewerId), eq(userFollows.followingId, targetId)))
      .limit(1),
    db
      .select({ status: userFriendships.status })
      .from(userFriendships)
      .where(
        or(
          and(eq(userFriendships.requesterId, viewerId), eq(userFriendships.addresseeId, targetId)),
          and(eq(userFriendships.requesterId, targetId), eq(userFriendships.addresseeId, viewerId)),
        ),
      )
      .limit(1),
    getMutedUserIds(db, viewerId),
  ]);

  const followStatus = followRows[0]?.status;
  const friendStatus = friendRows[0]?.status;

  return {
    isSelf: false,
    isBlocked: blocked,
    isFollowing: followStatus === "accepted",
    followPending: followStatus === "pending",
    isFriend: friendStatus === "accepted",
    friendRequestPending: friendStatus === "pending",
    isMuted: mutedSet.has(targetId),
  };
}

export function canViewSection(visibility: SectionVisibility, relation: RelationContext): boolean {
  if (relation.isSelf) return true;
  if (relation.isBlocked) return false;
  if (visibility === "community") return true;
  if (visibility === "followers") return relation.isFollowing || relation.isFriend;
  if (visibility === "friends") return relation.isFriend;
  return false;
}
