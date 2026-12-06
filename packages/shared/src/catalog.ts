import { z } from "zod";
import { paginationMetaSchema } from "./api.ts";
import { mediaTypeSchema } from "./media.ts";

export const externalIdInputSchema = z
  .object({
    provider: z.string().trim().min(1).max(64),
    namespace: z.string().trim().min(1).max(64).default("default"),
    externalId: z.string().trim().min(1).max(255),
  })
  .strict();
export type ExternalIdInput = z.infer<typeof externalIdInputSchema>;

export const movieDetailsInputSchema = z
  .object({
    runtimeMinutes: z.number().int().min(1).max(5000).nullable().optional(),
    tagline: z.string().trim().max(512).nullable().optional(),
    status: z.string().trim().max(64).nullable().optional(),
    imdbId: z.string().trim().max(32).nullable().optional(),
  })
  .strict();

export const createCatalogItemSchema = z
  .object({
    mediaType: mediaTypeSchema.default("movie"),
    title: z.string().trim().min(1).max(512),
    originalTitle: z.string().trim().max(512).nullable().optional(),
    overview: z.string().trim().max(10_000).nullable().optional(),
    releaseDate: z.string().trim().max(32).nullable().optional(),
    posterUrl: z.string().url().max(2048).nullable().optional(),
    backdropUrl: z.string().url().max(2048).nullable().optional(),
    externalIds: z.array(externalIdInputSchema).max(20).default([]),
    movieDetails: movieDetailsInputSchema.optional(),
  })
  .strict();
export type CreateCatalogItemInput = z.infer<typeof createCatalogItemSchema>;

export const catalogItemSchema = z.object({
  id: z.string().uuid(),
  mediaType: mediaTypeSchema,
  title: z.string(),
  originalTitle: z.string().nullable(),
  overview: z.string().nullable(),
  releaseDate: z.string().nullable(),
  posterUrl: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  externalIds: z.array(
    z.object({
      id: z.string().uuid(),
      provider: z.string(),
      namespace: z.string(),
      externalId: z.string(),
    }),
  ),
  movieDetails: z
    .object({
      runtimeMinutes: z.number().int().nullable(),
      tagline: z.string().nullable(),
      status: z.string().nullable(),
      imdbId: z.string().nullable(),
    })
    .nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CatalogItem = z.infer<typeof catalogItemSchema>;

export const catalogListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  mediaType: mediaTypeSchema.optional(),
  q: z.string().trim().max(200).optional(),
});
export type CatalogListQuery = z.infer<typeof catalogListQuerySchema>;

export const paginatedCatalogResponseSchema = z.object({
  items: z.array(catalogItemSchema),
  pagination: paginationMetaSchema,
});
export type PaginatedCatalogResponse = z.infer<typeof paginatedCatalogResponseSchema>;
