# Play-mode polish + sorting mini-game

## Status (2026-12-25)

Shipped with the playthrough-mode merge: clusters A (navbar), B (reference panel), D (inspection polish) and F (prep window); cluster C (sorting mini-game) and E (impact icons and end-of-day deltas) apart from the item below; from cluster G, the active-rule fix.

Remaining:

- Sorting accuracy in the final log (cluster C step 7; end of day shows it).
- Page-load scoping and the before/after benchmark (cluster G steps 1, 2 and 4).
- Items found during the merge are listed in `play-through-mode-plan.md`.

Follow-up work on branch `playthrough-mode`, after the Track A–E walkthrough.
Source: a list of notes from the user (2026-08-11). Grouped into seven clusters,
each independently shippable. Reviewed by Codex; findings folded in below and
marked **[codex]** where they changed the plan.

## Decisions locked in

- **Sorting answers persist** in a new table, graded at End of Day (no live
  feedback during the round).
- **Prep checklist persists** per playthrough and syncs over realtime.
- **Mail slots** render as a 4×2 block of numbered slots with Reporting apart.
- **A rule with `day_implemented_id = null` is a draft** — never active, never
  rendered, never graded against.
- **A rule with zero conditions matches nothing.** `evaluateRule([]) === false`
  stays; the phase copy claiming "matches every letter" is the bug and gets
  rewritten.

## Rule semantics (settled before Cluster C, because grading depends on them)

A rule is **active on day N** when `day_implemented_id` is set and its day
number ≤ N, and (`day_cancelled_id` is null or its day number > N).

`filterActiveRulesForDay` (`page.tsx:244`) does not implement this consistently
today **[codex]**: when no rule references any day it returns only the rules
with a *null* `day_implemented_id` (i.e. exactly the drafts), and otherwise it
excludes them. Both branches get replaced by the rule above, and the stale doc
comment goes with them. This is a live bug — it decides which rules the sorting
phase shows — so it ships in Cluster G with the rest of the `page.tsx` data work.

**Precedence** for grading, matching the phase copy: among the rules that match
a letter, the one implemented on the highest day number wins; ties break on the
higher `sort_order`. A matching rule whose destination is unset (both
`destination_slot` null and `routes_to_reporting` false — the schema allows this,
it only forbids *both* being set: `0042_sorting_rules_revamp.sql:59`) **[codex]**
is treated as "no destination", which grading reports distinctly from "no rule
matched".

---

## Cluster A — Navbar

Files: `_components/play-navbar.tsx`, `game-timer.tsx`, `phase-timer.tsx`,
`phase-nav.tsx`, `play-mode-shell.tsx`, `src/components/variable-hud.tsx`.

1. **Center the timing cluster.** One centered group: `‹ | D3 ▾ | Inspection ▾ | ›`
   with the game clock and phase clock. Left holds exit + name; right holds
   avatars + menu.
2. **No layout jump as values change.** Every numeric readout gets
   `font-mono tabular-nums` plus a fixed `min-w` sized to its widest value
   (`00:00:00` / `-00:00`), so ticking never reflows its neighbours.
3. **Day dropdown → phase submenu.** Clicking `D3` lists all days; hovering a
   day opens its four phases; picking one calls the existing `goToPhase`.
   Unreached (day, phase) pairs are disabled — `isBeforeFurthest` already
   computes this.
4. **Phase dropdown.** Clicking the phase label lists the four phases *of the
   current day*, same gating.
5. **Prev/next flank the day+phase pair** (`‹` left of the day, `›` right of
   the phase).
6. **Icons.** Stopwatch for game length, hourglass for phase remaining.
7. **Controls move into popovers.** Clicking either clock opens a popover with
   that clock's controls: pause/resume + restart for the game clock;
   pause/resume, restart, ±5/15/30s for the phase clock. The inline `+5s/+15s/…`
   row in the phase header goes away.
8. **Kill the duplicated name.** The name renders once, on the left; the
   `<VariableHud>`'s `playthroughName` badge is dropped in play mode (that is
   the right-aligned pill the user asked about).
