import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addAction,
  addLetters,
  addPlaythrough,
  addPlaythroughChoice,
  addReportSegment,
  cleanupTestData,
  makeTestClient,
  seedStoryline,
} from "./_helpers";

// Pins the `cascade_action_change(p_id, changed_letter_id, old_action_id)`
// RPC from 20260529231932_action_cascade.sql. Called whenever the player
// edits a choice while viewing a past phase: it archives + deletes the
// downstream choices the old branch seeded, supersedes forward phase-log
// rows, drops fired report segments for later days, and rewinds
// furthest_* to the cursor so the run must be re-advanced.

const sb = makeTestClient();

type Phase = "top_of_day" | "sorting" | "inspection" | "end_of_day";

async function setCursor(
  client: SupabaseClient,
  playthroughId: string,
  dayId: string,
  phase: Phase,
  furthest: { dayId: string; phase: Phase }
): Promise<void> {
  const { error } = await client
    .from("playthroughs")
    .update({
      current_day_id: dayId,
      current_phase: phase,
      furthest_day_id: furthest.dayId,
      furthest_phase: furthest.phase,
    })
    .eq("id", playthroughId);
  if (error) throw new Error(`setCursor: ${error.message}`);
}

async function addPhaseLog(
  client: SupabaseClient,
  opts: { playthroughId: string; dayId: string; phase: Phase }
): Promise<string> {
  const { data, error } = await client
    .from("playthrough_phase_log")
    .insert({
      playthrough_id: opts.playthroughId,
      day_id: opts.dayId,
      phase: opts.phase,
      entered_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`addPhaseLog: ${error?.message}`);
  return data.id as string;
}

/**
 * Two days, three letters: `d1Letter` on day 1 carries the action under
 * test, whose `next_letter_id` points at `branchLetter` on day 2.
 * `offBranchLetter` also lives on day 2 but is not reachable from the
 * action, so its choice must survive the cascade.
 */
async function seedBranch(suffix: string) {
  const seed = await seedStoryline(sb, { suffix, days: 2 });
  const [d1Letter, branchLetter, offBranchLetter] = await addLetters(sb, {
    groupId: seed.groupId,
    count: 3,
  });
  const branchAction = await addAction(sb, { letterId: d1Letter });
  await sb
    .from("actions")
    .update({ next_letter_id: branchLetter })
    .eq("id", branchAction);
  const branchChoiceAction = await addAction(sb, { letterId: branchLetter });
  const offBranchAction = await addAction(sb, { letterId: offBranchLetter });

  const playthroughId = await addPlaythrough(sb, { suffix });
  return {
    playthroughId,
    dayIds: seed.dayIds,
    reportGroupId: seed.reportGroupId,
    d1Letter,
    branchLetter,
    offBranchLetter,
    branchAction,
    branchChoiceAction,
    offBranchAction,
  };
}

async function cascade(
  playthroughId: string,
  changedLetterId: string,
  oldActionId: string
): Promise<void> {
  const { error } = await sb.rpc("cascade_action_change", {
    p_id: playthroughId,
    changed_letter_id: changedLetterId,
    old_action_id: oldActionId,
  });
  if (error) throw new Error(`cascade_action_change: ${error.message}`);
}

describe("cascade_action_change RPC", () => {
  beforeAll(async () => {
    await cleanupTestData(sb);
  });

  afterEach(async () => {
    await cleanupTestData(sb);
  });

  it("should archive and delete choices on the letter the old action pointed at", async () => {
    const s = await seedBranch("cascade-downstream");
    await addPlaythroughChoice(sb, {
      playthroughId: s.playthroughId,
      letterId: s.branchLetter,
      actionId: s.branchChoiceAction,
    });
    await setCursor(sb, s.playthroughId, s.dayIds[0], "inspection", {
      dayId: s.dayIds[1],
      phase: "inspection",
    });

    await cascade(s.playthroughId, s.d1Letter, s.branchAction);

    const { data: live } = await sb
      .from("playthrough_action_choices")
      .select("inspection_letter_id")
      .eq("playthrough_id", s.playthroughId);
    expect(live).toEqual([]);

    const { data: archived } = await sb
      .from("playthrough_action_choice_history")
      .select("inspection_letter_id, chosen_action_id")
      .eq("playthrough_id", s.playthroughId);
    expect(archived).toEqual([
      {
        inspection_letter_id: s.branchLetter,
        chosen_action_id: s.branchChoiceAction,
      },
    ]);
  });

  it("should leave choices on letters the old action never led to", async () => {
    const s = await seedBranch("cascade-offbranch");
    await addPlaythroughChoice(sb, {
      playthroughId: s.playthroughId,
      letterId: s.offBranchLetter,
      actionId: s.offBranchAction,
    });
    await setCursor(sb, s.playthroughId, s.dayIds[0], "inspection", {
      dayId: s.dayIds[1],
      phase: "inspection",
    });

    await cascade(s.playthroughId, s.d1Letter, s.branchAction);

    const { data: live } = await sb
      .from("playthrough_action_choices")
      .select("inspection_letter_id")
      .eq("playthrough_id", s.playthroughId);
    expect(live?.map((r) => r.inspection_letter_id)).toEqual([
      s.offBranchLetter,
    ]);
  });

  it("should supersede only the phase-log rows after the cursor", async () => {
    const s = await seedBranch("cascade-logs");
    const behind = await addPhaseLog(sb, {
      playthroughId: s.playthroughId,
      dayId: s.dayIds[0],
      phase: "sorting",
    });
    const current = await addPhaseLog(sb, {
      playthroughId: s.playthroughId,
      dayId: s.dayIds[0],
      phase: "inspection",
    });
    const laterSameDay = await addPhaseLog(sb, {
      playthroughId: s.playthroughId,
      dayId: s.dayIds[0],
      phase: "end_of_day",
    });
    const laterDay = await addPhaseLog(sb, {
      playthroughId: s.playthroughId,
      dayId: s.dayIds[1],
      phase: "top_of_day",
    });
    await setCursor(sb, s.playthroughId, s.dayIds[0], "inspection", {
      dayId: s.dayIds[1],
      phase: "top_of_day",
    });

    await cascade(s.playthroughId, s.d1Letter, s.branchAction);

    const { data: logs } = await sb
      .from("playthrough_phase_log")
      .select("id, superseded_at")
      .eq("playthrough_id", s.playthroughId);
    const supersededById = new Map(
      (logs ?? []).map((l) => [l.id as string, l.superseded_at !== null])
    );
    expect(supersededById.get(behind)).toBe(false);
    expect(supersededById.get(current)).toBe(false);
    expect(supersededById.get(laterSameDay)).toBe(true);
    expect(supersededById.get(laterDay)).toBe(true);
  });

  it("should rewind furthest_day_id + furthest_phase to the cursor", async () => {
    const s = await seedBranch("cascade-furthest");
    await setCursor(sb, s.playthroughId, s.dayIds[0], "inspection", {
      dayId: s.dayIds[1],
      phase: "end_of_day",
    });

    await cascade(s.playthroughId, s.d1Letter, s.branchAction);

    const { data } = await sb
      .from("playthroughs")
      .select("furthest_day_id, furthest_phase")
      .eq("id", s.playthroughId)
      .single();
    expect(data?.furthest_day_id).toBe(s.dayIds[0]);
    expect(data?.furthest_phase).toBe("inspection");
  });

  it("should clear fired report segments for days after the cursor only", async () => {
    const s = await seedBranch("cascade-segments");
    const segmentId = await addReportSegment(sb, {
      reportGroupId: s.reportGroupId,
      variant: "i",
    });

    await sb.from("playthrough_report_segments_fired").insert([
      {
        playthrough_id: s.playthroughId,
        day_id: s.dayIds[0],
        report_segment_id: segmentId,
      },
      {
        playthrough_id: s.playthroughId,
        day_id: s.dayIds[1],
        report_segment_id: segmentId,
      },
    ]);
    await setCursor(sb, s.playthroughId, s.dayIds[0], "inspection", {
      dayId: s.dayIds[1],
      phase: "top_of_day",
    });

    await cascade(s.playthroughId, s.d1Letter, s.branchAction);

    const { data: fired } = await sb
      .from("playthrough_report_segments_fired")
      .select("day_id")
      .eq("playthrough_id", s.playthroughId);
    expect(fired?.map((f) => f.day_id)).toEqual([s.dayIds[0]]);
  });
});
