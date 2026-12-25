"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PHASES, type Phase } from "@/lib/db/enums";
import type {
  Day,
  PlaythroughSortingAnswer,
  PlaythroughVariables,
  SortingLetterView,
  SortingRule,
  SortingRuleCondition,
} from "@/lib/db/types";
import { evaluatePlaythroughEnding } from "@/lib/playthrough/ending-inputs";
import { canJumpToPhase } from "@/lib/playthrough/phase-jump";
import { activeRulesForDay } from "@/lib/playthrough/sorting-rules";
import { gradeSortingAnswers } from "@/lib/playthrough/sorting-grade";

/** Play-mode server actions. Hosts the per-letter action picker for now;
 *  Track A adds the timer ops (`startPlaythrough`, `pauseGame`, …) and
 *  Track C adds `advancePhase` / `goToPhase` / `endPlaythrough`. */

/** Revalidate every page that surfaces playthrough state. Called by any
 *  mutation that changes choices or (later) current_day/current_phase.
 *  Uses the bracketed pattern (`/playthroughs/[id]`, page-mode) so Next
 *  matches every dynamic instance — broader than the resolved-URL form. */
function revalidatePlayState() {
  revalidatePath("/");
  revalidatePath("/playthroughs");
  revalidatePath("/playthroughs/[id]", "page");
}

/**
 * Check if the playthrough cursor is strictly before its furthest point.
 * Returns the old chosen action ID for the given letter (if any) when at
 * a past phase, or null otherwise.
 */
async function loadPastPhaseContext(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  playthroughId: string,
  inspectionLetterId: string
): Promise<{ atPast: boolean; oldActionId: string | null }> {
  const { data: p } = await supabase
    .from("playthroughs")
    .select(
      "current_day_id, current_phase, furthest_day_id, furthest_phase"
    )
    .eq("id", playthroughId)
    .single();
  if (!p || !p.furthest_day_id || !p.furthest_phase) {
    return { atPast: false, oldActionId: null };
  }

  // Resolve day numbers for comparison.
  const dayIds = [p.current_day_id, p.furthest_day_id].filter(Boolean) as string[];
  const { data: dayRows } = await supabase
    .from("days")
    .select("id, number")
    .in("id", dayIds);
  const numById = new Map((dayRows ?? []).map((d) => [d.id as string, d.number as number]));
  const curNum = numById.get(p.current_day_id ?? "") ?? 0;
  const furNum = numById.get(p.furthest_day_id) ?? 0;

  const atPast =
    curNum < furNum ||
    (curNum === furNum &&
      PHASES.indexOf(p.current_phase) < PHASES.indexOf(p.furthest_phase));

  if (!atPast) return { atPast: false, oldActionId: null };

  const { data: oldChoice } = await supabase
    .from("playthrough_action_choices")
    .select("chosen_action_id")
    .eq("playthrough_id", playthroughId)
    .eq("inspection_letter_id", inspectionLetterId)
    .maybeSingle();

  return { atPast: true, oldActionId: oldChoice?.chosen_action_id ?? null };
}

export async function chooseAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const playthrough_id = String(formData.get("playthrough_id") ?? "");
  const inspection_letter_id = String(formData.get("inspection_letter_id") ?? "");
  const chosen_action_id = String(formData.get("chosen_action_id") ?? "");
  if (!playthrough_id || !inspection_letter_id || !chosen_action_id) return;

  // Check if we're at a past phase (back-nav) so we can cascade.
  const { atPast, oldActionId } = await loadPastPhaseContext(
    supabase,
    playthrough_id,
    inspection_letter_id
  );

  const { error } = await supabase.from("playthrough_action_choices").upsert(
    {
      playthrough_id,
      inspection_letter_id,
      chosen_action_id,
      applied_via_fallback: false,
    },
    { onConflict: "playthrough_id,inspection_letter_id" }
  );
  if (error) throw new Error(error.message);

  // Cascade: clear downstream choices + supersede forward logs. A letter that
  // had no choice still invalidates the progress; with a null old action the
  // function simply has no downstream letters to walk.
  if (atPast) {
    const { error: cascadeError } = await supabase.rpc(
      "cascade_action_change",
      {
        p_id: playthrough_id,
        changed_letter_id: inspection_letter_id,
        old_action_id: oldActionId,
      }
    );
    if (cascadeError) throw new Error(cascadeError.message);
  }

  revalidatePlayState();
}

