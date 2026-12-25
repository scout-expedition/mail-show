// C2 — Sorting phase content.
//
// Read-only render of the active sorting rules for the current day.
// Reuses `RulePill` (the diamond glyph) and `SlotPill` from the sorting rules
// UI. The ≤3 conditions cap was lifted by 0042_sorting_rules_revamp.sql —
// renders however many condition rows the rule has.

import { cn } from "@/lib/utils";
import { countFiledLetters } from "@/lib/playthrough/sorting-grade";
import { MailSlotGrid } from "./mail-slot-grid";
import { RuleList } from "./rule-list";
import { SortingLetterCard } from "./sorting-letter-card";
import type {
  Day,
  Nation,
  SortingLetterView,
  SortingRule,
  SortingRuleCondition,
} from "@/lib/db/types";

/** How many cards behind the top one peek out of the stack. */
const STACK_PEEK = 4;

// ── Phase wrapper ─────────────────────────────────────────────────────────────

/**
 * C2 — Sorting phase. Server-friendly (no "use client"). Renders active rules
 * for the current day in display order, plus the sorting mini-game itself
 * (the day's letters as a physical stack + the mail slot targets).
 *
 * A rule is "active" on a given day when:
 *   - `day_implemented_id` is null OR its day number ≤ current day's number.
 *   - `day_cancelled_id` is null OR its day number > current day's number.
 *
 * The page server component is responsible for passing only the active rules;
 * this component renders whatever it receives.
 *
 * Grading is never shown here — only End of Day reveals correctness.
 */
export function PhaseSorting({
  day,
  rules,
  conditionsByRule,
  sortingLetters = [],
  nationsById,
  answeredLetterIds,
  onFileLetter,
}: {
  day: Day;
  /** Active sorting rules for this day, in sort_order. */
  rules: SortingRule[];
  /** Map of rule_id → ordered conditions. */
  conditionsByRule: Record<string, SortingRuleCondition[]>;
  /** The day's sorting letters, in sort_id order. */
  sortingLetters?: SortingLetterView[];
  /** Nation lookup, for the sender stamp's color + icon. */
  nationsById?: Map<string, Nation>;
  /** Letters already filed — skipped past in the stack. */
  answeredLetterIds?: Set<string>;
  /** Called with the top letter's id when a mail slot is clicked. */
  onFileLetter?: (
    letterId: string,
    slot: number | null,
    reporting: boolean
  ) => void;
}) {
  const answered = answeredLetterIds ?? new Set<string>();
  const unanswered = sortingLetters.filter((l) => !answered.has(l.id));
  const topLetter = unanswered[0] ?? null;
  const peek = unanswered.slice(0, STACK_PEEK);

  return (
    <div className="flex flex-col gap-6">
      {/* Phase header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Sorting — {day.identifier}
            {day.name ? ` — ${day.name}` : ""}
          </div>
          <p className="max-w-prose text-xs text-muted-foreground/70">
            Drag the top letter onto a slot, or click a slot to file it. Most
            recently implemented rule takes precedence on conflict.
          </p>
        </div>
        {/* Timer slot (Track A) */}
      </div>

      {/* Sorting round: letter stack + mail slot targets */}
      <div className="flex flex-wrap items-start gap-8 rounded-lg border border-border bg-card/40 p-4">
        <div className="relative h-48 w-72 shrink-0">
          {peek.length === 0 ? (
            <div className="flex h-full w-full items-center justify-center rounded-md border border-dashed border-border text-center text-sm text-muted-foreground">
              {sortingLetters.length === 0
                ? "No sorting letters for this day."
                : `All ${sortingLetters.length} letters sorted.`}
            </div>
          ) : (
            peek.map((letter, idx) => {
              const isTop = idx === 0;
              const nation = letter.sender_nation_id
                ? nationsById?.get(letter.sender_nation_id)
                : undefined;
              return (
                <div
                  key={letter.id}
                  // Only the top letter drags. That keeps the drop targets
                  // payload-free — whatever lands on a slot is by definition
                  // the letter the player is holding.
                  draggable={isTop && Boolean(onFileLetter)}
                  onDragStart={(e) => {
                    // Firefox aborts a drag that carries no data.
                    e.dataTransfer.setData("text/plain", letter.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  className={cn(
                    "absolute inset-0",
                    isTop
                      ? onFileLetter && "cursor-grab active:cursor-grabbing"
                      : "pointer-events-none"
                  )}
                  style={{
                    transform: `translate(${idx * 6}px, ${idx * 6}px) rotate(${
                      idx === 0 ? 0 : (idx % 2 === 0 ? 1 : -1) * idx * 1.5
                    }deg)`,
                    zIndex: peek.length - idx,
                  }}
                >
                  <SortingLetterCard
                    letter={letter}
                    senderNationColorHex={nation?.color_hex ?? null}
                    senderNationIconType={nation?.icon_type ?? null}
                    senderNationIconValue={nation?.icon_value ?? null}
                    className={isTop ? "shadow-xl" : "shadow-md opacity-90"}
                  />
                </div>
              );
            })
          )}
        </div>

        <MailSlotGrid
          disabled={!topLetter}
          filedCount={countFiledLetters(sortingLetters, answered)}
          total={sortingLetters.length}
          onFile={(slot, reporting) => {
            if (topLetter) onFileLetter?.(topLetter.id, slot, reporting);
          }}
        />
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
