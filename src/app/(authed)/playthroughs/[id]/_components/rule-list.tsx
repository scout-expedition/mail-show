// Shared sorting-rules list — used by the sorting phase (`phase-sorting.tsx`)
// and the reference panel's "Sorting Rules" tab, so both render identically.
//
// Reuses `RulePill` (the diamond glyph) and `SlotPill` from the sorting rules
// UI. The ≤3 conditions cap was lifted by 0042_sorting_rules_revamp.sql —
// renders however many condition rows the rule has.

import {
  RULE_OPERATOR_LABELS,
  RULE_TARGET_LABELS,
} from "@/lib/db/enums";
import { RulePill } from "@/app/(authed)/sorting/rules/rule-pill";
import { SlotPill } from "@/app/(authed)/sorting/rules/slot-pill";
import type { SortingRule, SortingRuleCondition } from "@/lib/db/types";

// ── Condition chip ────────────────────────────────────────────────────────────

export function ConditionChip({ condition }: { condition: SortingRuleCondition }) {
  const targetLabel = RULE_TARGET_LABELS[condition.target] ?? condition.target;
  const operatorLabel = RULE_OPERATOR_LABELS[condition.operator] ?? condition.operator;
  const valueLabel = condition.reference_value ?? condition.reference_type;

  return (
    <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-card px-2 py-1 font-mono text-xs text-foreground">
      <span className="text-muted-foreground">{targetLabel}</span>
      <span className="font-semibold">{operatorLabel}</span>
      <span className="text-foreground/80">{valueLabel}</span>
    </span>
  );
}

// ── Rule row ─────────────────────────────────────────────────────────────────

export function RuleRow({
  rule,
  conditions,
}: {
  rule: SortingRule;
  conditions: SortingRuleCondition[];
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2">
        <RulePill letter={rule.letter} color={rule.color_hex} />
        <SlotPill
          slot={rule.destination_slot}
          reporting={rule.routes_to_reporting}
        />
        {rule.summary ? (
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {rule.summary}
          </span>
        ) : null}
      </div>

      {/* Conditions */}
      {conditions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pl-1">
          {conditions.map((c) => (
            <ConditionChip key={c.id} condition={c} />
          ))}
        </div>
      ) : (
        <p className="pl-1 text-xs italic text-muted-foreground/50">
          No conditions — matches every letter.
        </p>
      )}

      {/* Storage location (if set) */}
      {rule.storage_location ? (
        <p className="pl-1 font-mono text-[11px] text-muted-foreground/70">
          Storage: {rule.storage_location}
        </p>
      ) : null}
    </div>
  );
}

// ── List ─────────────────────────────────────────────────────────────────────

/** Renders a list of `RuleRow`s (or an empty state when `rules` is empty). */
export function RuleList({
  rules,
  conditionsByRule,
  emptyMessage = "No active sorting rules.",
}: {
  rules: SortingRule[];
  conditionsByRule: Record<string, SortingRuleCondition[]>;
  emptyMessage?: string;
}) {
  if (rules.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {rules.map((rule) => (
        <RuleRow
          key={rule.id}
          rule={rule}
          conditions={conditionsByRule[rule.id] ?? []}
        />
      ))}
    </div>
  );
}
