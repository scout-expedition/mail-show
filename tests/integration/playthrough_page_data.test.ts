import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ComponentProps, ReactElement } from "react";
import type { PlayModeShell } from "@/app/(authed)/playthroughs/[id]/_components/play-mode-shell";
import {
  addLetters,
  addPlaythrough,
  addRule,
  addRuleCondition,
  cleanupTestData,
  makeTestClient,
  seedStoryline,
  testName,
} from "./_helpers";

// What the play route hands to its shell. The page is a server component, so
// it is called directly and the returned element's props are inspected.

vi.mock("@/lib/supabase/server", async () => {
  const { makeTestClient } = await import("./_helpers");
  const client = makeTestClient();
  return { createSupabaseServerClient: async () => client };
});
vi.mock(
  "@/app/(authed)/playthroughs/[id]/_components/play-mode-shell",
  () => ({ PlayModeShell: () => null })
);

import PlaythroughDetail from "@/app/(authed)/playthroughs/[id]/page";

const sb = makeTestClient();
const ruleIds: string[] = [];

async function cleanup() {
  if (ruleIds.length > 0) {
    await sb.from("sorting_rules").delete().in("id", ruleIds.splice(0));
  }
  await cleanupTestData(sb);
}

async function loadPage(
  playthroughId: string
): Promise<ComponentProps<typeof PlayModeShell>> {
  const element = (await PlaythroughDetail({
    params: Promise.resolve({ id: playthroughId }),
  })) as ReactElement<ComponentProps<typeof PlayModeShell>>;
  return element.props;
}

describe("playthrough page data", () => {
  beforeAll(cleanup);
  afterEach(cleanup);

  describe("End of Day sorting accuracy", () => {
    it("should count unfiled letters against the day", async () => {
      const seed = await seedStoryline(sb, {
        suffix: "page-accuracy",
        days: 1,
        abbreviation: "Q",
      });
      const dayId = seed.dayIds[0];
      const sender = testName("sender");
      // Implemented on the test day, so it outranks any rule already loaded.
      const ruleId = await addRule(sb, {
        letter: "Z",
        dayImplementedId: dayId,
        destinationSlot: 3,
      });
      ruleIds.push(ruleId);
      await addRuleCondition(sb, { ruleId, referenceValue: sender });
      const { data: letters, error } = await sb
        .from("sorting_letters")
        .insert(
          [1, 2, 3].map((sortId) => ({
            day_id: dayId,
            sort_id: sortId,
            sender_name: sender,
          }))
        )
        .select("id, sort_id")
        .order("sort_id");
      expect(error).toBeNull();
      const playthroughId = await addPlaythrough(sb, {
        suffix: "page-accuracy",
        currentDayId: dayId,
      });
      const filed = await sb.from("playthrough_sorting_answers").insert({
        playthrough_id: playthroughId,
        sorting_letter_id: letters![0].id,
        chosen_slot: 3,
      });
      expect(filed.error).toBeNull();

      const { sortingAccuracy } = await loadPage(playthroughId);

      expect(sortingAccuracy).toMatchObject({ correct: 1, scorable: 3 });
      expect(sortingAccuracy?.misses).toEqual([
        { contentId: "S9000-02", expected: "slot 3", actual: "nothing" },
        { contentId: "S9000-03", expected: "slot 3", actual: "nothing" },
      ]);
    });
  });

  describe("prep checklist", () => {
    it("should list the next day's scheduled inspection letters", async () => {
      const seed = await seedStoryline(sb, {
        suffix: "page-prep",
        days: 2,
        abbreviation: "Q",
      });
      const [today, tomorrow] = seed.dayIds;
      const [, nextDayLetter] = await addLetters(sb, {
        groupId: seed.groupId,
        count: 2,
        deliveryOverrides: [null, tomorrow],
      });
      const playthroughId = await addPlaythrough(sb, {
        suffix: "page-prep",
        currentDayId: today,
      });

      const { prepData } = await loadPage(playthroughId);

      expect(prepData.inspectionItems.map((i) => i.id)).toEqual([
        nextDayLetter,
      ]);
    });
  });
});