export async function clearChoice(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const playthrough_id = String(formData.get("playthrough_id") ?? "");
  const inspection_letter_id = String(formData.get("inspection_letter_id") ?? "");
  if (!playthrough_id || !inspection_letter_id) return;

  // Check if we're at a past phase so we can cascade from the action
  // being removed.
  const { atPast, oldActionId } = await loadPastPhaseContext(
    supabase,
    playthrough_id,
    inspection_letter_id
  );

  const { error } = await supabase
    .from("playthrough_action_choices")
    .delete()
    .eq("playthrough_id", playthrough_id)
    .eq("inspection_letter_id", inspection_letter_id);
  if (error) throw new Error(error.message);

  // Cascade: clear downstream choices + supersede forward logs.
  if (atPast && oldActionId) {
    const { error: cascadeError } = await supabase.rpc(
      "cascade_action_change",
      {
        p_id: playthrough_id,
        changed_letter_id: inspection_letter_id,
        old_action_id: oldActionId,
      }
    );
    if (cascadeError) throw new Error(cascadeError.message);
  }

  revalidatePlayState();
}

// ---------------------------------------------------------------------------
// Track A — Timer actions
// ---------------------------------------------------------------------------

/**
 * Start a playthrough for the first time. Sets `started=true`,
 * `started_at=now()`, `phase_started_at=now()`, advances to the first day
 * (lowest `number`), and sets `current_phase='top_of_day'`.
 *
 * Idempotent: if `started` is already true the row is left untouched and
 * no error is thrown.
 */
