import { utcWeekStart } from "@/lib/localDate";

/**
 * This week's XP from a `user_xp` row.
 *
 * The figure belongs to the week written beside it. A learner who earns
 * nothing keeps last week's until the Monday job resets it, so a row from an
 * earlier week counts as 0.
 */
export function weeklyXp(
  row: { xp_this_week?: number | null; week_start_date?: string | null } | null | undefined,
  now: Date = new Date(),
): number {
  if (!row?.week_start_date || row.week_start_date < utcWeekStart(now)) return 0;
  return row.xp_this_week ?? 0;
}
