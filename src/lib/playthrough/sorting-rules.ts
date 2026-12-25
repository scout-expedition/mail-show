import type { Day, SortingRule } from "@/lib/db/types";

/**
 * Whether a sorting rule is in force on a given day.
 *
 * A rule is active when it has been implemented on or before the day, and has
 * not yet been cancelled:
 *
 *   - `day_implemented_id` is set AND that day's number ≤ `dayNumber`
 *   - `day_cancelled_id` is null OR that day's number > `dayNumber`
 *
 * A rule with no `day_implemented_id` is a **draft** — it has not been put into
 * force, so it never matches, never renders in play mode, and is never graded
 * against. (The previous inline filter in the playthrough route disagreed with
 * itself: with no day-referencing rules present it returned *only* the drafts,
 * and otherwise excluded them.)
 *
 * `dayNumberById` maps `days.id` → `days.number`; callers already hold the full
 * day list, so this stays pure and costs no extra query.
 */
export function isRuleActiveOnDay(
  rule: SortingRule,
  dayNumber: number,
  dayNumberById: Map<string, number>
): boolean {
  if (!rule.day_implemented_id) return false;
  const implementedNum = dayNumberById.get(rule.day_implemented_id);
  if (implementedNum == null || implementedNum > dayNumber) return false;

  if (!rule.day_cancelled_id) return true;
  const cancelledNum = dayNumberById.get(rule.day_cancelled_id);
  // An unresolvable cancel day is treated as "not cancelled" — the rule stays
  // in force rather than silently vanishing.
  return cancelledNum == null || cancelledNum > dayNumber;
}

/** Filter a rule list down to the rules in force on `day`, preserving order. */
export function activeRulesForDay(
  rules: SortingRule[],
  day: Day | null,
  allDays: Day[]
): SortingRule[] {
  if (!day) return [];
  const dayNumberById = new Map(allDays.map((d) => [d.id, d.number]));
  return rules.filter((r) => isRuleActiveOnDay(r, day.number, dayNumberById));
}
