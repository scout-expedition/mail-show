import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  addAction,
  addLetters,
  addPlaythrough,
  addPlaythroughChoice,
  addReportSegment,
  cleanupTestData,
  makeTestClient,
  seedStoryline,
} from "../../../../tests/integration/_helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

vi.mock("@/lib/supabase/server", async () => {
  const { makeTestClient } = await import(
    "../../../../tests/integration/_helpers"
  );
  const client = makeTestClient();
  return {
    createSupabaseServerClient: async () => client,
    createSupabaseServiceClient: () => client,
  };
});

// Imports of the action MUST come after the mocks above.
import {
  clearActivePlaythrough,
  createPlaythrough,
  deletePlaythrough,
  setActivePlaythrough,
  updatePlaythrough,
} from "./actions";
import {
  advancePhase,
  chooseAction,
  clearChoice,
  goToPhase,
  pauseGame,
  restartPhaseTimer,
  resumeGame,
  startPlaythrough,
} from "./[id]/_actions/play-actions";

const sb = makeTestClient();

/**
 * `createPlaythrough` inserts a row named "New playthrough" (no test prefix),
 * so `cleanupTestData` won't catch it. Wipe those by exact name match.
 * Similarly, `setActivePlaythrough`/`clearActivePlaythrough` may flip
 * `is_active` on any leftover row — but since we delete all playthroughs we
 * own at the end of each test, no cross-test contamination is possible.
 */
async function cleanupAllTestPlaythroughs(): Promise<void> {
  await sb.from("playthroughs").delete().eq("name", "New playthrough");
  await cleanupTestData(sb);
}

beforeAll(async () => {
  await cleanupAllTestPlaythroughs();
});

beforeEach(() => {
  vi.mocked(revalidatePath).mockClear();
  vi.mocked(redirect).mockClear();
});

afterEach(async () => {
  await cleanupAllTestPlaythroughs();
});

describe("createPlaythrough", () => {
  it("should insert a default-named playthrough and redirect to its edit page", async () => {
    await createPlaythrough();

    const { data } = await sb
      .from("playthroughs")
      .select("id, name, current_phase, is_active")
      .eq("name", "New playthrough")
      .single();
    expect(data?.name).toBe("New playthrough");
    expect(data?.current_phase).toBe("top_of_day");
    expect(data?.is_active).toBe(false);

    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs");
    expect(redirect).toHaveBeenCalledWith(`/playthroughs/${data?.id}`);
  });
});

