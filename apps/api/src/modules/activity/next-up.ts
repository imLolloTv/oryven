/**
 * Library statuses eligible to appear in the Next Up queue:
 * - `in_progress`: actively watched TV shows (prioritized first)
 * - `planned`: unstarted or reset-to-planned TV shows (e.g. after deleting the only logged watch)
 * Excluded: `completed`, `paused`, `dropped`.
 */
export const NEXT_UP_ELIGIBLE_STATUSES = ["in_progress", "planned"] as const;

export type NextUpEligibleStatus = (typeof NEXT_UP_ELIGIBLE_STATUSES)[number];

export function isStatusEligibleForNextUp(status: string): status is NextUpEligibleStatus {
  return (NEXT_UP_ELIGIBLE_STATUSES as readonly string[]).includes(status);
}
