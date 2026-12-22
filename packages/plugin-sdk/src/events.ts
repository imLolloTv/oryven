import { z } from "zod";

export const CORE_EVENT_TYPES = [
  "media.created",
  "media.updated",
  "library.item.added",
  "library.item.updated",
  "library.item.removed",
  "activity.created",
  "activity.updated",
  "activity.deleted",
  "playback.progress",
  "collection.created",
  "collection.updated",
  "notification.created",
  "user.created",
  "plugin.activated",
  "plugin.deactivated",
  "plugin.updated",
  "plugin.event",
  "system.update.available",
] as const;

export const coreEventTypeSchema = z.enum(CORE_EVENT_TYPES);
export type CoreEventType = z.infer<typeof coreEventTypeSchema>;

export const eventEnvelopeSchema = z.object({
  id: z.string().uuid(),
  type: coreEventTypeSchema,
  version: z.number().int().min(1),
  timestamp: z.string().datetime(),
  source: z.string().min(1),
  idempotencyKey: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;