describe("updatePlaythrough", () => {
  it("should apply form fields and revalidate the playthrough's page", async () => {
    const id = await addPlaythrough(sb, { suffix: "update" });

    const fd = new FormData();
    fd.set("id", id);
    fd.set("name", "__INT_TEST__renamed");
    fd.set("notes", "  these are notes  ");
    fd.set("current_phase", "inspection");

    await updatePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("name, notes, current_day_id, current_phase")
      .eq("id", id)
      .single();
    expect(data).toEqual({
      name: "__INT_TEST__renamed",
      notes: "these are notes",
      current_day_id: null,
      current_phase: "inspection",
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/playthroughs/${id}`);
  });

  it("should coerce blank string fields to null", async () => {
    const id = await addPlaythrough(sb, { suffix: "blanks" });

    const fd = new FormData();
    fd.set("id", id);
    fd.set("name", "__INT_TEST__keep");
    fd.set("notes", "   ");
    fd.set("current_day_id", "");
    fd.set("current_phase", "top_of_day");

    await updatePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("notes, current_day_id")
      .eq("id", id)
      .single();
    expect(data).toEqual({ notes: null, current_day_id: null });
  });

  it("should no-op when no id is provided", async () => {
    const id = await addPlaythrough(sb, { suffix: "noop-update" });

    const fd = new FormData();
    fd.set("name", "__INT_TEST__should-not-apply");

    await updatePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("name")
      .eq("id", id)
      .single();
    expect(data?.name).toBe("__INT_TEST__noop-update");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("setActivePlaythrough", () => {
  it("should activate the target and deactivate every other playthrough", async () => {
    const idA = await addPlaythrough(sb, { suffix: "active-a" });
    const idB = await addPlaythrough(sb, { suffix: "active-b" });
    // Mark A active first so the test verifies B's update flips A off.
    await sb.from("playthroughs").update({ is_active: true }).eq("id", idA);

    const fd = new FormData();
    fd.set("id", idB);
    await setActivePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("id, is_active")
      .in("id", [idA, idB])
      .order("id");
    const byId = Object.fromEntries(
      (data ?? []).map((r) => [r.id, r.is_active])
    );
    expect(byId[idA]).toBe(false);
    expect(byId[idB]).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs");
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("should no-op when no id is provided", async () => {
    const id = await addPlaythrough(sb, { suffix: "noop-active" });

    const fd = new FormData();
    await setActivePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("is_active")
      .eq("id", id)
      .single();
    expect(data?.is_active).toBe(false);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("clearActivePlaythrough", () => {
  it("should deactivate the active playthrough and revalidate", async () => {
    const id = await addPlaythrough(sb, { suffix: "clear-active" });
    await sb.from("playthroughs").update({ is_active: true }).eq("id", id);

    await clearActivePlaythrough();

    const { data } = await sb
      .from("playthroughs")
      .select("is_active")
      .eq("id", id)
      .single();
    expect(data?.is_active).toBe(false);
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs");
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("should be a no-op when nothing is active", async () => {
    const id = await addPlaythrough(sb, { suffix: "clear-none" });

    await clearActivePlaythrough();

    const { data } = await sb
      .from("playthroughs")
      .select("is_active")
      .eq("id", id)
      .single();
    expect(data?.is_active).toBe(false);
  });
});

describe("deletePlaythrough", () => {
  it("should delete the row and redirect to the list", async () => {
    const id = await addPlaythrough(sb, { suffix: "delete" });

    const fd = new FormData();
    fd.set("id", id);
    await deletePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    expect(data).toBeNull();
    expect(redirect).toHaveBeenCalledWith("/playthroughs");
  });

  it("should no-op when no id is provided", async () => {
    const id = await addPlaythrough(sb, { suffix: "noop-delete" });

    const fd = new FormData();
    await deletePlaythrough(fd);

    const { data } = await sb
      .from("playthroughs")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    expect(data?.id).toBe(id);
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("chooseAction", () => {
  it("should insert a choice and revalidate the playthrough + home", async () => {
    const seed = await seedStoryline(sb, { suffix: "choose", days: 1 });
    const [letterId] = await addLetters(sb, { groupId: seed.groupId, count: 1 });
    const actionId = await addAction(sb, { letterId });
    const playthroughId = await addPlaythrough(sb, { suffix: "choose" });

    const fd = new FormData();
    fd.set("playthrough_id", playthroughId);
    fd.set("inspection_letter_id", letterId);
    fd.set("chosen_action_id", actionId);
    await chooseAction(fd);

    const { data } = await sb
      .from("playthrough_action_choices")
      .select("playthrough_id, inspection_letter_id, chosen_action_id")
      .eq("playthrough_id", playthroughId)
      .single();
    expect(data).toEqual({
      playthrough_id: playthroughId,
      inspection_letter_id: letterId,
      chosen_action_id: actionId,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs");
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs/[id]", "page");
  });

  it("should upsert on (playthrough_id, inspection_letter_id) — switching the chosen action in place", async () => {
    const seed = await seedStoryline(sb, { suffix: "upsert", days: 1 });
    const [letterId] = await addLetters(sb, { groupId: seed.groupId, count: 1 });
    const actionA = await addAction(sb, { letterId });
    const actionB = await addAction(sb, { letterId });
    const playthroughId = await addPlaythrough(sb, { suffix: "upsert" });
    await addPlaythroughChoice(sb, {
      playthroughId,
      letterId,
      actionId: actionA,
    });

    const fd = new FormData();
    fd.set("playthrough_id", playthroughId);
    fd.set("inspection_letter_id", letterId);
    fd.set("chosen_action_id", actionB);
    await chooseAction(fd);

    const { data } = await sb
      .from("playthrough_action_choices")
      .select("chosen_action_id")
      .eq("playthrough_id", playthroughId)
      .eq("inspection_letter_id", letterId);
    expect(data).toHaveLength(1);
    expect(data?.[0].chosen_action_id).toBe(actionB);
  });

  it("should no-op when any of the three id fields is missing", async () => {
    const seed = await seedStoryline(sb, { suffix: "missing", days: 1 });
    const [letterId] = await addLetters(sb, { groupId: seed.groupId, count: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "missing" });

    const fd = new FormData();
    fd.set("playthrough_id", playthroughId);
    fd.set("inspection_letter_id", letterId);
    // chosen_action_id intentionally omitted.
    await chooseAction(fd);

    const { count } = await sb
      .from("playthrough_action_choices")
      .select("id", { count: "exact", head: true })
      .eq("playthrough_id", playthroughId);
    expect(count).toBe(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("clearChoice", () => {
  it("should delete the (playthrough, letter) pair and revalidate the playthrough page", async () => {
    const seed = await seedStoryline(sb, { suffix: "clear", days: 1 });
    const [letterId] = await addLetters(sb, { groupId: seed.groupId, count: 1 });
    const actionId = await addAction(sb, { letterId });
    const playthroughId = await addPlaythrough(sb, { suffix: "clear" });
    await addPlaythroughChoice(sb, {
      playthroughId,
      letterId,
      actionId,
    });

    const fd = new FormData();
    fd.set("playthrough_id", playthroughId);
    fd.set("inspection_letter_id", letterId);
    await clearChoice(fd);

    const { data } = await sb
      .from("playthrough_action_choices")
      .select("id")
      .eq("playthrough_id", playthroughId)
      .eq("inspection_letter_id", letterId)
      .maybeSingle();
    expect(data).toBeNull();
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs");
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs/[id]", "page");
  });

  it("should leave unrelated choices for the same playthrough intact", async () => {
    const seed = await seedStoryline(sb, { suffix: "scoped", days: 1 });
    const [letterA, letterB] = await addLetters(sb, {
      groupId: seed.groupId,
      count: 2,
    });
    const actionA = await addAction(sb, { letterId: letterA });
    const actionB = await addAction(sb, { letterId: letterB });
    const playthroughId = await addPlaythrough(sb, { suffix: "scoped" });
    await addPlaythroughChoice(sb, {
      playthroughId,
      letterId: letterA,
      actionId: actionA,
    });
    await addPlaythroughChoice(sb, {
      playthroughId,
      letterId: letterB,
      actionId: actionB,
    });

    const fd = new FormData();
    fd.set("playthrough_id", playthroughId);
    fd.set("inspection_letter_id", letterA);
    await clearChoice(fd);

    const { data } = await sb
      .from("playthrough_action_choices")
      .select("inspection_letter_id")
      .eq("playthrough_id", playthroughId);
    expect(data?.map((r) => r.inspection_letter_id)).toEqual([letterB]);
  });
});

describe("restartPhaseTimer", () => {
  it("should round a fractional elapsed reading before writing total_paused_ms", async () => {
    const playthroughId = await addPlaythrough(sb, { suffix: "restart" });

    // The client clock is `performance.now()`-based, so the elapsed reading
    // arrives fractional. `total_paused_ms` is bigint and rejects a float.
    await restartPhaseTimer(playthroughId, 188750.80004882812);

    const { data } = await sb
      .from("playthroughs")
      .select("total_paused_ms, phase_total_paused_ms, phase_paused_at")
      .eq("id", playthroughId)
      .single();
    expect(data?.total_paused_ms).toBe(188751);
    expect(data?.phase_total_paused_ms).toBe(0);
    expect(data?.phase_paused_at).toBeNull();
  });
});

const PAUSE_MS = 300;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function seedRunningPlaythrough(suffix: string): Promise<{
  playthroughId: string;
  dayIds: string[];
}> {
  const { dayIds } = await seedStoryline(sb, {
    suffix,
    days: 2,
    abbreviation: "Z",
  });
  const playthroughId = await addPlaythrough(sb, { suffix });
  const startedAt = new Date(Date.now() - 60_000).toISOString();
  const { error } = await sb
    .from("playthroughs")
    .update({
      started: true,
      started_at: startedAt,
      phase_started_at: startedAt,
      current_day_id: dayIds[0],
      current_phase: "sorting",
      furthest_day_id: dayIds[0],
      furthest_phase: "sorting",
    })
    .eq("id", playthroughId);
  if (error) throw new Error(`seed running playthrough: ${error.message}`);
  return { playthroughId, dayIds };
}

async function readRun(id: string) {
  const { data, error } = await sb
    .from("playthroughs")
    .select(
      "current_day_id, current_phase, paused_at, phase_paused_at, total_paused_ms, phase_total_paused_ms"
    )
    .eq("id", id)
    .single();
  if (error) throw new Error(`readRun: ${error.message}`);
  return data;
}

function expectResumed(
  run: Awaited<ReturnType<typeof readRun>>,
  minGamePauseMs: number
) {
  expect(run.paused_at).toBeNull();
  expect(run.phase_paused_at).toBeNull();
  expect(run.total_paused_ms).toBeGreaterThanOrEqual(minGamePauseMs);
  expect(run.total_paused_ms).toBeLessThan(30_000);
  // App and database clocks can differ by a little.
  expect(Math.abs(run.phase_total_paused_ms)).toBeLessThan(30_000);
}

describe("goToPhase", () => {
  it("should move back to an earlier phase and pause", async () => {
    const { playthroughId, dayIds } = await seedRunningPlaythrough("jump-back");

    await goToPhase(playthroughId, dayIds[0], "top_of_day");

    const run = await readRun(playthroughId);
    expect(run.current_phase).toBe("top_of_day");
    expect(run.paused_at).not.toBeNull();
  });

  it.each([
    ["a target beyond the furthest point", {}, 1, "top_of_day"],
    [
      "a future day before the first advance",
      { furthest_day_id: null, furthest_phase: null },
      1,
      "sorting",
    ],
    ["an ended run", { ended: true }, 0, "top_of_day"],
    ["a run that is not started", { started: false }, 0, "top_of_day"],
  ] as const)("should refuse %s", async (_, patch, dayIndex, phase) => {
    const { playthroughId, dayIds } = await seedRunningPlaythrough("jump-refuse");
    const { error } = await sb
      .from("playthroughs")
      .update(patch)
      .eq("id", playthroughId);
    expect(error).toBeNull();

    await goToPhase(playthroughId, dayIds[dayIndex], phase);

    const run = await readRun(playthroughId);
    expect(run.current_day_id).toBe(dayIds[0]);
    expect(run.current_phase).toBe("sorting");
    expect(run.paused_at).toBeNull();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("resuming after the phase timer changed while paused", () => {
  it("should resume after advancing the phase while paused", async () => {
    const { playthroughId } = await seedRunningPlaythrough("paused-advance");

    await pauseGame(playthroughId);
    await sleep(PAUSE_MS);
    await advancePhase(playthroughId, "sorting");
    await resumeGame(playthroughId);

    const run = await readRun(playthroughId);
    expect(run.current_phase).toBe("inspection");
    expectResumed(run, PAUSE_MS - 50);
  });

  it("should resume after going back, returning and advancing", async () => {
    const { playthroughId, dayIds } = await seedRunningPlaythrough("back-advance");

    await goToPhase(playthroughId, dayIds[0], "top_of_day");
    await sleep(PAUSE_MS);
    await goToPhase(playthroughId, dayIds[0], "sorting");
    await advancePhase(playthroughId, "sorting");
    await resumeGame(playthroughId);

    const run = await readRun(playthroughId);
    expect(run.current_phase).toBe("inspection");
    expectResumed(run, PAUSE_MS - 50);
  });

  it("should resume after restarting the phase timer while paused", async () => {
    const { playthroughId } = await seedRunningPlaythrough("paused-restart");

    await pauseGame(playthroughId);
    await restartPhaseTimer(playthroughId, 1000);

    const paused = await readRun(playthroughId);
    expect(paused.paused_at).not.toBeNull();
    expect(paused.phase_paused_at).not.toBeNull();

    await sleep(PAUSE_MS);
    await resumeGame(playthroughId);

    // 1000 ms restart credit plus the pause itself.
    expectResumed(await readRun(playthroughId), 1000 + PAUSE_MS - 50);
  });

  it("should stay paused when a stale tab advances", async () => {
    const { playthroughId } = await seedRunningPlaythrough("stale-advance");

    await pauseGame(playthroughId);
    await advancePhase(playthroughId, "top_of_day");

    const run = await readRun(playthroughId);
    expect(run.current_phase).toBe("sorting");
    expect(run.paused_at).not.toBeNull();
  });
});

describe("startPlaythrough", () => {
  async function readPhaseLogs(playthroughId: string) {
    const { data, error } = await sb
      .from("playthrough_phase_log")
      .select("day_id, phase, entered_at, exited_at, elapsed_ms, allotted_ms")
      .eq("playthrough_id", playthroughId)
      .order("entered_at");
    if (error) throw new Error(`readPhaseLogs: ${error.message}`);
    return data;
  }

  async function seedUnstarted(suffix: string) {
    await seedStoryline(sb, { suffix, days: 1, abbreviation: "Q" });
    const { data: firstDay } = await sb
      .from("days")
      .select("id")
      .order("number")
      .limit(1)
      .single();
    return {
      playthroughId: await addPlaythrough(sb, { suffix }),
      firstDayId: firstDay?.id as string,
    };
  }

  it("should open one phase log row for the first top of day", async () => {
    const { playthroughId, firstDayId } = await seedUnstarted("start-log");

    await startPlaythrough(playthroughId);
    await startPlaythrough(playthroughId);

    const logs = await readPhaseLogs(playthroughId);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      day_id: firstDayId,
      phase: "top_of_day",
      exited_at: null,
      allotted_ms: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/playthroughs/[id]", "page");
  });

  it("should have that row closed by the first advance", async () => {
    const { playthroughId } = await seedUnstarted("start-advance");

    await startPlaythrough(playthroughId);
    await advancePhase(playthroughId, "top_of_day");

    const logs = await readPhaseLogs(playthroughId);
    expect(logs.map((l) => l.phase)).toEqual(["top_of_day", "sorting"]);
    expect(logs[0].exited_at).not.toBeNull();
    expect(logs[0].elapsed_ms).not.toBeNull();
    expect(logs[1].exited_at).toBeNull();
  });
});

describe("choosing for a letter left unanswered, from a past point", () => {
  /** Cursor on day 1 inspection, run already at day 2 top of day. */
  async function seedPastUnanswered(suffix: string) {
    const seed = await seedStoryline(sb, { suffix, days: 2, abbreviation: "Q" });
    const [day1, day2] = seed.dayIds;
    const [letterId] = await addLetters(sb, { groupId: seed.groupId, count: 1 });
    const segmentId = await addReportSegment(sb, {
      reportGroupId: seed.reportGroupId,
      variant: "i",
    });
    const actionId = await addAction(sb, { letterId });
    const playthroughId = await addPlaythrough(sb, { suffix });
    const { error } = await sb
      .from("playthroughs")
      .update({
        started: true,
        current_day_id: day1,
        current_phase: "inspection",
        furthest_day_id: day2,
        furthest_phase: "top_of_day",
      })
      .eq("id", playthroughId);
    expect(error).toBeNull();
    const logs = await sb.from("playthrough_phase_log").insert([
      { playthrough_id: playthroughId, day_id: day1, phase: "inspection" },
      { playthrough_id: playthroughId, day_id: day1, phase: "end_of_day" },
      { playthrough_id: playthroughId, day_id: day2, phase: "top_of_day" },
    ]);
    expect(logs.error).toBeNull();
    const fired = await sb.from("playthrough_report_segments_fired").insert({
      playthrough_id: playthroughId,
      day_id: day2,
      report_segment_id: segmentId,
    });
    expect(fired.error).toBeNull();
    return { playthroughId, letterId, actionId, day1, day2 };
  }

  async function readProgress(playthroughId: string) {
    const [run, logs, fired] = await Promise.all([
      sb
        .from("playthroughs")
        .select("furthest_day_id, furthest_phase")
        .eq("id", playthroughId)
        .single(),
      sb
        .from("playthrough_phase_log")
        .select("phase")
        .eq("playthrough_id", playthroughId)
        .is("superseded_at", null),
      sb
        .from("playthrough_report_segments_fired")
        .select("id")
        .eq("playthrough_id", playthroughId),
    ]);
    return {
      furthest: run.data,
      livePhases: (logs.data ?? []).map((l) => l.phase).sort(),
      firedCount: fired.data?.length,
    };
  }

  function choiceForm(
    playthroughId: string,
    letterId: string,
    actionId?: string
  ): FormData {
    const fd = new FormData();
    fd.set("playthrough_id", playthroughId);
    fd.set("inspection_letter_id", letterId);
    if (actionId) fd.set("chosen_action_id", actionId);
    return fd;
  }

  it("should invalidate the progress after the cursor", async () => {
    const run = await seedPastUnanswered("past-new-choice");

    await chooseAction(
      choiceForm(run.playthroughId, run.letterId, run.actionId)
    );

    expect(await readProgress(run.playthroughId)).toEqual({
      furthest: { furthest_day_id: run.day1, furthest_phase: "inspection" },
      livePhases: ["inspection"],
      firedCount: 0,
    });
  });

  it("should keep progress when there is no choice to clear", async () => {
    const run = await seedPastUnanswered("past-clear-none");

    await clearChoice(choiceForm(run.playthroughId, run.letterId));

    expect(await readProgress(run.playthroughId)).toEqual({
      furthest: { furthest_day_id: run.day2, furthest_phase: "top_of_day" },
      livePhases: ["end_of_day", "inspection", "top_of_day"],
      firedCount: 1,
    });
  });
});
