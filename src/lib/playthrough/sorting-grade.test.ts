import { describe, expect, it } from "vitest";
import {
  countFiledLetters,
  decidingRule,
  gradeSortingAnswer,
  gradeSortingAnswers,
  ruleContextForLetter,
  scoreSortingDay,
  type SortGrade,
} from "./sorting-grade";
import type {
  SortingLetterView,
  SortingRule,
  SortingRuleCondition,
} from "@/lib/db/types";

const DAY_1 = "day-1";
const DAY_3 = "day-3";
const dayNumberById = new Map([
  [DAY_1, 1],
  [DAY_3, 3],
]);

const PELICO = "nation-pelico";
const nationNameById = new Map([[PELICO, "Pelico"]]);

function letter(patch: Partial<SortingLetterView> = {}): SortingLetterView {
  return {
    id: "letter-1",
    day_id: DAY_1,
    sort_id: 1,
    storage_location: null,
    stamp_valid: true,
    recipient_type: "citizen",
    recipient_citizen_id: null,
    recipient_name: "Ada Byron Lovelace",
    recipient_citizen_number: "0KNU",
    recipient_city_id: null,
    recipient_city_name: "Castlemount",
    recipient_city_code: "L972P3",
    recipient_nation_id: PELICO,
    sender_type: "citizen",
    sender_citizen_id: null,
    sender_name: "Boris Proslavinov",
    sender_citizen_number: "616P",
    sender_city_id: null,
    sender_city_name: "Atmanovo",
    sender_city_code: "UFU8SO",
    sender_nation_id: null,
    notes: null,
    day_number: 1,
    content_id: "S1-01",
    ...patch,
  } as SortingLetterView;
}

function rule(patch: Partial<SortingRule> = {}): SortingRule {
  return {
    id: "rule-1",
    letter: "A",
    storage_location: null,
    summary: null,
    notes: null,
    color_hex: null,
    day_implemented_id: DAY_1,
    day_cancelled_id: null,
    destination_slot: 3,
    routes_to_reporting: false,
    match_mode: "all",
    sort_order: 1,
    updated_at: "2026-01-01T00:00:00Z",
    updated_by: null,
    ...patch,
  } as SortingRule;
}

function condition(patch: Partial<SortingRuleCondition> = {}): SortingRuleCondition {
  return {
    id: "cond-1",
    rule_id: "rule-1",
    position: 0,
    target: "recipient_nation",
    target_slice: "whole",
    operator: "is",
    reference_value: "Pelico",
    reference_type: "string",
    ...patch,
  } as SortingRuleCondition;
}

describe("ruleContextForLetter", () => {
  it("should split a three-part name into first / middle / last", () => {
    const ctx = ruleContextForLetter(letter());
    expect(ctx.recipient_first_name).toBe("Ada");
    expect(ctx.recipient_middle_name).toBe("Byron");
    expect(ctx.recipient_last_name).toBe("Lovelace");
  });

  it("should treat a two-part name as first + last with no middle", () => {
    const ctx = ruleContextForLetter(letter());
    expect(ctx.sender_first_name).toBe("Boris");
    expect(ctx.sender_middle_name).toBeNull();
    expect(ctx.sender_last_name).toBe("Proslavinov");
  });

  it("should resolve nation ids to names so nation rules can match", () => {
    const ctx = ruleContextForLetter(letter(), nationNameById);
    expect(ctx.recipient_nation).toBe("Pelico");
    expect(ctx.sender_nation).toBeNull();
  });

  it("should leave the nation null when the map has no entry", () => {
    const ctx = ruleContextForLetter(letter());
    expect(ctx.recipient_nation).toBeNull();
  });

  it("should carry a valid stamp into the rule context", () => {
    const ctx = ruleContextForLetter(letter({ stamp_valid: true }));
    expect(ctx.stamp_valid).toBe(true);
  });

  it("should carry an invalid stamp into the rule context", () => {
    const ctx = ruleContextForLetter(letter({ stamp_valid: false }));
    expect(ctx.stamp_valid).toBe(false);
  });
});

describe("decidingRule", () => {
  it("should return null when no rule matches", () => {
    const noMatch = { "rule-1": [condition({ reference_value: "Folos" })] };
    const out = decidingRule(
      letter(),
      [rule()],
      noMatch,
      dayNumberById,
      nationNameById
    );
    expect(out).toBeNull();
  });

  it("should not match a rule that has no conditions", () => {
    const out = decidingRule(letter(), [rule()], {}, dayNumberById, nationNameById);
    expect(out).toBeNull();
  });

  it("should prefer the rule implemented on the later day", () => {
    const older = rule({ id: "older", day_implemented_id: DAY_1, destination_slot: 3 });
    const newer = rule({ id: "newer", day_implemented_id: DAY_3, destination_slot: 7 });
    const conds = {
      older: [condition({ rule_id: "older" })],
      newer: [condition({ rule_id: "newer" })],
    };
    const out = decidingRule(
      letter(),
      [older, newer],
      conds,
      dayNumberById,
      nationNameById
    );
    expect(out?.id).toBe("newer");
  });

  it("should break a same-day tie on the higher sort_order", () => {
    const low = rule({ id: "low", sort_order: 1 });
    const high = rule({ id: "high", sort_order: 9 });
    const conds = {
      low: [condition({ rule_id: "low" })],
      high: [condition({ rule_id: "high" })],
    };
    const out = decidingRule(letter(), [low, high], conds, dayNumberById, nationNameById);
    expect(out?.id).toBe("high");
  });

  it("should honour the rule's match_mode", () => {
    const anyRule = rule({ match_mode: "any" });
    const conds = {
      "rule-1": [condition(), condition({ id: "c2", reference_value: "Folos" })],
    };
    expect(
      decidingRule(letter(), [anyRule], conds, dayNumberById, nationNameById)?.id
    ).toBe("rule-1");

    const allRule = rule({ match_mode: "all" });
    expect(
      decidingRule(letter(), [allRule], conds, dayNumberById, nationNameById)
    ).toBeNull();
  });
});

