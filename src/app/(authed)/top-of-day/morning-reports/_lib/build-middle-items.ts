import type {
  DayReportBlockView,
  LetterGroup,
  ReportGroup,
  ReportSegmentView,
  Storyline,
} from "@/lib/db/types";
import type { MiddleItem } from "./middle-item";

/**
 * Builds a day's ordered middle section: stored generic blocks and anchored
 * letter-group blocks by sort_order, then letter groups that land on the day
 * without a stored anchor.
 *
 * `blocks` must already be limited to the day. `segments` may cover every day;
 * only those whose effective_day_id is `dayId` are used.
 */
export function buildMiddleItems({
  dayId,
  blocks,
  segments,
  letterGroups,
  reportGroups,
  storylines,
}: {
  dayId: string;
  blocks: DayReportBlockView[];
  segments: ReportSegmentView[];
  letterGroups: LetterGroup[];
  reportGroups: ReportGroup[];
  storylines: Storyline[];
}): MiddleItem[] {
  const storylinesById = new Map(storylines.map((s) => [s.id, s]));
  const lgById = new Map(letterGroups.map((g) => [g.id, g]));
  const reportGroupByLG = new Map(
    reportGroups.map((rg) => [rg.letter_group_id, rg])
  );

  const landingSegments = segments.filter((s) => s.effective_day_id === dayId);
  const segmentsByLG = new Map<string, ReportSegmentView[]>();
  for (const s of landingSegments) {
    const arr = segmentsByLG.get(s.letter_group_id) ?? [];
    arr.push(s);
    segmentsByLG.set(s.letter_group_id, arr);
  }
  for (const arr of segmentsByLG.values()) {
    arr.sort(
      (a, b) => a.sort_order - b.sort_order || a.variant.localeCompare(b.variant)
    );
  }

  const landingLGIds = new Set(landingSegments.map((s) => s.letter_group_id));
  const items: MiddleItem[] = [];
  const anchored = new Set<string>();
  let maxSort = -1;
  for (const b of blocks) {
    maxSort = Math.max(maxSort, b.sort_order);
    if (b.kind === "generic") {
      items.push({
        kind: "generic",
        dragId: b.id,
        sortOrder: b.sort_order,
        block: b,
      });
    } else if (b.kind === "letter_group" && b.letter_group_id) {
      if (!landingLGIds.has(b.letter_group_id)) continue; // stale anchor
      const lg = lgById.get(b.letter_group_id);
      if (!lg) continue;
      anchored.add(b.letter_group_id);
      items.push({
        kind: "letter_group",
        dragId: b.id,
        sortOrder: b.sort_order,
        anchorId: b.id,
        letterGroup: lg,
        storyline: storylinesById.get(lg.storyline_id),
        segments: segmentsByLG.get(lg.id) ?? [],
      });
    }
  }
  const unanchored = [...landingLGIds]
    .filter((id) => !anchored.has(id))
    .map((id) => lgById.get(id))
    .filter((g): g is LetterGroup => Boolean(g))
    .sort(
      (a, b) =>
        (reportGroupByLG.get(a.id)?.display_order ?? 0) -
          (reportGroupByLG.get(b.id)?.display_order ?? 0) ||
        a.sequence - b.sequence
    );
  unanchored.forEach((lg, i) => {
    items.push({
      kind: "letter_group",
      dragId: `lg:${lg.id}`,
      sortOrder: maxSort + 1 + i,
      anchorId: null,
      letterGroup: lg,
      storyline: storylinesById.get(lg.storyline_id),
      segments: segmentsByLG.get(lg.id) ?? [],
    });
  });
  items.sort((a, b) => a.sortOrder - b.sortOrder);
  return items;
}