9. **No live impact HUD in play mode.** `<VariableHud>` comes out of the play
   navbar entirely — impacts are an End-of-Day reveal (Cluster E). The HUD stays
   on the planner surfaces that use it today.

## Cluster B — Reference panel

Files: `reference-panel.tsx`, `reference-city-list.tsx`,
`reference-citizen-directory.tsx`, new `_components/rule-list.tsx`.

1. **Bigger popover** — from `w-80` / `max-h-96` to `w-[min(680px,90vw)]` and
   `max-h-[70vh]`.
2. **City codes never wrap.** The code column gets `whitespace-nowrap` and a
   `min-w` wide enough for the longest code; the name column absorbs the slack.
   Same for the citizen directory's code column.
3. **New "Sorting Rules" tab** showing the rules active for the current day.
   `ConditionChip` + `RuleRow` are currently private to `phase-sorting.tsx`
   **[codex]**, so this starts by extracting them into a shared `RuleList`
   (`RulePill` / `SlotPill` are already shared exports); both surfaces then
   render the same component.

## Cluster C — Sorting mini-game

New: migration `<ts>_playthrough_sorting_answers.sql`, `sorting-letter-card.tsx`,
`mail-slot-grid.tsx`, `src/lib/playthrough/sorting-grade.ts`.
Touches: `phase-sorting.tsx`, `page.tsx`, `_actions/play-actions.ts`,
`src/lib/db/types.ts`.

1. **Letter stack.** The day's `sorting_letters_view` rows render as a stack of
   letter rectangles, topmost interactive:
   - recipient block centered, large type;
   - sender block upper-left, smaller;
   - a circular stamp upper-right filled with the **sender nation's**
     `color_hex`. The view exposes only `sorting_letters.*` + `day_number` +
     `content_id` **[codex]**, so the page loads `nations` separately (tiny
     table) and resolves `sender_nation_id` client-side.
2. **Mail slot grid.** Slots 1–8 in a 4×2 block, Reporting apart to the side.
   Clicking a slot files the top letter there and advances the stack.
3. **Persist the answer.**
   ```
   playthrough_sorting_answers(
     id, playthrough_id fk cascade, sorting_letter_id fk cascade,
     chosen_slot int null check (chosen_slot between 1 and 8),
     chose_reporting boolean not null default false,
     answered_at timestamptz not null default now(), answered_by uuid,
     unique (playthrough_id, sorting_letter_id),
     check (not (chose_reporting and chosen_slot is not null))
   )
   ```
   FKs, the slot range check and the slot-XOR-reporting check are all explicit
   **[codex]**. RLS follows `20260527121220_playthrough_play_mode.sql:171`; the
   table is added to the `supabase_realtime` publication with
   `replica identity full`, **and** to both client allowlists — `SYNC_TABLES` in
   `use-playthrough-sync.ts:11` and `postgresTables` in `play-mode-shell.tsx:92`
   **[codex]** — since neither picks tables up by prefix.
4. **Writes are last-write-wins** on the unique pair, with `answered_by` +
   `answered_at` recorded **[codex]**. Play mode is a shared board: two people
   filing the same letter is a correction, not a conflict, and the row shows who
   filed it last.
5. **Grading.** `gradeSortingAnswers()` runs the pure `evaluateRule` over the
   day's active rules per the precedence above, and reports one of: correct,
   wrong slot, matched-but-no-destination, or no-rule-matched.
6. **Grades freeze at End of Day.** Deriving live means editing a rule later
   silently rewrites an old run's score **[codex]**. So the day's sorting grade
   is computed when the run advances past that day's sorting phase and stored
   alongside the answers (`graded_correct boolean`, `graded_at`); an in-progress
   day derives on the fly. Re-visiting a past day shows the frozen grade.
7. **Accuracy surfaces at End of Day** and in the final log: `n/m correct` plus a
   per-letter list of the misses.

## Cluster D — Inspection polish

File: `phase-inspection.tsx`.

1. **Un-mute the unchosen state.** Before a choice, every action reads at full
   opacity. After a choice, the non-selected ones mute; the selected one keeps
   its ring.
2. **Deselect already works** — clicking the chosen action clears it
   (confirmed **[codex]**); the change is that the affordance is now legible.
