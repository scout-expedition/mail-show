# Playthrough Mode Merge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the `playthrough-mode` branch on `main`, with its unfinished pieces closed, so the remote playtest work (player link, operator console) has a base to build on.

**Architecture:** A new integration branch off current `main` merges the branch's backed-up tip (which includes the work that is still uncommitted in the old worktree). Three follow-up commits on that branch close the gaps: one forward-only migration that brings the branch's database functions in line with `main`'s member access model, a test for the `stamp_valid` fix, and the top-of-day report wiring. Production's schema is brought up to date by hand before the pull request merges, because merging deploys code that needs it.

**Tech Stack:** Next 16 (App Router, Server Actions), Supabase (Postgres, RLS, realtime), Vitest (unit and integration), Playwright (end to end), pnpm.

**Spec:** `docs/plans/active/remote-playtest-mode-design.md` (delivery step 1). Background: `docs/plans/active/project-audit-roadmap.md` lines 28-29 and 83-88, `docs/superpowers/handoffs/2026-12-23-production-followups.md`.

## Global Constraints

- Work in the worktree `/Users/corey/.t3/worktrees/mail-show/t3-4b764c58-ed1a4074b11f199e`. Do not edit, commit in, or clean the worktree at `/Users/corey/Documents/code/mail-show-worktrees/playthrough-mode`; its five modified files are Corey's and are already preserved in commit `01ebb1d`.
- Never rename, edit or delete an existing migration file. Production has some of them applied by hand. All schema changes go in new timestamp-named files created with `supabase migration new <name>`.
- `pnpm dev` and `.env.local` point at the production database. Run nothing that writes to it except in Task 6, and only after Corey confirms. Unit, integration and end-to-end tests use the local Supabase stack.
- Never run `pnpm db:migrate`. Apply migrations locally with `supabase db reset`. The local stack is shared with other worktrees: a reset drops their migrations, so check `supabase status` and tell Corey before resetting if another worktree's dev work is in progress.
- Integration tests need Node 22 or newer.
- Before `supabase start`, `pnpm build`, `pnpm test:int`, `pnpm test:e2e` or a dev server: run `pmset -g batt`. On `Battery Power`, report the charge and ask Corey before starting.
- The repository is public. Commit messages, the pull request body and committed docs describe access changes neutrally ("align playthrough functions with the member access model") and say nothing about what production currently allows.
- Parallel subagents share one git index: commit with `git commit --only -- <paths>`.
- Read `node_modules/next/dist/docs/` before writing Next code. `src/proxy.ts` is the request middleware; do not create `src/middleware.ts`.
- No new shared UI components. Task 4 reuses `PhaseTopOfDay` and `MiddleItem` as they are.

**User decisions (already made):**
- "merge `playthrough-mode` to `main` first (fix `stamp_valid`, top-of-day gap), then build link + dashboard on top" (approved 2026-12-24).
- "yes, approved, start the plan for step 1" (spec approval, 2026-12-24).
- From the roadmap, line 86: `osc-mvp` is reworked onto the `playthrough-mode` timer later. This plan changes nothing for `osc-mvp`.

## Decisions made in this plan

- **Top of day follows authoring, not the fired log.** It shows segments whose `report_segments_view.effective_day_id` is the current day, the same rule the morning report editor uses. The `advance_phase` function records fired segments under "day after the choice" and ignores delivery overrides and offsets, so the final log can disagree with top of day for a segment that has an override. That function is replaced in spec step 4 (phase-close operation); the mismatch is fixed there, not here.
- **Search path for the three remaining functions is `public, pg_temp`, not empty.** `main` sets an empty search path on the pause, resume and clock functions because their bodies are schema-qualified. `advance_phase`, `cascade_action_change` and `playthroughs_validate_ending_document` have not been checked for that, and an empty path would break any unqualified reference at run time.
- **The reference-map storage bucket stays public-read.** It holds one map image and is public by design.
- **Additive schema goes to production before the code.** The usual rule here is "deploy the reading code, then migrate the data". These migrations only add tables, columns, functions and a view; the code on `main` today ignores them, and the merged code cannot render without them. So Task 6 runs before the merge in Task 7.

## Review Focus

1. **A run already sitting in top of day when the code deploys.** A reasonable person expects the morning report to appear on reload, with no need to restart the run. Pinned by the `buildMiddleItems` tests in Task 4 (pure function of loaded rows, no stored state).
2. **A day with no report blocks and no landing segments.** Expect the intro and sign-off only, no crash and no empty placeholder cards. Pinned in Task 4.
3. **A stored letter-group anchor whose group no longer lands on that day** (content was re-planned after the anchor was saved). Expect it to be skipped silently. Pinned in Task 4.
4. **A sorting letter with an invalid stamp.** Expect rules on the stamp to see `false`, not the pre-rename column. Pinned in Task 3.
5. **Production holding only some of the branch's objects, or holding them with settings that differ from the migrations.** Expect the final state to be the same whichever subset was there. Pinned by the idempotence run in Task 2 (apply the alignment migration twice) and the inventory step in Task 6.

