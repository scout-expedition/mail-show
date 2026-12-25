import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addLetters,
  addPlaythrough,
  addReportSegment,
  addSortingLetter,
  cleanupTestData,
  makeAnonClient,
  makeTestClient,
  seedStoryline,
  testName,
} from "./_helpers";

// Smoke check that RLS is doing its job: anon clients cannot read or write
// the tables we expect to be locked behind `auth.role() = 'authenticated'`
// (per the policy block at the bottom of supabase/migrations/0001_init.sql).
//
// This is intentionally shallow — it doesn't enumerate every policy, only
// confirms the broad shape (no anon access). A future migration that adds a
// public-read table should update this list and add a positive read test.

const PROTECTED_TABLES = [
  "storylines",
  "letter_groups",
  "report_groups",
  "inspection_letters",
  "actions",
  "report_segments",
  "sorting_letters",
  "physical_letters",
  "sorting_rules",
  "sorting_rule_conditions",
  "playthroughs",
  "playthrough_action_choices",
  "playthrough_phase_log",
  "playthrough_phase_timer_adjustments",
  "playthrough_action_choice_history",
  "playthrough_report_segments_fired",
  "playthrough_reference_settings",
  "playthrough_sorting_answers",
  "playthrough_prep_checks",
  "nations",
  "cities",
  "citizens",
  "days",
  "ending_condition_rows",
  "ending_condition_row_chips",
] as const;

describe("RLS via anon client", () => {
  const anon = makeAnonClient();

  it.each(PROTECTED_TABLES)(
    "should return zero rows when selecting from %s without a session",
    async (table) => {
      const { data, error } = await anon.from(table).select("*").limit(1);
      // PostgREST returns success with empty data for SELECT under RLS, not
      // an error. Either an error OR an empty array is acceptable evidence
      // of denial; rows leaking through is the failure we care about.
      expect(error ?? data ?? []).not.toContainEqual(expect.objectContaining({ id: expect.any(String) }));
      if (!error) {
        expect(data).toEqual([]);
      }
    }
  );

  it("should deny anon execution of reconcile_piece_group", async () => {
    const { error } = await anon.rpc("reconcile_piece_group", {
      p_letter_group_id: "00000000-0000-0000-0000-000000000000",
      p_variant: "a",
    });
    expect(error?.code).toBe("42501");
  });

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

  it("should reject anon inserts into letter_groups", async () => {
    // Use a known-bogus storyline_id; if RLS lets the insert through it
    // would fail on FK violation; if RLS blocks it, the error code differs.
    // We assert that `data` is null and an error is present, regardless of
    // which layer rejects.
    const { data, error } = await anon
      .from("letter_groups")
      .insert({
        storyline_id: "00000000-0000-0000-0000-000000000000",
        name: "anon-attempt",
        sequence: 9999,
      })
      .select();
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });

  it("should reject anon inserts into ending_condition_rows", async () => {
    const { data, error } = await anon
      .from("ending_condition_rows")
      .insert({
        condition_block_id: "00000000-0000-0000-0000-000000000000",
        sort_order: 9999,
      })
      .select();
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });

  it("should reject anon inserts into ending_condition_row_chips", async () => {
    const { data, error } = await anon
      .from("ending_condition_row_chips")
      .insert({
        row_id: "00000000-0000-0000-0000-000000000000",
        variable_id: "00000000-0000-0000-0000-000000000000",
        operator: "=",
        text_value_id: "00000000-0000-0000-0000-000000000000",
        sort_order: 0,
      })
      .select();
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });

  it("should still allow service-role to read (sanity check on the fixture)", async () => {
    const sb = makeTestClient();
    const { error } = await sb.from("storylines").select("id").limit(1);
    expect(error).toBeNull();
  });
});

describe("reads via anon and authenticated clients", () => {
  const anon = makeAnonClient();
  const member = makeAnonClient();
  const sb = makeTestClient();
  let memberId: string | undefined;

  // Seed a row behind every relation, so an empty anon result means denied, not empty.
  beforeAll(async () => {
    await cleanupTestData(sb);
    const seed = await seedStoryline(sb, { suffix: "rls-views", days: 1 });
    await addLetters(sb, { groupId: seed.groupId, count: 1 });
    await addReportSegment(sb, { reportGroupId: seed.reportGroupId, variant: "i" });
    await addSortingLetter(sb, { dayId: seed.dayIds[0], sortId: 1 });
    await addPlaythrough(sb, { suffix: "rls-views" });
    const { error } = await sb
      .from("day_report_blocks")
      .insert({ day_id: seed.dayIds[0], kind: "generic", variant: "a", sort_order: 0 });
    if (error) throw new Error(`seed day_report_blocks: ${error.message}`);

    const templates = await sb.from("action_templates").insert({ name: testName("rls-views") });
    if (templates.error) throw new Error(`seed action_templates: ${templates.error.message}`);
    const groups = await sb
      .from("action_template_groups")
      .insert({ name: testName("rls-views") });
    if (groups.error) throw new Error(`seed action_template_groups: ${groups.error.message}`);

    const credentials = {
      email: `rls-views-${crypto.randomUUID()}@test.dev`,
      password: crypto.randomUUID(),
    };
    const created = await sb.auth.admin.createUser({ ...credentials, email_confirm: true });
    if (created.error) throw new Error(`create member: ${created.error.message}`);
    memberId = created.data.user.id;
    const signedIn = await member.auth.signInWithPassword(credentials);
    if (signedIn.error) throw new Error(`sign in member: ${signedIn.error.message}`);
  });

  afterAll(async () => {
    if (memberId) await sb.auth.admin.deleteUser(memberId);
    await cleanupTestData(sb);
  });

  it.each([
    "inspection_letters_view",
    "report_segments_view",
    "sorting_letters_view",
    "day_report_blocks_view",
    "playthrough_variables",
    "action_templates",
    "action_template_groups",
  ])("should return rows from %s only with a session", async (relation) => {
    for (const client of [sb, member]) {
      const allowed = await client.from(relation).select("*").limit(1);
      expect(allowed.error).toBeNull();
      expect(allowed.data).toHaveLength(1);
    }

    const { data, error } = await anon.from(relation).select("*").limit(1);
    if (!error) expect(data).toEqual([]);
  });
});
