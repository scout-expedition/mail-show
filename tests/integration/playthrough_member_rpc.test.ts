import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  addAction,
  addLetters,
  addPlaythrough,
  addPlaythroughChoice,
  cleanupTestData,
  makeAnonClient,
  makeTestClient,
  seedStoryline,
} from "./_helpers";

// The app calls these RPCs as a signed-in member, and both run with the
// caller's rights, so they need the authenticated grant and the member
// policies on every table they write. The per-function suites use the service
// role, which bypasses policies; this file covers one writing path each as a
// member. Seeding and assertions use the service role.

const sb = makeTestClient();
const member = makeAnonClient();
let memberId: string | undefined;

async function updateRow(
  table: "playthroughs" | "actions" | "inspection_letters",
  id: string,
  values: Record<string, unknown>
): Promise<void> {
  const { error } = await sb.from(table).update(values).eq("id", id);
  if (error) throw new Error(`update ${table}: ${error.message}`);
}

async function addOpenPhaseLog(playthroughId: string, dayId: string, phase: string): Promise<void> {
  const { error } = await sb
    .from("playthrough_phase_log")
    .insert({ playthrough_id: playthroughId, day_id: dayId, phase });
  if (error) throw new Error(`addOpenPhaseLog: ${error.message}`);
}

describe("playthrough RPCs as a signed-in member", () => {
  beforeAll(async () => {
    await cleanupTestData(sb);
    const credentials = {
      email: `playthrough-member-${crypto.randomUUID()}@test.dev`,
      password: crypto.randomUUID(),
    };
    const created = await sb.auth.admin.createUser({ ...credentials, email_confirm: true });
    if (created.error) throw new Error(`create member: ${created.error.message}`);
    memberId = created.data.user.id;
    const signedIn = await member.auth.signInWithPassword(credentials);
    if (signedIn.error) throw new Error(`sign in member: ${signedIn.error.message}`);
  });

  afterEach(async () => {
    await cleanupTestData(sb);
  });

  afterAll(async () => {
    if (memberId) await sb.auth.admin.deleteUser(memberId);
  });

  it("should advance the phase, roll the phase log, and apply the fallback choice", async () => {
    const seed = await seedStoryline(sb, { suffix: "member-advance", days: 1 });
    const dayId = seed.dayIds[0];
    const [letterId] = await addLetters(sb, { groupId: seed.groupId, count: 1 });
    const fallbackAction = await addAction(sb, { letterId });
    await updateRow("inspection_letters", letterId, { fallback_mirror_action_id: fallbackAction });
    const playthroughId = await addPlaythrough(sb, { suffix: "member-advance" });
    await updateRow("playthroughs", playthroughId, {
      current_day_id: dayId,
      current_phase: "inspection",
    });
    await addOpenPhaseLog(playthroughId, dayId, "inspection");

    const { data, error } = await member.rpc("advance_phase", {
      p_id: playthroughId,
      expected_phase: "inspection",
    });
    expect(error).toBeNull();
    expect(data).toBe(true);

    const { data: playthrough } = await sb
      .from("playthroughs")
      .select("current_phase")
      .eq("id", playthroughId)
      .single();
    expect(playthrough?.current_phase).toBe("end_of_day");

    const { data: logs } = await sb
      .from("playthrough_phase_log")
      .select("phase, exited_at")
      .eq("playthrough_id", playthroughId)
      .order("phase");
    expect(logs).toEqual([
      { phase: "inspection", exited_at: expect.any(String) },
      { phase: "end_of_day", exited_at: null },
    ]);

    const { data: choices } = await sb
      .from("playthrough_action_choices")
      .select("inspection_letter_id, chosen_action_id, applied_via_fallback")
      .eq("playthrough_id", playthroughId);
    expect(choices).toEqual([
      {
        inspection_letter_id: letterId,
        chosen_action_id: fallbackAction,
        applied_via_fallback: true,
      },
    ]);
  });

  it("should archive the downstream choice, supersede later logs, and rewind furthest", async () => {
    const seed = await seedStoryline(sb, { suffix: "member-cascade", days: 2 });
    const [changedLetter, branchLetter] = await addLetters(sb, {
      groupId: seed.groupId,
      count: 2,
    });
    const oldAction = await addAction(sb, { letterId: changedLetter });
    await updateRow("actions", oldAction, { next_letter_id: branchLetter });
    const branchAction = await addAction(sb, { letterId: branchLetter });
    const playthroughId = await addPlaythrough(sb, { suffix: "member-cascade" });
    await addPlaythroughChoice(sb, {
      playthroughId,
      letterId: branchLetter,
      actionId: branchAction,
    });
    await updateRow("playthroughs", playthroughId, {
      current_day_id: seed.dayIds[0],
      current_phase: "inspection",
      furthest_day_id: seed.dayIds[1],
      furthest_phase: "inspection",
    });
    await addOpenPhaseLog(playthroughId, seed.dayIds[1], "inspection");

    const { error } = await member.rpc("cascade_action_change", {
      p_id: playthroughId,
      changed_letter_id: changedLetter,
      old_action_id: oldAction,
    });
    expect(error).toBeNull();

    const { data: live } = await sb
      .from("playthrough_action_choices")
      .select("id")
      .eq("playthrough_id", playthroughId);
    expect(live).toEqual([]);

    const { data: archived } = await sb
      .from("playthrough_action_choice_history")
      .select("inspection_letter_id, chosen_action_id")
      .eq("playthrough_id", playthroughId);
    expect(archived).toEqual([
      { inspection_letter_id: branchLetter, chosen_action_id: branchAction },
    ]);

    const { data: logs } = await sb
      .from("playthrough_phase_log")
      .select("superseded_at")
      .eq("playthrough_id", playthroughId);
    expect(logs).toEqual([{ superseded_at: expect.any(String) }]);

    const { data: playthrough } = await sb
      .from("playthroughs")
      .select("furthest_day_id, furthest_phase")
      .eq("id", playthroughId)
      .single();
    expect(playthrough).toEqual({
      furthest_day_id: seed.dayIds[0],
      furthest_phase: "inspection",
    });
  });
});