3. **Cap the reading width.** Letter content gets `max-w-[70ch] mx-auto`.

## Cluster E — End of Day impacts

Files: `phase-end-of-day.tsx`, `src/lib/playthrough/variables.ts`,
`src/components/impact-tile.tsx` (reuse), `final-log.tsx`.

1. **Canonical icons + colors everywhere.** `IMPACT_TILE_PRESETS`
   (`IconHammer` amber / `IconDiamond` fuchsia / `IconCircleMinus` red /
   `IconWorldBolt` cyan) and `IMPACT_CHIP_COLORS` already exist; nations use
   their own `color_hex` + `icon_*`. End of Day, the final log, and the ending
   screen switch to them.
2. **Show the round's delta and the new total** (`+2 → 5`), the delta being the
   sum over actions chosen during that day's inspection.

## Cluster F — Prep window

New: migration `<ts>_playthrough_prep_checks.sql`, `prep-window.tsx`.
Touches: `phase-sorting.tsx`, `page.tsx`, `_actions/play-actions.ts`,
`src/lib/db/types.ts`.

1. **Appears once the sorting phase starts**, listing two checklists: the next
   round's sorting letters, and the inspection letters to prep for that same
   round.
2. **Ticks persist + sync**: `playthrough_prep_checks(playthrough_id, item_type
   check (item_type in ('sorting_letter','inspection_letter')), item_id,
   checked_at, checked_by)`, unique on the triple, written with
   `on conflict do nothing` so concurrent ticks are idempotent **[codex]**.
   Same RLS + realtime publication + both client allowlists as Cluster C.
3. **Rolls forward at day N+1 top-of-day, not day N inspection** **[codex]**.
   Next-day prep depends on branch letters, which only resolve once day N's
   inspection *exits* — that is when `advance_phase` inserts the fallback
   choices (`20260527185748_advance_phase_rpc.sql:119`). Reading it any earlier
   shows a list that is about to change.
4. **Not cascaded.** Back-nav that supersedes future progress
   (`cascade_action_change`) deliberately leaves sorting answers and prep checks
   alone: answers are keyed to a sorting letter on a fixed day, and a re-run of
   the same day should keep them. Called out here because the cascade RPC clears
   choices, phase logs and fired segments, so the omission is a decision, not an
   oversight **[codex]**.

## Cluster G — Page-load cost

File: `page.tsx`.

The route issues twelve queries on every render regardless of phase, including
`actions.select("*")` and `action_templates.select("*")` — whole-table reads that
grow with the story, not the playthrough. Advancing a phase pays this twice
(server action, then revalidated render).

1. **Scope the whole-table reads.** `actions` filtered to the delivered letters'
   ids; templates filtered to the referenced template ids.
2. **Gate only what is genuinely phase-local** — the sorting rules, conditions
   and sorting letters. Choices, actions, templates and fired segments stay
   loaded regardless **[codex]**: back/forward nav renders historical phases and
   the final log reads all of them, so gating those would break both.
3. **Fix + fold `filterActiveRulesForDay`** (see Rule semantics) into the main
   fan-out instead of a second round-trip.
4. **Benchmark before and after.** The 370–760 ms figure came from this
   session's dev-server log against the remote DB, not a repeatable harness
   **[codex]** — re-measure with a fixed request count and record both numbers.

---

## Sequencing

`G` lands first (it rewrites the `page.tsx` data layer that `C` and `F` extend,
and carries the active-rule fix `C` grades against). `A`, `B`, `D`, `E` are
independent of each other and of `G`. `C` then `F`; both add migrations, and
each must use `supabase migration new` so the timestamps are unique and sort
after `20260529231932_action_cascade.sql` **[codex]**.

## Testing

Per `docs/testing-protocol.md`:

- Unit: `sorting-grade.ts` precedence + the four outcome cases; the active-rule
  predicate (including the null-`day_implemented_id` draft case); the delta math
  in `variables.ts`; day/phase reachability behind the navbar dropdowns.
- Integration: RLS + uniqueness + the two check constraints on both new tables;
  the new server actions; a regression that a draft rule never appears in the
  active set.
- UI-only clusters (A, B, D) ride on typecheck + lint + a manual pass.
