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
import { and, eq, inArray, or } from "drizzle-orm";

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
  friendRequestDirection: "incoming" | "outgoing" | null;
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
      friendRequestDirection: null,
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
      .select({
        status: userFriendships.status,
        requesterId: userFriendships.requesterId,
      })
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
  const friendRow = friendRows[0];
  const friendStatus = friendRow?.status;
  const friendRequestDirection =
    friendStatus === "pending"
      ? friendRow?.requesterId === viewerId
        ? "outgoing"
        : "incoming"
      : null;

  return {
    isSelf: false,
    isBlocked: blocked,
    isFollowing: followStatus === "accepted",
    followPending: followStatus === "pending",
    isFriend: friendStatus === "accepted",
    friendRequestPending: friendStatus === "pending",
    friendRequestDirection,
    isMuted: mutedSet.has(targetId),
  };
}

export interface BatchedRelationAndPrivacy {
  getRelation: (targetId: string) => RelationContext;
  getPrivacy: (targetId: string) => PrivacySettings;
}

/**
 * Loads block/follow/friendship/mute relations and privacy settings for a set of target
 * user IDs in a constant number of `inArray` queries instead of N+1 per row (#219).
 */
export async function batchRelationAndPrivacy(
  db: OryvenDatabase,
  viewerId: string,
  targetIds: readonly string[],
): Promise<BatchedRelationAndPrivacy> {
  const uniqueTargets = Array.from(new Set(targetIds)).filter((id) => id !== viewerId);

  if (uniqueTargets.length === 0) {
    return {
      getRelation: (targetId) =>
        targetId === viewerId
          ? {
              isSelf: true,
              isBlocked: false,
              isFollowing: false,
              followPending: false,
              isFriend: false,
              friendRequestPending: false,
              friendRequestDirection: null,
              isMuted: false,
            }
          : {
              isSelf: false,
              isBlocked: false,
              isFollowing: false,
              followPending: false,
              isFriend: false,
              friendRequestPending: false,
              friendRequestDirection: null,
              isMuted: false,
            },
      getPrivacy: () => ({ ...DEFAULT_PRIVACY_SETTINGS }),
    };
  }

  const [blockRows, followRows, friendRows, mutedRows, privacyRows] = await Promise.all([
    db
      .select({
        blockerId: userBlocks.blockerId,
        blockedId: userBlocks.blockedId,
      })
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, viewerId), inArray(userBlocks.blockedId, uniqueTargets)),
          and(inArray(userBlocks.blockerId, uniqueTargets), eq(userBlocks.blockedId, viewerId)),
        ),
      ),
    db
      .select({
        followingId: userFollows.followingId,
        status: userFollows.status,
      })
      .from(userFollows)
      .where(
        and(eq(userFollows.followerId, viewerId), inArray(userFollows.followingId, uniqueTargets)),
      ),
    db
      .select({
        requesterId: userFriendships.requesterId,
        addresseeId: userFriendships.addresseeId,
        status: userFriendships.status,
      })
      .from(userFriendships)
      .where(
        or(
          and(
            eq(userFriendships.requesterId, viewerId),
            inArray(userFriendships.addresseeId, uniqueTargets),
          ),
          and(
            inArray(userFriendships.requesterId, uniqueTargets),
            eq(userFriendships.addresseeId, viewerId),
          ),
        ),
      ),
    withUserContext(db, viewerId, async (tx) =>
      tx
        .select({ mutedId: userMutes.mutedId })
        .from(userMutes)
        .where(and(eq(userMutes.muterId, viewerId), inArray(userMutes.mutedId, uniqueTargets))),
    ),
    db.select().from(userPrivacySettings).where(inArray(userPrivacySettings.userId, uniqueTargets)),
  ]);

  const blockedSet = new Set<string>();
  for (const row of blockRows) {
    if (row.blockerId === viewerId) blockedSet.add(row.blockedId);
    if (row.blockedId === viewerId) blockedSet.add(row.blockerId);
  }

  const followStatusMap = new Map<string, string>();
  for (const row of followRows) {
    followStatusMap.set(row.followingId, row.status);
  }

  const friendInfoMap = new Map<
    string,
    { status: string; direction: "incoming" | "outgoing" | null }
  >();
  for (const row of friendRows) {
    const otherId = row.requesterId === viewerId ? row.addresseeId : row.requesterId;
    const prev = friendInfoMap.get(otherId);
    if (prev?.status !== "accepted") {
      friendInfoMap.set(otherId, {
        status: row.status,
        direction:
          row.status === "pending"
            ? row.requesterId === viewerId
              ? "outgoing"
              : "incoming"
            : null,
      });
    }
  }

  const mutedSet = new Set(mutedRows.map((r) => r.mutedId));

  const privacyMap = new Map<string, PrivacySettings>();
  for (const row of privacyRows) {
    privacyMap.set(row.userId, {
      bio: row.bio,
      profileVisibility: normalizeVisibility(row.profileVisibility),
      libraryVisibility: normalizeVisibility(row.libraryVisibility),
      activityVisibility: normalizeVisibility(row.activityVisibility),
      reviewsVisibility: normalizeVisibility(row.reviewsVisibility),
      listsVisibility: normalizeVisibility(row.listsVisibility),
      requireFollowApproval: row.requireFollowApproval,
      autoPublishActivity: row.autoPublishActivity,
    });
  }

  return {
    getRelation: (targetId: string): RelationContext => {
      if (targetId === viewerId) {
        return {
          isSelf: true,
          isBlocked: false,
          isFollowing: false,
          followPending: false,
          isFriend: false,
          friendRequestPending: false,
          friendRequestDirection: null,
          isMuted: false,
        };
      }
      const followStatus = followStatusMap.get(targetId);
      const friendInfo = friendInfoMap.get(targetId);
      return {
        isSelf: false,
        isBlocked: blockedSet.has(targetId),
        isFollowing: followStatus === "accepted",
        followPending: followStatus === "pending",
        isFriend: friendInfo?.status === "accepted",
        friendRequestPending: friendInfo?.status === "pending",
        friendRequestDirection: friendInfo?.direction ?? null,
        isMuted: mutedSet.has(targetId),
      };
    },
    getPrivacy: (targetId: string): PrivacySettings =>
      privacyMap.get(targetId) ?? { ...DEFAULT_PRIVACY_SETTINGS },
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