describe("gradeSortingAnswer", () => {
  const conditions = { "rule-1": [condition()] };

  function grade(answer: Parameters<typeof gradeSortingAnswer>[1], r = rule()) {
    return gradeSortingAnswer(
      letter(),
      answer,
      [r],
      conditions,
      dayNumberById,
      nationNameById
    );
  }

  it("should mark the matching slot correct", () => {
    const out = grade({ sortingLetterId: "letter-1", chosenSlot: 3, choseReporting: false });
    expect(out.outcome).toBe("correct");
    expect(out.matchedRuleId).toBe("rule-1");
  });

  it("should mark a different slot wrong and report both destinations", () => {
    const out = grade({ sortingLetterId: "letter-1", chosenSlot: 5, choseReporting: false });
    expect(out.outcome).toBe("wrong_slot");
    expect(out.expected).toEqual({ slot: 3, reporting: false });
    expect(out.actual).toEqual({ slot: 5, reporting: false });
  });

  it("should not accept Reporting for a numbered-slot rule", () => {
    const out = grade({ sortingLetterId: "letter-1", chosenSlot: null, choseReporting: true });
    expect(out.outcome).toBe("wrong_slot");
  });

  it("should grade a Reporting rule against a Reporting answer", () => {
    const reportingRule = rule({ destination_slot: null, routes_to_reporting: true });
    const out = grade(
      { sortingLetterId: "letter-1", chosenSlot: null, choseReporting: true },
      reportingRule
    );
    expect(out.outcome).toBe("correct");
  });

  it("should flag a matched rule that routes nowhere as a content gap", () => {
    const nowhere = rule({ destination_slot: null, routes_to_reporting: false });
    const out = grade(
      { sortingLetterId: "letter-1", chosenSlot: 3, choseReporting: false },
      nowhere
    );
    expect(out.outcome).toBe("no_destination");
  });

  it("should distinguish an unanswered letter from an unmatched one", () => {
    expect(grade(undefined).outcome).toBe("unanswered");

    const unmatched = gradeSortingAnswer(
      letter(),
      undefined,
      [rule()],
      { "rule-1": [condition({ reference_value: "Folos" })] },
      dayNumberById,
      nationNameById
    );
    expect(unmatched.outcome).toBe("no_rule_matched");
  });
});

describe("gradeSortingAnswers", () => {
  it("should count only the scorable letters", () => {
    const letters = [
      letter({ id: "a" }),
      letter({ id: "b" }),
      // No rule matches this one — it can't be scored either way.
      letter({ id: "c", recipient_nation_id: null }),
    ];
    const answers = [
      { sortingLetterId: "a", chosenSlot: 3, choseReporting: false },
      { sortingLetterId: "b", chosenSlot: 8, choseReporting: false },
      { sortingLetterId: "c", chosenSlot: 1, choseReporting: false },
    ];

    const summary = gradeSortingAnswers(
      letters,
      answers,
      [rule()],
      { "rule-1": [condition()] },
      dayNumberById,
      nationNameById
    );

    expect(summary.correct).toBe(1);
    expect(summary.scorable).toBe(2);
    expect(summary.grades.map((g) => g.outcome)).toEqual([
      "correct",
      "wrong_slot",
      "no_rule_matched",
    ]);
  });
});

describe("countFiledLetters", () => {
  const todays = [letter({ id: "a" }), letter({ id: "b" }), letter({ id: "c" })];

  it("ignores answers belonging to other days", () => {
    expect(countFiledLetters(todays, new Set(["x", "y"]))).toBe(0);
    expect(countFiledLetters(todays, new Set(["a", "x", "y"]))).toBe(1);
  });

  it("is 0 on a day with no sorting letters", () => {
    expect(countFiledLetters([], new Set(["x", "y"]))).toBe(0);
  });

  it("equals the day's total once every letter is answered", () => {
    expect(countFiledLetters(todays, new Set(["a", "b", "c", "x"]))).toBe(3);
  });
});

describe("scoreSortingDay", () => {
  function grade(id: string, outcome: SortGrade["outcome"]): SortGrade {
    return {
      sortingLetterId: id,
      outcome,
      matchedRuleId: null,
      expected: null,
      actual: null,
    };
  }

  it("should count unanswered scorable letters and list them as misses", () => {
    const score = scoreSortingDay(
      [grade("a", "correct"), grade("b", "unanswered")],
      new Map()
    );
    expect(score?.correct).toBe(1);
    expect(score?.scorable).toBe(2);
    expect(score?.misses.map((m) => m.sortingLetterId)).toEqual(["b"]);
  });

  it("should score a day with nothing filed as zero", () => {
    const score = scoreSortingDay([grade("a", "unanswered")], new Map());
    expect(score).toMatchObject({ correct: 0, scorable: 1 });
  });

  it("should prefer the frozen verdict over the live grade", () => {
    const score = scoreSortingDay(
      [grade("a", "wrong_slot"), grade("b", "correct")],
      new Map([
        ["a", true],
        ["b", false],
      ])
    );
    expect(score?.correct).toBe(1);
    expect(score?.misses.map((m) => m.sortingLetterId)).toEqual(["b"]);
  });

  it("should return null when no letter can be scored", () => {
    expect(
      scoreSortingDay(
        [grade("a", "no_rule_matched"), grade("b", "no_destination")],
        new Map()
      )
    ).toBeNull();
  });
});