---

### Task 1: Integration branch and merge

**Goal:** A branch off current `main` that contains everything on `playthrough-mode`, including the previously uncommitted work, with the one conflict resolved and the static checks green.

**Files:**
- Modify: `src/app/(authed)/inspection/actions/actions.test.ts` (conflict, around lines 100-117)
- Everything else arrives through the merge.

**Acceptance Criteria:**
- [ ] Branch `merge/playthrough-mode` exists, based on `origin/main`, and `git merge-base --is-ancestor 01ebb1d HEAD` exits 0.
- [ ] `git diff --name-only --diff-filter=U` prints nothing.
- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm test` all exit 0.
- [ ] `git grep -n is_counterfeit -- src tests` prints nothing.

**Verify:** `pnpm typecheck && pnpm lint && pnpm test` → all pass.

**Steps:**

- [ ] **Step 1: Create the branch**

```bash
cd /Users/corey/.t3/worktrees/mail-show/t3-4b764c58-ed1a4074b11f199e
git fetch origin
git switch -c merge/playthrough-mode origin/main
git cherry-pick 6222b82   # the design doc commit from t3/playthrough-mode-dashboard
```

Also bring this plan file and its `.tasks.json` across if they were committed on `t3/playthrough-mode-dashboard` after `6222b82` (`git cherry-pick <sha>` for each).

- [ ] **Step 2: Merge the backed-up tip**

```bash
git merge --no-ff origin/backup/playthrough-mode-2026-12-23
```

Expected: one conflict, in `src/app/(authed)/inspection/actions/actions.test.ts`. `src/app/(authed)/settings/page.tsx` and `tests/integration/rls.test.ts` merge automatically.

- [ ] **Step 3: Resolve the conflict**

Both sides fixed the same flaky test name. Keep `main`'s version: the `testName` import and `testName("renamed")`. Drop the branch's literal `"__INT_TEST__renamed-patch"`. Keep the branch's explanatory comment only if it still describes the code.

```bash
git add "src/app/(authed)/inspection/actions/actions.test.ts"
git commit --no-edit
```

- [ ] **Step 4: Check the automatic merges by eye**

`src/app/(authed)/settings/page.tsx` must still have `main`'s signed-in check before the service-role client is created, followed by the branch's reference-settings query. `tests/integration/rls.test.ts` must have both `main`'s `reconcile_piece_group` test and the branch's five extra `PROTECTED_TABLES` entries.

- [ ] **Step 5: Static checks**

Run: `pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm test`
Expected: all pass. Fix only what the merge broke; report anything else as a finding instead of fixing it here.

---

### Task 2: Align playthrough functions with the member access model

**Goal:** One forward-only, repeatable migration that leaves every database object from the branch in the same access state as the rest of `main`, whichever order earlier migrations ran in, plus tests that pin it.

**Files:**
- Create: `supabase/migrations/<timestamp>_playthrough_access_alignment.sql` (via `supabase migration new playthrough_access_alignment`)
- Modify: `tests/integration/rls.test.ts`

**Acceptance Criteria:**
- [ ] After `supabase db reset`, an anonymous client calling `advance_phase` or `cascade_action_change` gets error code `42501`.
- [ ] `playthrough_sorting_answers` and `playthrough_prep_checks` are in `PROTECTED_TABLES`.
- [ ] Running the migration file a second time against the reset database exits 0 and changes nothing.
- [ ] `pnpm test:int` passes, including the existing `playthrough_advance_phase` and `playthrough_cascade_action_change` suites (they call the functions as a signed-in member or service role, so they prove the grants and the search path did not break them).

**Verify:** `supabase db reset && pnpm test:int` → all pass.

**Steps:**

- [ ] **Step 1: Write the failing tests**

In `tests/integration/rls.test.ts`, add the two tables to `PROTECTED_TABLES`, after `"playthrough_reference_settings"`:

```ts
  "playthrough_sorting_answers",
  "playthrough_prep_checks",
