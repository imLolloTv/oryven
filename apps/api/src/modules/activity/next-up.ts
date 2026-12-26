/**
 * Library statuses eligible to appear in the Next Up queue:
 * Only `in_progress` TV shows belong in Next Up ("continue watching").
 * Excluded: `planned` (never started / reset to 0 watches), `completed`, `paused`, `dropped`.
 */
export const NEXT_UP_ELIGIBLE_STATUSES = ["in_progress"] as const;

export type NextUpEligibleStatus = (typeof NEXT_UP_ELIGIBLE_STATUSES)[number];

export function isStatusEligibleForNextUp(status: string): status is NextUpEligibleStatus {
  return (NEXT_UP_ELIGIBLE_STATUSES as readonly string[]).includes(status);
}
