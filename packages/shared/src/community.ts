import { z } from "zod";
import { userRoleSchema } from "./auth.ts";
import { mediaTypeSchema } from "./media.ts";

export const sectionVisibilitySchema = z.enum(["private", "friends", "followers", "community"]);
export type SectionVisibility = z.infer<typeof sectionVisibilitySchema>;

export const reactionTypeSchema = z.enum(["like", "love", "laugh", "wow", "fire"]);
export type ReactionType = z.infer<typeof reactionTypeSchema>;

export const socialTargetTypeSchema = z.enum(["review", "comment", "collection", "poll"]);
export type SocialTargetType = z.infer<typeof socialTargetTypeSchema>;

export const commentTargetTypeSchema = z.enum(["review", "collection", "poll"]);
export type CommentTargetType = z.infer<typeof commentTargetTypeSchema>;

export const pollResultsVisibilitySchema = z.enum(["always", "after_vote", "after_close"]);
export type PollResultsVisibility = z.infer<typeof pollResultsVisibilitySchema>;

export const moderationTargetTypeSchema = z.enum([
  "user",
  "review",
  "comment",
  "poll",
  "collection",
]);
export type ModerationTargetType = z.infer<typeof moderationTargetTypeSchema>;

export const moderationCategorySchema = z.enum([
  "spam",
  "harassment",
  "spoilers",
  "inappropriate",
  "other",
]);
export type ModerationCategory = z.infer<typeof moderationCategorySchema>;

export const moderationActionTypeSchema = z.enum([
  "dismiss",
  "hide_content",
  "restore_content",
  "warn_user",
  "suspend_user",
  "unsuspend_user",
]);
export type ModerationActionType = z.infer<typeof moderationActionTypeSchema>;

export const privacySettingsSchema = z.object({
  bio: z.string().max(500).nullable(),
  profileVisibility: sectionVisibilitySchema,
  libraryVisibility: sectionVisibilitySchema,
  activityVisibility: sectionVisibilitySchema,
  reviewsVisibility: sectionVisibilitySchema,
  listsVisibility: sectionVisibilitySchema,
  requireFollowApproval: z.boolean(),
  autoPublishActivity: z.boolean(),
});
export type PrivacySettings = z.infer<typeof privacySettingsSchema>;

export const updatePrivacySettingsSchema = privacySettingsSchema.partial().strict();
export type UpdatePrivacySettingsInput = z.infer<typeof updatePrivacySettingsSchema>;

export const communityMemberSummarySchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  role: userRoleSchema.optional(),
  bio: z.string().nullable(),
  isFollowing: z.boolean(),
  followPending: z.boolean(),
  isFriend: z.boolean(),
  friendRequestPending: z.boolean(),
  friendRequestDirection: z.enum(["incoming", "outgoing"]).nullable().optional(),
  isMuted: z.boolean(),
});
export type CommunityMemberSummary = z.infer<typeof communityMemberSummarySchema>;

export const publicProfileLibraryItemSchema = z.object({
  id: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  posterUrl: z.string().nullable(),
  status: z.string(),
  rating: z.number().nullable(),
  updatedAt: z.string(),
});
export type PublicProfileLibraryItem = z.infer<typeof publicProfileLibraryItemSchema>;

export const publicProfileActivityItemSchema = z.object({
  id: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  posterUrl: z.string().nullable(),
  watchedAt: z.string().nullable(),
  isRewatch: z.boolean(),
  notes: z.string().nullable(),
});
export type PublicProfileActivityItem = z.infer<typeof publicProfileActivityItemSchema>;

export const publicProfileReviewItemSchema = z.object({
  id: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  posterUrl: z.string().nullable(),
  rating: z.number().nullable(),
  body: z.string().nullable(),
  containsSpoilers: z.boolean(),
  createdAt: z.string(),
});
export type PublicProfileReviewItem = z.infer<typeof publicProfileReviewItemSchema>;