```

Add after the existing `reconcile_piece_group` test, inside `describe("RLS via anon client", ...)`:

```ts
  it("should deny anon execution of advance_phase", async () => {
    const { error } = await anon.rpc("advance_phase", {
      p_id: "00000000-0000-0000-0000-000000000000",
      expected_phase: "top_of_day",
    });
    expect(error?.code).toBe("42501");
  });

  it("should deny anon execution of cascade_action_change", async () => {
    const { error } = await anon.rpc("cascade_action_change", {
      p_id: "00000000-0000-0000-0000-000000000000",
      changed_letter_id: "00000000-0000-0000-0000-000000000000",
      old_action_id: "00000000-0000-0000-0000-000000000000",
    });
    expect(error?.code).toBe("42501");
  });
```

- [ ] **Step 2: Run them and watch the two function tests fail**

Run: `supabase db reset && pnpm test:int -- tests/integration/rls.test.ts`
Expected: the two new function tests FAIL (no error returned, or a different code). The two table rows pass already.

- [ ] **Step 3: Write the migration**

```bash
supabase migration new playthrough_access_alignment
```

Contents:

```sql
-- Bring the playthrough objects in line with the access model used by the rest
-- of the schema: signed-in members and service_role only.
--
-- Every statement is safe to repeat and tolerates a missing object, so the
-- file gives the same result on a fresh reset and on a database where the
-- earlier playthrough migrations were applied by hand, in any order.

