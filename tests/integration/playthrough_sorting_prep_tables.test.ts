import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  addPlaythrough,
  cleanupTestData,
  makeTestClient,
  seedStoryline,
} from "./_helpers";

// Pins the two tables added for the sorting mini-game and the prep window:
// 20260812011519_playthrough_sorting_answers.sql and
// 20260812011520_playthrough_prep_checks.sql. Both carry check constraints the
// app relies on, and both must ride the playthrough's realtime channel.

const sb = makeTestClient();

/** A sorting letter on the seeded storyline's first day. */
async function addSortingLetter(dayId: string, sortId: number): Promise<string> {
  const { data, error } = await sb
    .from("sorting_letters")
    .insert({
      day_id: dayId,
      sort_id: sortId,
      recipient_type: "full",
      sender_type: "full",
      notes: "__INT_TEST__sorting-answer",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`addSortingLetter: ${error?.message}`);
  return data.id as string;
}

async function cleanupSortingLetters(): Promise<void> {
  await sb.from("sorting_letters").delete().like("notes", "__INT_TEST__%");
}

describe("playthrough_sorting_answers", () => {
  beforeAll(async () => {
    await cleanupSortingLetters();
    await cleanupTestData(sb);
  });

  afterEach(async () => {
    await cleanupSortingLetters();
    await cleanupTestData(sb);
  });

  it("should accept a numbered slot and a Reporting answer", async () => {
    const seed = await seedStoryline(sb, { suffix: "answers-ok", days: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "answers-ok" });
    const slotLetter = await addSortingLetter(seed.dayIds[0], 1);
    const reportingLetter = await addSortingLetter(seed.dayIds[0], 2);

    // Both rows spell out every destination column on purpose: PostgREST
    // unions the keys across a bulk insert and sends an explicit NULL for any
    // key a row omits, which would defeat `chose_reporting`'s default.
    const { error } = await sb.from("playthrough_sorting_answers").insert([
      {
        playthrough_id: playthroughId,
        sorting_letter_id: slotLetter,
        chosen_slot: 8,
        chose_reporting: false,
      },
      {
        playthrough_id: playthroughId,
        sorting_letter_id: reportingLetter,
        chosen_slot: null,
        chose_reporting: true,
      },
    ]);
    expect(error).toBeNull();
  });

  it("should reject a slot outside 1-8", async () => {
    const seed = await seedStoryline(sb, { suffix: "answers-range", days: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "answers-range" });
    const letterId = await addSortingLetter(seed.dayIds[0], 1);

    const { error } = await sb.from("playthrough_sorting_answers").insert({
      playthrough_id: playthroughId,
      sorting_letter_id: letterId,
      chosen_slot: 9,
    });
    expect(error).not.toBeNull();
  });

  it("should reject filing to a slot and Reporting at once", async () => {
    const seed = await seedStoryline(sb, { suffix: "answers-excl", days: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "answers-excl" });
    const letterId = await addSortingLetter(seed.dayIds[0], 1);

    const { error } = await sb.from("playthrough_sorting_answers").insert({
      playthrough_id: playthroughId,
      sorting_letter_id: letterId,
      chosen_slot: 3,
      chose_reporting: true,
    });
    expect(error).not.toBeNull();
  });

  it("should allow only one answer per (playthrough, letter)", async () => {
    const seed = await seedStoryline(sb, { suffix: "answers-unique", days: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "answers-unique" });
    const letterId = await addSortingLetter(seed.dayIds[0], 1);

    await sb.from("playthrough_sorting_answers").insert({
      playthrough_id: playthroughId,
      sorting_letter_id: letterId,
      chosen_slot: 1,
    });
    const { error } = await sb.from("playthrough_sorting_answers").insert({
      playthrough_id: playthroughId,
      sorting_letter_id: letterId,
      chosen_slot: 2,
    });
    expect(error).not.toBeNull();
  });

  it("should let a re-file overwrite the previous answer via upsert", async () => {
    const seed = await seedStoryline(sb, { suffix: "answers-upsert", days: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "answers-upsert" });
    const letterId = await addSortingLetter(seed.dayIds[0], 1);

    await sb.from("playthrough_sorting_answers").insert({
      playthrough_id: playthroughId,
      sorting_letter_id: letterId,
      chosen_slot: 1,
    });
    const { error } = await sb.from("playthrough_sorting_answers").upsert(
      {
        playthrough_id: playthroughId,
        sorting_letter_id: letterId,
        chosen_slot: 5,
      },
      { onConflict: "playthrough_id,sorting_letter_id" }
    );
    expect(error).toBeNull();

    const { data } = await sb
      .from("playthrough_sorting_answers")
      .select("chosen_slot")
      .eq("playthrough_id", playthroughId);
    expect(data).toEqual([{ chosen_slot: 5 }]);
  });

  it("should delete answers when the playthrough goes away", async () => {
    const seed = await seedStoryline(sb, { suffix: "answers-cascade", days: 1 });
    const playthroughId = await addPlaythrough(sb, { suffix: "answers-cascade" });
    const letterId = await addSortingLetter(seed.dayIds[0], 1);
    await sb.from("playthrough_sorting_answers").insert({
      playthrough_id: playthroughId,
      sorting_letter_id: letterId,
      chosen_slot: 1,
    });

    await sb.from("playthroughs").delete().eq("id", playthroughId);

    const { data } = await sb
      .from("playthrough_sorting_answers")
      .select("id")
      .eq("playthrough_id", playthroughId);
    expect(data).toEqual([]);
  });
});

describe("playthrough_prep_checks", () => {
  afterEach(async () => {
    await cleanupTestData(sb);
  });

  it("should accept both item types", async () => {
    const playthroughId = await addPlaythrough(sb, { suffix: "prep-types" });
    const { error } = await sb.from("playthrough_prep_checks").insert([
      {
        playthrough_id: playthroughId,
        item_type: "sorting_letter",
        item_id: "11111111-1111-4111-8111-111111111111",
      },
      {
        playthrough_id: playthroughId,
        item_type: "inspection_letter",
        item_id: "11111111-1111-4111-8111-111111111111",
      },
    ]);
    expect(error).toBeNull();
  });

  it("should reject an unknown item type", async () => {
    const playthroughId = await addPlaythrough(sb, { suffix: "prep-bad-type" });
    const { error } = await sb.from("playthrough_prep_checks").insert({
      playthrough_id: playthroughId,
      item_type: "report_segment",
      item_id: "11111111-1111-4111-8111-111111111111",
    });
    expect(error).not.toBeNull();
  });

  it("should treat a concurrent duplicate tick as a no-op", async () => {
    const playthroughId = await addPlaythrough(sb, { suffix: "prep-dupe" });
    const row = {
      playthrough_id: playthroughId,
      item_type: "sorting_letter",
      item_id: "22222222-2222-4222-8222-222222222222",
    };
    await sb.from("playthrough_prep_checks").insert(row);

    const { error } = await sb
      .from("playthrough_prep_checks")
      .upsert(row, {
        onConflict: "playthrough_id,item_type,item_id",
        ignoreDuplicates: true,
      });
    expect(error).toBeNull();

    const { data } = await sb
      .from("playthrough_prep_checks")
      .select("id")
      .eq("playthrough_id", playthroughId);
    expect(data).toHaveLength(1);
  });
});
