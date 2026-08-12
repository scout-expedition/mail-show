// C2 — Sorting phase content.
//
// Read-only render of the active sorting rules for the current day.
// Reuses `RulePill` (the diamond glyph) and `SlotPill` from the sorting rules
// UI. The ≤3 conditions cap was lifted by 0042_sorting_rules_revamp.sql —
// renders however many condition rows the rule has.

import { RuleList } from "./rule-list";
import type { Day, SortingRule, SortingRuleCondition } from "@/lib/db/types";

// ── Phase wrapper ─────────────────────────────────────────────────────────────

/**
 * C2 — Sorting phase. Server-friendly (no "use client"). Renders active rules
 * for the current day in display order.
 *
 * A rule is "active" on a given day when:
 *   - `day_implemented_id` is null OR its day number ≤ current day's number.
 *   - `day_cancelled_id` is null OR its day number > current day's number.
 *
 * The page server component is responsible for passing only the active rules;
 * this component renders whatever it receives.
 */
export function PhaseSorting({
  day,
  rules,
  conditionsByRule,
}: {
  day: Day;
  /** Active sorting rules for this day, in sort_order. */
  rules: SortingRule[];
  /** Map of rule_id → ordered conditions. */
  conditionsByRule: Record<string, SortingRuleCondition[]>;
}) {
  return (
    <div className="flex flex-col gap-6">
      {/* Phase header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Sorting — {day.identifier}
            {day.name ? ` — ${day.name}` : ""}
          </div>
          <p className="text-xs text-muted-foreground/70">
            Sort each letter according to the rules below. Most recently
            implemented rule takes precedence on conflict.
          </p>
        </div>
        {/* Timer slot (Track A) */}
      </div>

      {/* Rules list */}
      <RuleList
        rules={rules}
        conditionsByRule={conditionsByRule}
        emptyMessage={`No active sorting rules for ${day.identifier}.`}
      />
    </div>
  );
}