-- Functions whose bodies schema-qualify every reference: empty search path.
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'pause_playthrough',
        'resume_playthrough',
        'get_server_epoch_seconds'
      )
  loop
    execute format('alter function %s security invoker', fn);
    execute format('alter function %s set search_path = ''''', fn);
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

-- Functions whose bodies have not been schema-qualified: pin the path to
-- public so unqualified references keep resolving.
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'advance_phase',
        'cascade_action_change',
        'playthroughs_validate_ending_document'
      )
  loop
    execute format('alter function %s security invoker', fn);
    execute format('alter function %s set search_path = public, pg_temp', fn);
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

alter view if exists public.playthrough_delivered_letters_view
  set (security_invoker = true);
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `supabase db reset && pnpm test:int`
Expected: all pass.

- [ ] **Step 5: Prove the file is repeatable**

```bash
docker exec -i supabase_db_mail-show psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - \
  < supabase/migrations/*_playthrough_access_alignment.sql
pnpm test:int -- tests/integration/rls.test.ts
```

Expected: `psql` exits 0, tests still pass. If the container name differs, read it from `docker ps --filter name=supabase_db`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/*_playthrough_access_alignment.sql
git commit --only -m "fix(db): align playthrough functions with the member access model" \
  -- supabase/migrations tests/integration/rls.test.ts
```

---

### Task 3: Pin the stamp_valid fix with a test

**Goal:** A unit test that fails if sorting grading stops reading the letter's `stamp_valid` value.

**Files:**
- Modify: `src/lib/playthrough/sorting-grade.test.ts`

**Acceptance Criteria:**
- [ ] Two new tests in the `ruleContextForLetter` block pass.
- [ ] Temporarily changing `stamp_valid: letter.stamp_valid` in `src/lib/playthrough/sorting-grade.ts` to `stamp_valid: true` makes the invalid-stamp test fail (then revert).

**Verify:** `pnpm test -- src/lib/playthrough/sorting-grade.test.ts` → all pass.

**Steps:**

- [ ] **Step 1: Add the tests**

Inside `describe("ruleContextForLetter", ...)`, after the last existing `it`:

```ts
  it("should carry a valid stamp into the rule context", () => {
    const ctx = ruleContextForLetter(letter({ stamp_valid: true }));
    expect(ctx.stamp_valid).toBe(true);
  });

  it("should carry an invalid stamp into the rule context", () => {
    const ctx = ruleContextForLetter(letter({ stamp_valid: false }));
    expect(ctx.stamp_valid).toBe(false);
  });
```

- [ ] **Step 2: Run them**

Run: `pnpm test -- src/lib/playthrough/sorting-grade.test.ts`
Expected: PASS (the fix is already merged in Task 1).

- [ ] **Step 3: Prove the invalid-stamp test bites**

Change `stamp_valid: letter.stamp_valid` to `stamp_valid: true` in `src/lib/playthrough/sorting-grade.ts`, run the same command, expect the second test to FAIL, then `git checkout -- src/lib/playthrough/sorting-grade.ts`.

- [ ] **Step 4: Commit**

```bash
git commit --only -m "test(playthrough): pin stamp_valid in the sorting rule context" \
  -- src/lib/playthrough/sorting-grade.test.ts
```

---

### Task 4: Show the morning report at top of day

**Goal:** In play mode, top of day renders the day's generic report blocks and the report segments fired by the run's choices, instead of only the intro and sign-off.

**Files:**
- Create: `src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.ts`
- Create: `src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.test.ts`
- Modify: `src/app/(authed)/top-of-day/morning-reports/morning-report-editor.tsx` (the `landingSegments`, `segmentsByLG` and `middleItems` memos, about lines 207-317; `lgById` and `reportGroupByLG` if nothing else uses them)
- Modify: `src/app/(authed)/playthroughs/[id]/page.tsx` (the `Promise.all` at about lines 56-123, and the `<PlayModeShell>` props at about line 339)
- Modify: `src/app/(authed)/playthroughs/[id]/_components/play-mode-shell.tsx` (props at about lines 88-127, `top_of_day` case at about lines 387-396)

**Acceptance Criteria:**
- [ ] `buildMiddleItems` is a pure function with the tests below passing.
- [ ] The morning report editor calls `buildMiddleItems` and its own rendering is unchanged (`pnpm test -- "src/app/(authed)/top-of-day"` passes; `pnpm typecheck` passes).
- [ ] `PhaseTopOfDay` receives the built items, all actions, templates and the run's choices; no empty-array literals remain in the `top_of_day` case.
- [ ] No new component, and `PhaseTopOfDay` itself is not edited.

**Verify:** `pnpm typecheck && pnpm lint && pnpm test -- "src/app/(authed)/top-of-day"` → all pass.

**Steps:**

- [ ] **Step 1: Write the failing tests**

`src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type {
  DayReportBlockView,
  LetterGroup,
  ReportGroup,
  ReportSegmentView,
  Storyline,
} from "@/lib/db/types";
import { buildMiddleItems } from "./build-middle-items";

const DAY = "day-2";

const storyline = { id: "sl-1", sort_order: 0 } as Storyline;

function group(id: string, sequence: number): LetterGroup {
  return { id, storyline_id: "sl-1", sequence } as LetterGroup;
}

function segment(
  id: string,
  letterGroupId: string,
  patch: Partial<ReportSegmentView> = {}
): ReportSegmentView {
  return {
    id,
    letter_group_id: letterGroupId,
    effective_day_id: DAY,
    sort_order: 0,
    variant: "a",
    ...patch,
  } as ReportSegmentView;
}

function block(
  id: string,
  sortOrder: number,
  patch: Partial<DayReportBlockView> = {}
): DayReportBlockView {
  return {
    id,
    day_id: DAY,
    kind: "generic",
    sort_order: sortOrder,
    letter_group_id: null,
    ...patch,
  } as DayReportBlockView;
}

function reportGroup(letterGroupId: string, displayOrder: number): ReportGroup {
  return {
    id: `rg-${letterGroupId}`,
    letter_group_id: letterGroupId,
    display_order: displayOrder,
  } as ReportGroup;
}

function build(patch: Partial<Parameters<typeof buildMiddleItems>[0]> = {}) {
  return buildMiddleItems({
    dayId: DAY,
    blocks: [],
    segments: [],
    letterGroups: [],
    reportGroups: [],
    storylines: [storyline],
    ...patch,
  });
}

describe("buildMiddleItems", () => {
  it("should return nothing for a day with no blocks and no landing segments", () => {
    expect(build()).toEqual([]);
  });

  it("should ignore segments that land on another day", () => {
    const out = build({
      letterGroups: [group("lg-1", 1)],
      segments: [segment("s-1", "lg-1", { effective_day_id: "day-9" })],
    });
    expect(out).toEqual([]);
  });

  it("should order generic blocks and anchored letter groups by sort_order", () => {
    const out = build({
      letterGroups: [group("lg-1", 1)],
      segments: [segment("s-1", "lg-1")],
      blocks: [
        block("b-late", 2),
        block("b-anchor", 1, { kind: "letter_group", letter_group_id: "lg-1" }),
        block("b-early", 0),
      ],
    });
    expect(out.map((it) => it.dragId)).toEqual(["b-early", "b-anchor", "b-late"]);
    expect(out[1]).toMatchObject({
      kind: "letter_group",
      anchorId: "b-anchor",
      storyline,
    });
  });

  it("should skip a stored anchor whose letter group no longer lands on the day", () => {
    const out = build({
      letterGroups: [group("lg-1", 1)],
      blocks: [
        block("b-stale", 0, { kind: "letter_group", letter_group_id: "lg-1" }),
      ],
    });
    expect(out).toEqual([]);
  });

  it("should append unanchored letter groups after stored blocks, by report group order then sequence", () => {
    const out = build({
      letterGroups: [group("lg-a", 2), group("lg-b", 1), group("lg-c", 3)],
      reportGroups: [reportGroup("lg-a", 0), reportGroup("lg-b", 5)],
      segments: [
        segment("s-a", "lg-a"),
        segment("s-b", "lg-b"),
        segment("s-c", "lg-c"),
      ],
      blocks: [block("b-1", 4)],
    });
    expect(out.map((it) => it.dragId)).toEqual([
      "b-1",
      "lg:lg-a",
      "lg:lg-c",
      "lg:lg-b",
    ]);
    expect(out.map((it) => it.sortOrder)).toEqual([4, 5, 6, 7]);
  });

  it("should sort a group's segments by sort_order then variant", () => {
    const out = build({
      letterGroups: [group("lg-1", 1)],
      segments: [
        segment("s-b", "lg-1", { sort_order: 1, variant: "b" }),
        segment("s-a", "lg-1", { sort_order: 1, variant: "a" }),
        segment("s-0", "lg-1", { sort_order: 0, variant: "c" }),
      ],
    });
    const item = out[0];
    expect(item.kind).toBe("letter_group");
    if (item.kind !== "letter_group") return;
    expect(item.segments.map((s) => s.id)).toEqual(["s-0", "s-a", "s-b"]);
  });
});
```

Note on the fourth ordering test: `lg-a` and `lg-c` both have display order 0 (a missing report group counts as 0), so they tie and fall back to sequence (2 before 3); `lg-b` has display order 5 and comes last.

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test -- "src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.test.ts"`
Expected: FAIL, cannot resolve `./build-middle-items`.

- [ ] **Step 3: Write the function**

`src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.ts`. This is the logic from the editor's `landingSegments`, `segmentsByLG` and `middleItems` memos, moved unchanged:

```ts
import type {
  DayReportBlockView,
  LetterGroup,
  ReportGroup,
  ReportSegmentView,
  Storyline,
} from "@/lib/db/types";
import type { MiddleItem } from "./middle-item";

/**
 * Builds a day's ordered middle section: stored generic blocks and anchored
 * letter-group blocks by sort_order, then letter groups that land on the day
 * without a stored anchor.
 *
 * `blocks` must already be limited to the day. `segments` may cover every day;
 * only those whose effective_day_id is `dayId` are used.
 */
export function buildMiddleItems({
  dayId,
  blocks,
  segments,
  letterGroups,
  reportGroups,
  storylines,
}: {
  dayId: string;
  blocks: DayReportBlockView[];
  segments: ReportSegmentView[];
  letterGroups: LetterGroup[];
  reportGroups: ReportGroup[];
  storylines: Storyline[];
}): MiddleItem[] {
  const storylinesById = new Map(storylines.map((s) => [s.id, s]));
  const lgById = new Map(letterGroups.map((g) => [g.id, g]));
  const reportGroupByLG = new Map(
    reportGroups.map((rg) => [rg.letter_group_id, rg])
  );

  const landingSegments = segments.filter((s) => s.effective_day_id === dayId);
  const segmentsByLG = new Map<string, ReportSegmentView[]>();
  for (const s of landingSegments) {
    const arr = segmentsByLG.get(s.letter_group_id) ?? [];
    arr.push(s);
    segmentsByLG.set(s.letter_group_id, arr);
  }
  for (const arr of segmentsByLG.values()) {
    arr.sort(
      (a, b) => a.sort_order - b.sort_order || a.variant.localeCompare(b.variant)
    );
  }

  const landingLGIds = new Set(landingSegments.map((s) => s.letter_group_id));
  const items: MiddleItem[] = [];
  const anchored = new Set<string>();
  let maxSort = -1;
  for (const b of blocks) {
    maxSort = Math.max(maxSort, b.sort_order);
    if (b.kind === "generic") {
      items.push({
        kind: "generic",
        dragId: b.id,
        sortOrder: b.sort_order,
        block: b,
      });
    } else if (b.kind === "letter_group" && b.letter_group_id) {
      if (!landingLGIds.has(b.letter_group_id)) continue;
      const lg = lgById.get(b.letter_group_id);
      if (!lg) continue;
      anchored.add(b.letter_group_id);
      items.push({
        kind: "letter_group",
        dragId: b.id,
        sortOrder: b.sort_order,
        anchorId: b.id,
        letterGroup: lg,
        storyline: storylinesById.get(lg.storyline_id),
        segments: segmentsByLG.get(lg.id) ?? [],
      });
    }
  }
  const unanchored = [...landingLGIds]
    .filter((id) => !anchored.has(id))
    .map((id) => lgById.get(id))
    .filter((g): g is LetterGroup => Boolean(g))
    .sort(
      (a, b) =>
        (reportGroupByLG.get(a.id)?.display_order ?? 0) -
          (reportGroupByLG.get(b.id)?.display_order ?? 0) ||
        a.sequence - b.sequence
    );
  unanchored.forEach((lg, i) => {
    items.push({
      kind: "letter_group",
      dragId: `lg:${lg.id}`,
      sortOrder: maxSort + 1 + i,
      anchorId: null,
      letterGroup: lg,
      storyline: storylinesById.get(lg.storyline_id),
      segments: segmentsByLG.get(lg.id) ?? [],
    });
  });
  items.sort((a, b) => a.sortOrder - b.sortOrder);
  return items;
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `pnpm test -- "src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.test.ts"`
Expected: PASS.

- [ ] **Step 5: Use it in the editor**

In `morning-report-editor.tsx`, replace the whole `middleItems` memo with:

```ts
  const middleItems = useMemo<MiddleItem[]>(
    () =>
      buildMiddleItems({
        dayId: day.id,
        blocks,
        segments,
        letterGroups,
        reportGroups,
        storylines,
      }),
    [day.id, blocks, segments, letterGroups, reportGroups, storylines]
  );
```

Add `import { buildMiddleItems } from "./_lib/build-middle-items";`. Then delete each of `landingSegments`, `segmentsByLG`, `lgById` and `reportGroupByLG` that no remaining code in the file reads (search the file for each name first; keep any that is still used, and keep `storylinesById`, which `triggersBySegment` uses).

Run: `pnpm typecheck && pnpm lint && pnpm test -- "src/app/(authed)/top-of-day"`
Expected: all pass, no unused-variable errors.

- [ ] **Step 6: Load the data in the play page**

In `src/app/(authed)/playthroughs/[id]/page.tsx`, add four entries to the end of the destructuring list and the `Promise.all` array:

```ts
    { data: dayBlocksData },
    { data: reportSegmentsData },
    { data: letterGroupsData },
    { data: reportGroupsData },
```

```ts
    playthrough.current_day_id
      ? supabase
          .from("day_report_blocks_view")
          .select("*")
          .eq("day_id", playthrough.current_day_id)
          .order("sort_order")
      : Promise.resolve({ data: [] }),
    playthrough.current_day_id
      ? supabase
          .from("report_segments_view")
          .select("*")
          .eq("effective_day_id", playthrough.current_day_id)
          .order("sort_order")
      : Promise.resolve({ data: [] }),
    supabase.from("letter_groups").select("*"),
    supabase.from("report_groups").select("*").order("display_order"),
```

After `storylines` is defined (about line 149), add:

```ts
  const topOfDayItems = playthrough.current_day_id
    ? buildMiddleItems({
        dayId: playthrough.current_day_id,
        blocks: (dayBlocksData ?? []) as DayReportBlockView[],
        segments: (reportSegmentsData ?? []) as ReportSegmentView[],
        letterGroups: (letterGroupsData ?? []) as LetterGroup[],
        reportGroups: (reportGroupsData ?? []) as ReportGroup[],
        storylines,
      })
    : [];
```

Add the imports: `buildMiddleItems` from `@/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items`, and the types `DayReportBlockView`, `LetterGroup`, `ReportGroup` from `@/lib/db/types` (`ReportSegmentView` is already imported).

Pass a new prop on `<PlayModeShell>`:

```tsx
      topOfDayData={{
        items: topOfDayItems,
        actions: allActions,
        templates,
        chosenActionByLetter,
      }}
```

- [ ] **Step 7: Pass it through the shell**

In `play-mode-shell.tsx`, next to the other data types near the top:

```ts
type TopOfDayData = {
  items: MiddleItem[];
  actions: ActionRow[];
  templates: ActionTemplate[];
  chosenActionByLetter: Record<string, string>;
};
```

Add `import type { MiddleItem } from "@/app/(authed)/top-of-day/morning-reports/_lib/middle-item";`. The `switch (playthrough.current_phase)` lives in `PhaseContent`, two components down: `PlayModeShell` renders `PlayModeBody` (about line 144), which renders `PhaseContent` (about line 315). Add `topOfDayData: TopOfDayData;` to the props and prop types of all three (`PlayModeShell`, `PlayModeBody` at about line 186, `PhaseContent` at about line 347) and pass `topOfDayData={topOfDayData}` at both render sites, next to `inspectionPhaseData` each time. Replace the four empty props in the `top_of_day` case:

```tsx
          <PhaseTopOfDay
            day={currentDay}
            items={topOfDayData.items}
            actions={topOfDayData.actions}
            templates={topOfDayData.templates}
            chosenActionByLetter={topOfDayData.chosenActionByLetter}
          />
```

- [ ] **Step 8: Checks and commit**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: all pass.

```bash
git add "src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.ts" \
        "src/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items.test.ts"
git commit --only -m "feat(playthrough): show the morning report at top of day" -- \
  "src/app/(authed)/top-of-day/morning-reports" \
  "src/app/(authed)/playthroughs/[id]/page.tsx" \
  "src/app/(authed)/playthroughs/[id]/_components/play-mode-shell.tsx"
```

---

### Task 5: Full verification on the local stack

**Goal:** Evidence that the merged branch builds, passes every suite on a freshly reset local database, and plays from start to ending.

**Files:**
- None changed, unless a failure is fixed. Any fix gets its own commit and a test.

**Acceptance Criteria:**
- [ ] `supabase db reset` applies every migration in order with no error.
- [ ] `pnpm test`, `pnpm test:int`, `pnpm test:e2e` and `pnpm build` all exit 0, with output captured.
- [ ] One run played against the local stack from Start through every phase of at least two days to the ending: top of day shows report cards on day 2, sorting grades at phase exit, inspection choices change the impact tally, the ending text and final log render. Screenshots of each phase kept.
- [ ] `pgrep -lf 'Chrome.*--headless'` shows nothing left running by this task.

**Verify:** `supabase db reset && pnpm test && pnpm test:int && pnpm test:e2e && pnpm build` → all pass.

**Steps:**

- [ ] **Step 1: Battery and stack check**

Run `pmset -g batt` (ask Corey if on battery), then `supabase status`. Tell Corey before `supabase db reset` if another worktree is mid-work on the shared stack.

- [ ] **Step 2: Run the suites**

```bash
supabase db reset
pnpm test
pnpm test:int
pnpm test:e2e
pnpm build
```

Expected: all pass. On a failure, follow the systematic-debugging skill; do not skip or delete a test.

- [ ] **Step 3: Play one run through**

Use the `qa-run` skill. Start the app against the local stack the same way `scripts/test-e2e.sh` does (read that script for the env file and port; do not use plain `pnpm dev`, which points at production). Sign in with the standard test login, seeding it if missing. Create a run at `/playthroughs`, press Start, and play to the ending. Day 1 inspection choices must include at least one action that has a report segment, so day 2 top of day has a card to show.

- [ ] **Step 4: Record the result**

File a QA card with the `qa-queue` skill listing each check and its result, with the screenshots.

---

### Task 6: Bring production's schema up to date

**Goal:** Production has every object the merged code reads, in the aligned access state, with a written record of what was there before and what was applied.

**Files:**
- Create: `docs/plans/active/playthrough-mode-production-apply.md` (the record; neutral wording, see Global Constraints)

**Acceptance Criteria:**
- [ ] A read-only inventory of production is saved in the record: for each of the six branch migrations, which of its objects exist.
- [ ] Corey has confirmed the exact list of files to apply before anything is written.
- [ ] A backup of the `playthroughs` and `playthrough_action_choices` rows is taken and its location recorded.
- [ ] The missing branch migrations are applied in timestamp order, then `*_playthrough_access_alignment.sql` last.
- [ ] Re-running the inventory shows every object present, and all six functions with the settings the alignment migration states.

**Verify:** the inventory query below, run after the apply, returns `true` in every `present` column and the same function settings as a freshly reset local database.

**Steps:**

- [ ] **Step 1: Read-only inventory**

Run as the database owner (the `DATABASE_URL` in `.env.local`, or the Supabase SQL editor). Use catalog queries only: do not switch roles or call application functions in the session.

```sql
select t.name, to_regclass('public.' || t.name) is not null as present
from unnest(array[
  'playthrough_phase_log',
  'playthrough_phase_timer_adjustments',
  'playthrough_action_choice_history',
  'playthrough_report_segments_fired',
  'playthrough_reference_settings',
  'playthrough_sorting_answers',
  'playthrough_prep_checks',
  'playthrough_delivered_letters_view'
]) as t(name);

select p.proname,
       p.oid::regprocedure as signature,
       p.prosecdef as security_definer,
       p.proconfig as settings,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'advance_phase', 'cascade_action_change', 'pause_playthrough',
    'resume_playthrough', 'get_server_epoch_seconds',
    'playthroughs_validate_ending_document'
  );

select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'playthroughs'
order by ordinal_position;

select count(*) as active_runs from public.playthroughs where is_active;

select version, name
from supabase_migrations.schema_migrations
order by version;
```

`active_runs` must be 0 or 1: migration `20260527121220` creates a unique index on the active run and fails otherwise. If it is more than 1, stop and ask Corey which run stays active.

- [ ] **Step 2: Decide the list with Corey**

Map the inventory to files. A migration counts as applied only if every object it creates is present (for `20260527121220`, also the new `playthroughs` columns). Write the proposed list, in order, into the record and get Corey's explicit yes. Do not continue without it.

All six branch migrations are written to be re-runnable (`if not exists`, `create or replace`, or a `drop ... if exists` before each `create`), but `create table if not exists` does not repair a table that was created by hand with different columns: if the inventory shows a table present, compare its columns with the migration before relying on it. Re-running `20260527121220` recreates the delivered-letters view and re-running `20260528014443` recreates three functions, both with their original settings. That is why the alignment migration always runs last, even if production already had every object.

- [ ] **Step 3: Back up**

```bash
pg_dump "$DATABASE_URL" --data-only \
  -t public.playthroughs -t public.playthrough_action_choices \
  > ~/mail-show-backups/playthroughs-$(date +%Y%m%d-%H%M%S).sql
```

Create the folder first if needed. Record the path. If `pg_dump` is not installed locally, run it inside the Supabase database container the way `docs/superpowers/handoffs/2026-12-23-production-followups.md` describes.

- [ ] **Step 4: Apply**

For each file on the confirmed list, in order, then the alignment migration:

```bash
pnpm tsx --env-file=.env.local scripts/apply-migration-file.ts <file.sql> --allow-remote
```

Stop at the first error and report it; do not improvise a fix on production.

- [ ] **Step 5: Verify and record**

Re-run the Step 1 queries. Check the live site still loads `/playthroughs` (the current production code only reads columns that existed before). Write the before and after inventory and the applied list into `docs/plans/active/playthrough-mode-production-apply.md` and commit it:

```bash
git add docs/plans/active/playthrough-mode-production-apply.md
git commit --only -m "docs: record playthrough schema applied to production" \
  -- docs/plans/active/playthrough-mode-production-apply.md
```

---

### Task 7: Pull request, review, merge, close out

**Goal:** The branch is on `main`, production is serving play mode, and the docs say so.

**Files:**
- Modify: `docs/plans/active/project-audit-roadmap.md` (lines 28 and 84: mark the merge and the `stamp_valid` fix done)
- Modify: `docs/plans/active/play-through-mode-plan.md` and `docs/plans/active/play-mode-polish-plan.md`. Neither exists on `main` today; both arrive with the merge in Task 1. They stay in `active/` (they have unfinished items: sorting accuracy in the final log, page-load scoping, the `?letter=` deep link); add a short status section at the top of each listing what shipped and what remains.
- Move: this plan to `docs/plans/archive/` once merged.

**Acceptance Criteria:**
- [ ] Pull request open from `merge/playthrough-mode` to `main`, body written per `~/.claude/guides/pr-body.md`, linked in the thread.
- [ ] CI green according to the check-runs API, not an agent's report.
- [ ] `codex:codex-rescue` review run with `--wait --model gpt-5.6-terra --effort medium`, read-only; each valid finding fixed or answered with evidence.
- [ ] All four comment locations checked (inline threads, issue comments, review summaries, checks); none open.
- [ ] Merged after Corey's go-ahead; production `/playthroughs/<id>` loads the play shell for a signed-in member.
- [ ] Roadmap and plan docs updated; `git worktree list | grep agent-` prints nothing.

**Verify:** `gh api repos/<owner>/<repo>/commits/<merge sha>/check-runs --jq '.check_runs[] | "\(.name) \(.conclusion)"'` → every line ends in `success`.

**Steps:**

- [ ] **Step 1: Update the docs and push**

Edit the roadmap lines and add the status sections, commit, then:

```bash
git push -u origin merge/playthrough-mode
```

- [ ] **Step 2: Open the pull request**

Read `~/.claude/guides/pr-body.md` first. This is a large pull request: include the file walkthrough table, the risk section (production schema already applied in Task 6; one known mismatch between top of day and the fired log for segments with delivery overrides) and the review focus (Task 2 migration, Task 4 loader). Keep access wording neutral. Read the owner and repository name from `git remote get-url origin` rather than assuming them.

- [ ] **Step 3: Review and CI**

Run the Codex review in the background and poll CI over REST (`gh api repos/<owner>/<repo>/commits/<sha>/check-runs`) at an interval matched to how long CI takes. Verify each finding against the code before acting on it.

- [ ] **Step 4: Merge with Corey's go-ahead**

Merging deploys to production. Ask Corey before merging. Use a merge commit, not a squash: `osc-mvp` will later be reworked on top of this history, and the 20 branch commits are worth keeping separately.

- [ ] **Step 5: After the deploy**

Load a run on production as a signed-in member and check the play shell renders and the clock starts. Then move this plan to `docs/plans/archive/`, tell Corey the old `playthrough-mode` worktree and its five modified files are now redundant (they are in `01ebb1d`, which is merged) and ask before removing anything there, and file the QA card for his own pass.