export async function startPlaythrough(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();

  // Fetch the first day by number.
  const { data: firstDay, error: dayError } = await supabase
    .from("days")
    .select("id")
    .order("number", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (dayError) throw new Error(dayError.message);

  const startedAt = new Date().toISOString();
  const { data: startedRows, error } = await supabase
    .from("playthroughs")
    .update({
      started: true,
      started_at: startedAt,
      phase_started_at: startedAt,
      current_day_id: firstDay?.id ?? null,
      current_phase: "top_of_day",
      paused_at: null,
      total_paused_ms: 0,
      phase_paused_at: null,
      phase_total_paused_ms: 0,
    })
    .eq("id", id)
    .eq("started", false) // guard: no-op if already started
    .select("id");

  if (error) throw new Error(error.message);

  // `advance_phase` only logs the phase it moves into, so the first one is
  // opened here. Only the call that actually started the run inserts it.
  if (firstDay && startedRows.length > 0) {
    const { error: logError } = await supabase
      .from("playthrough_phase_log")
      .insert({
        playthrough_id: id,
        day_id: firstDay.id,
        phase: "top_of_day",
        entered_at: startedAt,
        allotted_ms: null,
      });
    if (logError) throw new Error(logError.message);
  }
  revalidatePlayState();
}

/**
 * Pause both the game clock and the phase clock atomically.
 * Delegates to the `pause_playthrough(p_id)` Postgres function which
 * handles the idempotency guard (no-op if already paused).
 */
export async function pauseGame(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("pause_playthrough", { p_id: id });
  if (error) throw new Error(error.message);
  revalidatePlayState();
}

/**
 * Resume both the game clock and the phase clock atomically.
 * Delegates to the `resume_playthrough(p_id)` Postgres function which
 * handles the idempotency guard (no-op if not currently paused).
 */
export async function resumeGame(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("resume_playthrough", { p_id: id });
  if (error) throw new Error(error.message);
  revalidatePlayState();
}

/**
 * Adjust the current phase's allotted time by `deltaMs` milliseconds.
 * Positive = more time; negative = less time (clamped to ≥ 0).
 *
 * Inserts an audit row into `playthrough_phase_timer_adjustments` and
 * updates `phase_allotted_override_ms` on the playthrough row. If no
 * override exists yet, the baseline is the day's default for the current
 * phase (resolved client-side and passed in as `currentAllottedMs`).
 */
export async function adjustPhaseAllotment(
  id: string,
  deltaMs: number,
  currentAllottedMs: number
): Promise<void> {
  const supabase = await createSupabaseServerClient();

  // Read the current playthrough to get current_day_id and current_phase
  // for the audit row, and phase_allotted_override_ms for the new value.
  const { data: playthrough, error: fetchError } = await supabase
    .from("playthroughs")
    .select("current_day_id, current_phase, phase_allotted_override_ms")
    .eq("id", id)
    .single();

  if (fetchError) throw new Error(fetchError.message);

  // Compute the new override: start from the current override if set,
  // otherwise from the caller-supplied baseline (day default in ms).
  const baseMs =
    playthrough.phase_allotted_override_ms !== null
      ? playthrough.phase_allotted_override_ms
      : currentAllottedMs;
  const newAllottedMs = Math.max(0, baseMs + deltaMs);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Insert the audit row.
  const { error: insertError } = await supabase
    .from("playthrough_phase_timer_adjustments")
    .insert({
      playthrough_id: id,
      day_id: playthrough.current_day_id,
      phase: playthrough.current_phase,
      delta_ms: deltaMs,
      applied_by: user?.id ?? null,
    });

  if (insertError) throw new Error(insertError.message);

  // Apply the new override.
  const { error: updateError } = await supabase
    .from("playthroughs")
    .update({ phase_allotted_override_ms: newAllottedMs })
    .eq("id", id);

  if (updateError) throw new Error(updateError.message);
  revalidatePlayState();
}

/**
 * Restart the phase timer: resets `phase_started_at` to now and zeroes
 * `phase_total_paused_ms`. Simultaneously rewinds the game clock by the
 * elapsed phase time (so the time "given back" for the redo is not
 * double-counted on the game total). This is achieved by incrementing
 * `total_paused_ms` by the elapsed phase amount — semantically a
 * retroactive pause credit.
 *
 * The `elapsedPhaseMs` argument should be the current `phaseElapsedMs`
 * reading at the moment the user pressed restart (supplied from the
 * client-side timer display).
 */
export async function restartPhaseTimer(
  id: string,
  elapsedPhaseMs: number
): Promise<void> {
  const supabase = await createSupabaseServerClient();

  // Read current total_paused_ms to compute the new value.
  const { data: playthrough, error: fetchError } = await supabase
    .from("playthroughs")
    .select("total_paused_ms, paused_at")
    .eq("id", id)
    .single();

  if (fetchError) throw new Error(fetchError.message);

  // Rewind the game clock: credit the elapsed phase slice back as paused time.
  // Rounded — `total_paused_ms` is bigint and the caller's reading comes from
  // a sub-millisecond `performance.now()` clock.
  const newTotalPausedMs =
    playthrough.total_paused_ms + Math.round(Math.max(0, elapsedPhaseMs));

  const restartedAt = new Date().toISOString();
  const { error } = await supabase
    .from("playthroughs")
    .update({
      phase_started_at: restartedAt,
      phase_total_paused_ms: 0,
      // A paused run stays paused, and resume needs a phase pause start.
      phase_paused_at: playthrough.paused_at === null ? null : restartedAt,
      total_paused_ms: newTotalPausedMs,
    })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePlayState();
}

// ---------------------------------------------------------------------------
// Track D — Navigation back/forward
// ---------------------------------------------------------------------------

/**
 * Jump the playthrough cursor to a previously visited (day, phase).
 * Pauses the game first (idempotent). Does NOT touch `furthest_*` —
 * that's only advanced by `advancePhase`.
 *
 * The cursor is shared by everyone in the run and the target can come from a
 * stale URL, so this does nothing unless `canJumpToPhase` allows it. Timer
 * controls are only disabled at the component layer when current != furthest.
 */
export async function goToPhase(
  id: string,
  dayId: string,
  phase: Phase
): Promise<void> {
  const supabase = await createSupabaseServerClient();

  const { data: run, error: runError } = await supabase
    .from("playthroughs")
    .select(
      "started, ended, current_day_id, current_phase, furthest_day_id, furthest_phase"
    )
    .eq("id", id)
    .maybeSingle();
  if (runError) throw new Error(runError.message);
  if (!run) return;

  const { data: dayRows, error: dayError } = await supabase
    .from("days")
    .select("id, number")
    .in(
      "id",
      [dayId, run.current_day_id, run.furthest_day_id].filter(Boolean)
    );
  if (dayError) throw new Error(dayError.message);

  const pointAt = (atDayId: string | null, atPhase: Phase | null) => {
    const day = dayRows?.find((d) => d.id === atDayId);
    return day && atPhase
      ? { dayNumber: day.number as number, phase: atPhase }
      : null;
  };
  const target = pointAt(dayId, phase);
  const allowed =
    target !== null &&
    canJumpToPhase({
      started: run.started,
      ended: run.ended,
      target,
      current: pointAt(run.current_day_id, run.current_phase),
      furthest: pointAt(run.furthest_day_id, run.furthest_phase),
    });
  if (!allowed) return;

  // Pause first (idempotent — no-ops if already paused or not started).
  await supabase.rpc("pause_playthrough", { p_id: id });

  const { error } = await supabase
    .from("playthroughs")
    .update({
      current_day_id: dayId,
      current_phase: phase,
    })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePlayState();
}

// ---------------------------------------------------------------------------
// Track C5 — Phase advancement
// ---------------------------------------------------------------------------

/**
 * Advance the playthrough to the next phase. `expectedPhase` is an
 * idempotency token: if another tab already advanced past this phase the
 * RPC no-ops and this action returns without revalidating.
 *
 * The atomic SQL function (`advance_phase`) handles the phase-log
 * close/open, fallback auto-apply when exiting inspection, and
 * report-segments recording when entering top-of-day. See
 * `supabase/migrations/20260527185748_advance_phase_rpc.sql`.
 */
export async function advancePhase(
  id: string,
  expectedPhase: Phase
): Promise<void> {
  const supabase = await createSupabaseServerClient();

  // The day being left, captured before the cursor moves — freezing the
  // sorting grade needs to know which day's letters to score.
  const { data: before } = await supabase
    .from("playthroughs")
    .select("current_day_id, current_phase, paused_at")
    .eq("id", id)
    .maybeSingle();

  // `advance_phase` clears only the phase pause, which would leave a paused
  // run unable to resume, so resume first. A stale tab leaves the pause alone.
  if (before?.paused_at && before.current_phase === expectedPhase) {
    const { error: resumeError } = await supabase.rpc("resume_playthrough", {
      p_id: id,
    });
    if (resumeError) throw new Error(resumeError.message);
  }

  const { data, error } = await supabase.rpc("advance_phase", {
    p_id: id,
    expected_phase: expectedPhase,
  });
  if (error) throw new Error(error.message);
  // RPC returns false on idempotency mismatch (stale tab) — skip the
  // revalidate so we don't bust caches for a no-op.
  if (data === false) return;

  // Leaving a day's sorting phase freezes that day's grade. Deriving it live
  // forever would mean a rule edited months later silently rewrites an old
  // run's score.
  if (expectedPhase === "sorting" && before?.current_day_id) {
    await freezeSortingGrades(id, before.current_day_id);
  }

  revalidatePlayState();
  // Phase transitions across TOD cross the days/[identifier]/top-of-day
  // route boundary; bust that too so the editor reflects the new state.
  revalidatePath("/days/[identifier]/top-of-day", "page");
}

// ---------------------------------------------------------------------------
// Track E — End playthrough + ending evaluation
// ---------------------------------------------------------------------------

/**
 * End the playthrough: freezes the game timer, evaluates the ending
 * framework selection against the current variable tally, and stores the
 * resolved `ending_document_id`. Closes the final open phase-log row.
 *
 * Idempotent — no-ops if already ended.
 */
export async function endPlaythrough(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();

  // Load playthrough + variables.
  const [{ data: pData }, { data: varsData }] = await Promise.all([
    supabase.from("playthroughs").select("*").eq("id", id).single(),
    supabase
      .from("playthrough_variables")
      .select("*")
      .eq("playthrough_id", id)
      .maybeSingle(),
  ]);

  if (!pData || pData.ended) return;

  // Pause the game clock if not already paused.
  await supabase.rpc("pause_playthrough", { p_id: id });

  // Close the final open phase-log row.
  const phaseElapsed =
    pData.phase_started_at != null
      ? Math.max(
          0,
          Date.now() - new Date(pData.phase_started_at).getTime() - pData.phase_total_paused_ms
        )
      : 0;

  await supabase
    .from("playthrough_phase_log")
    .update({
      exited_at: new Date().toISOString(),
      elapsed_ms: phaseElapsed,
    })
    .eq("playthrough_id", id)
    .is("superseded_at", null)
    .is("exited_at", null);

  // Evaluate the ending.
  const vars = varsData as PlaythroughVariables | null;
  let endingDocId: string | null = null;

  if (vars) {
    const result = await evaluatePlaythroughEnding(supabase, vars);
    endingDocId = result.frameworkDocId;
  }

  // Mark ended.
  const { error } = await supabase
    .from("playthroughs")
    .update({
      ended: true,
      ending_document_id: endingDocId,
    })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePlayState();
}

// ---------------------------------------------------------------------------
// Sorting mini-game
// ---------------------------------------------------------------------------

/**
 * File a sorting letter into a mail slot (1–8) or into Reporting.
 *
 * Last-write-wins on (playthrough, letter): play mode is a shared board, so a
 * second person filing the same letter is a correction rather than a conflict.
 * `answered_by` records who filed it last.
 */
export async function fileSortingLetter(
  playthroughId: string,
  sortingLetterId: string,
  slot: number | null,
  reporting: boolean
): Promise<void> {
  if (slot !== null && reporting) {
    throw new Error("A letter goes to a slot or to Reporting, not both.");
  }
  if (slot !== null && (slot < 1 || slot > 8)) {
    throw new Error(`Mail slot out of range: ${slot}`);
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.from("playthrough_sorting_answers").upsert(
    {
      playthrough_id: playthroughId,
      sorting_letter_id: sortingLetterId,
      chosen_slot: slot,
      chose_reporting: reporting,
      answered_at: new Date().toISOString(),
      answered_by: user?.id ?? null,
      // A re-file invalidates any frozen verdict; End of Day re-freezes it.
      graded_correct: null,
      graded_at: null,
    },
    { onConflict: "playthrough_id,sorting_letter_id" }
  );
  if (error) throw new Error(error.message);
  revalidatePlayState();
}

/** Take a letter back out of its slot, returning it to the unsorted stack. */
export async function clearSortingAnswer(
  playthroughId: string,
  sortingLetterId: string
): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("playthrough_sorting_answers")
    .delete()
    .eq("playthrough_id", playthroughId)
    .eq("sorting_letter_id", sortingLetterId);
  if (error) throw new Error(error.message);
  revalidatePlayState();
}

// ---------------------------------------------------------------------------
// Prep window
// ---------------------------------------------------------------------------

/**
 * Tick or untick a prep-window item. Presence of the row means checked, so
 * unchecking is a delete. Inserts ignore conflicts — two facilitators ticking
 * the same item at once is not an error.
 */
export async function setPrepCheck(
  playthroughId: string,
  itemType: "sorting_letter" | "inspection_letter",
  itemId: string,
  checked: boolean
): Promise<void> {
  const supabase = await createSupabaseServerClient();

  if (!checked) {
    const { error } = await supabase
      .from("playthrough_prep_checks")
      .delete()
      .eq("playthrough_id", playthroughId)
      .eq("item_type", itemType)
      .eq("item_id", itemId);
    if (error) throw new Error(error.message);
    revalidatePlayState();
    return;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.from("playthrough_prep_checks").upsert(
    {
      playthrough_id: playthroughId,
      item_type: itemType,
      item_id: itemId,
      checked_by: user?.id ?? null,
    },
    { onConflict: "playthrough_id,item_type,item_id", ignoreDuplicates: true }
  );
  if (error) throw new Error(error.message);
  revalidatePlayState();
}

/**
 * Freeze the grade for one day's sorting answers.
 *
 * Called when the run leaves that day's sorting phase. Re-filing a letter
 * clears the frozen verdict (see `fileSortingLetter`), so stepping back and
 * re-sorting a day re-freezes it on the way out again.
 */
async function freezeSortingGrades(
  playthroughId: string,
  dayId: string
): Promise<void> {
  const supabase = await createSupabaseServerClient();

  const [
    { data: dayRow },
    { data: allDaysData },
    { data: lettersData },
    { data: answersData },
    { data: rulesData },
    { data: conditionsData },
    { data: nationsData },
  ] = await Promise.all([
    supabase.from("days").select("*").eq("id", dayId).maybeSingle(),
    supabase.from("days").select("*").order("number"),
    supabase.from("sorting_letters_view").select("*").eq("day_id", dayId),
    supabase
      .from("playthrough_sorting_answers")
      .select("*")
      .eq("playthrough_id", playthroughId),
    supabase.from("sorting_rules").select("*").order("sort_order"),
    supabase.from("sorting_rule_conditions").select("*").order("position"),
    supabase.from("nations").select("id, name"),
  ]);

  const letters = (lettersData ?? []) as SortingLetterView[];
  if (!dayRow || letters.length === 0) return;

  const allDays = (allDaysData ?? []) as Day[];
  const activeRules = activeRulesForDay(
    (rulesData ?? []) as SortingRule[],
    dayRow as Day,
    allDays
  );
  const conditionsByRule: Record<string, SortingRuleCondition[]> = {};
  for (const c of (conditionsData ?? []) as SortingRuleCondition[]) {
    (conditionsByRule[c.rule_id] ??= []).push(c);
  }

  const letterIds = new Set(letters.map((l) => l.id));
  const answers = ((answersData ?? []) as PlaythroughSortingAnswer[]).filter(
    (a) => letterIds.has(a.sorting_letter_id)
  );

  const { grades } = gradeSortingAnswers(
    letters,
    answers.map((a) => ({
      sortingLetterId: a.sorting_letter_id,
      chosenSlot: a.chosen_slot,
      choseReporting: a.chose_reporting,
    })),
    activeRules,
    conditionsByRule,
    new Map(allDays.map((d) => [d.id, d.number])),
    new Map(
      ((nationsData ?? []) as { id: string; name: string }[]).map((n) => [
        n.id,
        n.name,
      ])
    )
  );

  const gradedAt = new Date().toISOString();
  const answerByLetter = new Map(answers.map((a) => [a.sorting_letter_id, a]));
  await Promise.all(
    grades
      // Only letters the player actually filed carry a verdict; an unfiled or
      // unmatched letter has nothing to freeze.
      .filter((g) => g.outcome === "correct" || g.outcome === "wrong_slot")
      .map((g) => {
        const answer = answerByLetter.get(g.sortingLetterId);
        if (!answer) return Promise.resolve();
        return supabase
          .from("playthrough_sorting_answers")
          .update({
            graded_correct: g.outcome === "correct",
            graded_at: gradedAt,
          })
          .eq("id", answer.id);
      })
  );
}