export const publicProfileCollectionItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  visibility: z.string(),
  itemCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
});
export type PublicProfileCollectionItem = z.infer<typeof publicProfileCollectionItemSchema>;

export const communityProfileResponseSchema = z.object({
  member: communityMemberSummarySchema,
  stats: z.object({
    followersCount: z.number().int().nonnegative(),
    followingCount: z.number().int().nonnegative(),
    friendsCount: z.number().int().nonnegative(),
    reviewsCount: z.number().int().nonnegative(),
    libraryCount: z.number().int().nonnegative().default(0),
    watchesCount: z.number().int().nonnegative().default(0),
  }),
  visibleSections: z.object({
    library: z.boolean(),
    activity: z.boolean(),
    reviews: z.boolean(),
    lists: z.boolean(),
  }),
  featuredLibrary: z.array(publicProfileLibraryItemSchema).default([]),
  recentActivity: z.array(publicProfileActivityItemSchema).default([]),
  reviews: z.array(publicProfileReviewItemSchema).default([]),
  collections: z.array(publicProfileCollectionItemSchema).default([]),
});
export type CommunityProfileResponse = z.infer<typeof communityProfileResponseSchema>;

export const upsertReviewSchema = z
  .object({
    mediaItemId: z.string().uuid(),
    rating: z.number().min(0).max(10).nullable().optional(),
    body: z.string().trim().max(10_000).nullable().optional(),
    containsSpoilers: z.boolean().default(false),
    visibility: sectionVisibilitySchema.default("community"),
  })
  .strict();
export type UpsertReviewInput = z.input<typeof upsertReviewSchema>;

