import { describe, expect, it } from "vitest";
import { activeRulesForDay, isRuleActiveOnDay } from "./sorting-rules";
import type { Day, SortingRule } from "@/lib/db/types";

const DAY_1 = "d1";
const DAY_3 = "d3";
const DAY_5 = "d5";

const dayNumberById = new Map([
  [DAY_1, 1],
  [DAY_3, 3],
  [DAY_5, 5],
]);

function rule(patch: Partial<SortingRule> = {}): SortingRule {
  return {
    id: "r1",
    letter: "A",
    storage_location: null,
    summary: null,
    notes: null,
    color_hex: null,
    day_implemented_id: DAY_1,
    day_cancelled_id: null,
    destination_slot: 1,
    routes_to_reporting: false,
    match_mode: "all",
    sort_order: 1,
    updated_at: "2026-01-01T00:00:00Z",
    updated_by: null,
    ...patch,
  } as SortingRule;
}

describe("isRuleActiveOnDay", () => {
  it("should treat a rule with no implemented day as a draft on every day", () => {
    const draft = rule({ day_implemented_id: null });
    expect(isRuleActiveOnDay(draft, 1, dayNumberById)).toBe(false);
    expect(isRuleActiveOnDay(draft, 99, dayNumberById)).toBe(false);
  });

  it("should activate on the implemented day and stay active after it", () => {
    const r = rule({ day_implemented_id: DAY_3 });
    expect(isRuleActiveOnDay(r, 2, dayNumberById)).toBe(false);
    expect(isRuleActiveOnDay(r, 3, dayNumberById)).toBe(true);
    expect(isRuleActiveOnDay(r, 4, dayNumberById)).toBe(true);
  });

  it("should deactivate from the cancelled day onward", () => {
    const r = rule({ day_implemented_id: DAY_1, day_cancelled_id: DAY_5 });
    expect(isRuleActiveOnDay(r, 4, dayNumberById)).toBe(true);
    expect(isRuleActiveOnDay(r, 5, dayNumberById)).toBe(false);
    expect(isRuleActiveOnDay(r, 6, dayNumberById)).toBe(false);
  });

  it("should keep a rule in force when its cancel day cannot be resolved", () => {
    const r = rule({ day_cancelled_id: "missing-day" });
    expect(isRuleActiveOnDay(r, 3, dayNumberById)).toBe(true);
  });

  it("should treat an unresolvable implemented day as not yet in force", () => {
    const r = rule({ day_implemented_id: "missing-day" });
    expect(isRuleActiveOnDay(r, 3, dayNumberById)).toBe(false);
  });
});

describe("activeRulesForDay", () => {
  const days: Day[] = [
    { id: DAY_1, number: 1 } as Day,
    { id: DAY_3, number: 3 } as Day,
    { id: DAY_5, number: 5 } as Day,
  ];

  it("should keep source order and drop drafts + cancelled rules", () => {
    const rules = [
      rule({ id: "live", day_implemented_id: DAY_1 }),
      rule({ id: "draft", day_implemented_id: null }),
      rule({ id: "cancelled", day_implemented_id: DAY_1, day_cancelled_id: DAY_3 }),
      rule({ id: "later", day_implemented_id: DAY_5 }),
    ];
    const out = activeRulesForDay(rules, { id: DAY_3, number: 3 } as Day, days);
    expect(out.map((r) => r.id)).toEqual(["live"]);
  });

  it("should return nothing when there is no current day", () => {
    expect(activeRulesForDay([rule()], null, days)).toEqual([]);
  });
});
