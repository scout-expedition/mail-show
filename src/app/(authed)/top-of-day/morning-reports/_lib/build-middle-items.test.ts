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