export const reviewItemSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  author: z.object({
    id: z.string().uuid(),
    username: z.string(),
    displayName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  mediaItem: z.object({
    id: z.string().uuid(),
    mediaType: mediaTypeSchema,
    title: z.string(),
    posterUrl: z.string().nullable(),
  }),
  rating: z.number().nullable(),
  body: z.string().nullable(),
  containsSpoilers: z.boolean(),
  visibility: sectionVisibilitySchema,
  reactions: z.record(z.string(), z.number().int().nonnegative()),
  myReactions: z.array(reactionTypeSchema),
  commentCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

export const createCommentSchema = z
  .object({
    targetType: commentTargetTypeSchema,
    targetId: z.string().uuid(),
    body: z.string().trim().min(1).max(2000),
  })
  .strict();
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const socialCommentSchema = z.object({
  id: z.string().uuid(),
  targetType: commentTargetTypeSchema,
  targetId: z.string().uuid(),
  author: z.object({
    id: z.string().uuid(),
    username: z.string(),
    displayName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  body: z.string(),
  createdAt: z.string(),
});
export type SocialComment = z.infer<typeof socialCommentSchema>;

export const toggleReactionSchema = z
  .object({
    targetType: socialTargetTypeSchema,
    targetId: z.string().uuid(),
    reaction: reactionTypeSchema,
  })
  .strict();
export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;

export const createPollSchema = z
  .object({
    question: z.string().trim().min(3).max(280),
    description: z.string().trim().max(1000).nullable().optional(),
    options: z.array(z.string().trim().min(1).max(160)).min(2).max(10),
    isAnonymous: z.boolean().default(false),
    allowMultiple: z.boolean().default(false),
    allowVoteChange: z.boolean().default(true),
    resultsVisibility: pollResultsVisibilitySchema.default("always"),
    closesAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();
export type CreatePollInput = z.input<typeof createPollSchema>;

export const votePollSchema = z
  .object({
    optionIds: z.array(z.string().uuid()).min(1).max(10),
  })
  .strict();
export type VotePollInput = z.infer<typeof votePollSchema>;

export const pollDetailSchema = z.object({
  id: z.string().uuid(),
  creator: z.object({
    id: z.string().uuid(),
    username: z.string(),
    displayName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  question: z.string(),
  description: z.string().nullable(),
  isAnonymous: z.boolean(),
  allowMultiple: z.boolean(),
  allowVoteChange: z.boolean(),
  resultsVisibility: pollResultsVisibilitySchema,
  closesAt: z.string().nullable(),
  isClosed: z.boolean(),
  hasVoted: z.boolean(),
  myOptionIds: z.array(z.string().uuid()),
  resultsVisible: z.boolean(),
  totalVotes: z.number().int().nonnegative(),
  options: z.array(
    z.object({
      id: z.string().uuid(),
      label: z.string(),
      position: z.number().int().nonnegative(),
      voteCount: z.number().int().nonnegative().nullable(),
    }),
  ),
  createdAt: z.string(),
});
export type PollDetail = z.infer<typeof pollDetailSchema>;

export const communityFeedItemSchema = z.object({
  id: z.string(),
  kind: z.enum(["review", "poll", "collection", "activity"]),
  createdAt: z.string(),
  rankReason: z.string().nullable(),
  author: z.object({
    id: z.string().uuid(),
    username: z.string(),
    displayName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  title: z.string(),
  summary: z.string().nullable(),
  mediaItem: z
    .object({
      id: z.string().uuid(),
      mediaType: mediaTypeSchema,
      title: z.string(),
      posterUrl: z.string().nullable(),
    })
    .nullable(),
  rating: z.number().nullable(),
  targetId: z.string().uuid(),
  reactionCount: z.number().int().nonnegative(),
  commentCount: z.number().int().nonnegative(),
});
export type CommunityFeedItem = z.infer<typeof communityFeedItemSchema>;

export const communityFeedResponseSchema = z.object({
  mode: z.enum(["chronological", "ranked"]),
  scope: z.enum(["following", "discover"]),
  items: z.array(communityFeedItemSchema),
});
export type CommunityFeedResponse = z.infer<typeof communityFeedResponseSchema>;

export const addCollaboratorSchema = z
  .object({
    username: z.string().trim().min(1).max(64),
    role: z.enum(["editor", "viewer"]).default("editor"),
  })
  .strict();
export type AddCollaboratorInput = z.input<typeof addCollaboratorSchema>;

export const createModerationReportSchema = z
  .object({
    targetType: moderationTargetTypeSchema,
    targetId: z.string().uuid(),
    category: moderationCategorySchema,
    reason: z.string().trim().min(5).max(2000),
  })
  .strict();
export type CreateModerationReportInput = z.infer<typeof createModerationReportSchema>;

export const resolveModerationReportSchema = z
  .object({
    action: moderationActionTypeSchema,
    reason: z.string().trim().min(3).max(2000),
  })
  .strict();
export type ResolveModerationReportInput = z.infer<typeof resolveModerationReportSchema>;

export const createModerationAppealSchema = z
  .object({
    actionId: z.string().uuid(),
    reason: z.string().trim().min(5).max(2000),
  })
  .strict();
export type CreateModerationAppealInput = z.infer<typeof createModerationAppealSchema>;

export const communityMemberListResponseSchema = z.object({
  items: z.array(communityMemberSummarySchema),
});

export const communitySafetyUserSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  createdAt: z.string(),
});
export type CommunitySafetyUser = z.infer<typeof communitySafetyUserSchema>;

export const communitySafetyResponseSchema = z.object({
  mutedUsers: z.array(communitySafetyUserSchema),
  blockedUsers: z.array(communitySafetyUserSchema),
});
export type CommunitySafetyResponse = z.infer<typeof communitySafetyResponseSchema>;
export const reviewListResponseSchema = z.object({
  items: z.array(reviewItemSchema),
});
export const socialCommentListResponseSchema = z.object({
  items: z.array(socialCommentSchema),
});
export const pollListResponseSchema = z.object({
  items: z.array(pollDetailSchema),
});
export const idResponseSchema = z.object({ id: z.string().uuid() });
export const toggleReactionResponseSchema = z.object({ active: z.boolean() });
export const moderationReportCreatedResponseSchema = z.object({
  id: z.string().uuid(),
  status: z.string(),
});
