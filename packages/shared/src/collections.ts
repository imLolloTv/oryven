import { z } from "zod";
import { mediaTypeSchema } from "./media.ts";

export const collectionVisibilitySchema = z.enum(["private", "friends", "followers", "community"]);
export type CollectionVisibility = z.infer<typeof collectionVisibilitySchema>;

export const createCollectionSchema = z
  .object({
    name: z.string().trim().min(1, "Collection name is required").max(128),
    description: z.string().trim().max(2000).nullable().optional(),
    visibility: collectionVisibilitySchema.optional(),
  })
  .strict();
export type CreateCollectionInput = z.infer<typeof createCollectionSchema>;

export const updateCollectionSchema = z
  .object({
    name: z.string().trim().min(1).max(128).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    visibility: collectionVisibilitySchema.optional(),
  })
  .strict();
export type UpdateCollectionInput = z.infer<typeof updateCollectionSchema>;

export const addCollectionItemSchema = z
  .object({
    mediaItemId: z.string().uuid(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
export type AddCollectionItemInput = z.infer<typeof addCollectionItemSchema>;

export const reorderCollectionItemsSchema = z
  .object({
    itemIds: z.array(z.string().uuid()).min(1).max(500),
  })
  .strict();
export type ReorderCollectionItemsInput = z.infer<typeof reorderCollectionItemsSchema>;

export const collectionMediaSummarySchema = z.object({
  id: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
});

export const collectionSummarySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  visibility: collectionVisibilitySchema,
  collaboratorRole: z.enum(["owner", "editor", "viewer"]).optional(),
  itemCount: z.number().int().nonnegative(),
  previewPosters: z.array(z.string().nullable()),
  containsMediaItem: z.boolean().optional(),
  matchingItemId: z.string().uuid().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CollectionSummary = z.infer<typeof collectionSummarySchema>;

export const collectionItemSchema = z.object({
  id: z.string().uuid(),
  collectionId: z.string().uuid(),
  mediaItemId: z.string().uuid(),
  position: z.number().int().nonnegative(),
  notes: z.string().nullable(),
  mediaItem: collectionMediaSummarySchema,
  addedAt: z.string(),
});
export type CollectionItem = z.infer<typeof collectionItemSchema>;

export const collectionDetailResponseSchema = z.object({
  collection: collectionSummarySchema,
  items: z.array(collectionItemSchema),
});
export type CollectionDetailResponse = z.infer<typeof collectionDetailResponseSchema>;

export const collectionListResponseSchema = z.object({
  items: z.array(collectionSummarySchema),
});
export type CollectionListResponse = z.infer<typeof collectionListResponseSchema>;
