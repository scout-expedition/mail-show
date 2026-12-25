import { notFound } from "next/navigation";
import { profileFromMetadata } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildMiddleItems } from "@/app/(authed)/top-of-day/morning-reports/_lib/build-middle-items";
import { evaluatePlaythroughEnding } from "@/lib/playthrough/ending-inputs";
import { activeRulesForDay } from "@/lib/playthrough/sorting-rules";
import {
  gradeSortingAnswers,
  scoreSortingDay,
} from "@/lib/playthrough/sorting-grade";
import type {
  ActionRow,
  ActionTemplate,
  Day,
  DayReportBlockView,
  InspectionLetterView,
  LetterGroup,
  Nation,
  PlaythroughPrepCheck,
  PlaythroughSortingAnswer,
  SortingLetterView,
  Playthrough,
  PlaythroughActionChoice,
  PlaythroughDeliveredLetter,
  PlaythroughPhaseLog,
  PlaythroughVariables,
  ReportGroup,
  ReportSegmentView,
  SortingRule,
  SortingRuleCondition,
  Storyline,
} from "@/lib/db/types";
import { PlayModeShell } from "./_components/play-mode-shell";
import type { DeliveredLetterWithFallback } from "./_components/phase-inspection";

export default async function PlaythroughDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const [{ data: pData }, { data: me }] = await Promise.all([
    supabase.from("playthroughs").select("*").eq("id", id).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  if (!pData) notFound();
  const playthrough = pData as Playthrough;

  // One wave, deliberately. Each round-trip to the remote Supabase costs
  // ~160 ms from a dev machine, so the route's latency tracks the number of
  // *sequential* waves far more than the payload — `actions` is 40 rows and
  // `action_templates` 7 today, and scoping them behind a second wave keyed on
  // the delivered-letter ids measured strictly worse than reading them whole.
  //
  // ponytail: revisit when `actions` reaches the thousands — the fix then is a
  // view or RPC returning delivered letters joined to their actions in one
  // call, NOT a second wave.
  //
  // Loading is unconditional rather than per-phase: back/forward navigation
  // renders historical phases, the reference panel shows sorting rules from any
  // phase, and the final log reads every phase at once, so gating by
  // `current_phase` would starve those surfaces.
  const [
    { data: dayData },
    { data: varsData },
    { data: refData },
    { data: rulesData },
    { data: conditionsData },
    { data: deliveredData },
    { data: actionsData },
    { data: templatesData },
    { data: storylinesData },
    { data: choicesData },
    { data: allDaysData },
    { data: phaseLogsData },
    { data: nationsData },
    { data: sortingLettersData },
    { data: sortingAnswersData },
    { data: prepChecksData },
    { data: dayBlocksData },
    { data: reportSegmentsData },
    { data: letterGroupsData },
    { data: reportGroupsData },
    { data: inspectionLettersData },
  ] = await Promise.all([
    playthrough.current_day_id
      ? supabase
          .from("days")
          .select("*")
          .eq("id", playthrough.current_day_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("playthrough_variables")
      .select("*")
      .eq("playthrough_id", id)
      .maybeSingle(),
    supabase
      .from("playthrough_reference_settings")
      .select("map_image_url")
      .limit(1)
      .maybeSingle(),
    supabase.from("sorting_rules").select("*").order("sort_order"),
    supabase.from("sorting_rule_conditions").select("*").order("position"),
    supabase
      .from("playthrough_delivered_letters_view")
      .select("*")
      .eq("playthrough_id", id)
      .order("storyline_abbreviation")
      .order("group_sequence"),
    supabase.from("actions").select("*").order("sort_order"),
    supabase.from("action_templates").select("*"),
    supabase.from("storylines").select("*").order("sort_order"),
    supabase
      .from("playthrough_action_choices")
      .select("*")
      .eq("playthrough_id", id),
    supabase.from("days").select("*").order("number"),
    supabase
      .from("playthrough_phase_log")
      .select("*")
      .eq("playthrough_id", id)
      .is("superseded_at", null)
      .order("entered_at"),
    supabase.from("nations").select("*").order("sort_order"),
    supabase.from("sorting_letters_view").select("*").order("sort_id"),
    supabase
      .from("playthrough_sorting_answers")
      .select("*")
      .eq("playthrough_id", id),
    supabase
      .from("playthrough_prep_checks")
      .select("*")
      .eq("playthrough_id", id),
    playthrough.current_day_id
      ? supabase
          .from("day_report_blocks_view")
          .select("*")
          .eq("day_id", playthrough.current_day_id)
          .order("sort_order")
      : Promise.resolve({ data: [] }),
    playthrough.current_day_id
      ? supabase
          .from("report_segments_view")
          .select("*")
          .eq("effective_day_id", playthrough.current_day_id)
          .order("sort_order")
      : Promise.resolve({ data: [] }),
    supabase.from("letter_groups").select("*"),
    supabase.from("report_groups").select("*").order("display_order"),
    // The delivered view only schedules the current day, so the prep window
    // reads the next day's letters from here.
    supabase
      .from("inspection_letters_view")
      .select("id, content_id, summary, effective_day_id")
      .order("storyline_abbreviation")
      .order("group_sequence")
      .order("content_id"),
  ]);

  const currentDay = (dayData as Day | null) ?? null;
  const vars = (varsData as PlaythroughVariables | null) ?? null;
  const mapImageUrl = (refData?.map_image_url as string | null) ?? null;
  const allDays = (allDaysData ?? []) as Day[];
  const nations = (nationsData ?? []) as Nation[];
  const allSortingLetters = (sortingLettersData ?? []) as SortingLetterView[];
  const sortingAnswers = (sortingAnswersData ?? []) as PlaythroughSortingAnswer[];
  const prepChecks = (prepChecksData ?? []) as PlaythroughPrepCheck[];
  const phaseLogs = (phaseLogsData ?? []) as PlaythroughPhaseLog[];

  // ---- Sorting phase data: filter rules active for the current day ----
  // `allDays` already carries every day number, so the active-rule window is
  // resolved in memory instead of a second round-trip.
  const allRules = (rulesData ?? []) as SortingRule[];
  const allConditions = (conditionsData ?? []) as SortingRuleCondition[];
  const activeRules = activeRulesForDay(allRules, currentDay, allDays);
  const conditionsByRule: Record<string, SortingRuleCondition[]> = {};
  for (const c of allConditions) {
    (conditionsByRule[c.rule_id] ??= []).push(c);
  }

  // ---- Inspection phase data: enrich delivered letters with fallback info ----
  const delivered = (deliveredData ?? []) as PlaythroughDeliveredLetter[];
  const templates = (templatesData ?? []) as ActionTemplate[];
  const storylines = (storylinesData ?? []) as Storyline[];
  const topOfDayItems = playthrough.current_day_id
    ? buildMiddleItems({
        dayId: playthrough.current_day_id,
        blocks: (dayBlocksData ?? []) as DayReportBlockView[],
        segments: (reportSegmentsData ?? []) as ReportSegmentView[],
        letterGroups: (letterGroupsData ?? []) as LetterGroup[],
        reportGroups: (reportGroupsData ?? []) as ReportGroup[],
        storylines,
      })
    : [];
  const choices = (choicesData ?? []) as PlaythroughActionChoice[];

  const allActions = (actionsData ?? []) as ActionRow[];
  const actionsById = new Map(allActions.map((a) => [a.id, a]));


  const templatesById = new Map(templates.map((t) => [t.id, t]));
  const actionsByLetter: Record<string, ActionRow[]> = {};
  for (const a of allActions) {
    (actionsByLetter[a.inspection_letter_id] ??= []).push(a);
  }
  const chosenActionByLetter: Record<string, string> = {};
  for (const c of choices) {
    chosenActionByLetter[c.inspection_letter_id] = c.chosen_action_id;
  }
  const letters: DeliveredLetterWithFallback[] = delivered.map((l) => {
    const fallbackId = l.fallback_mirror_action_id;
    const fallbackAction = fallbackId
      ? allActions.find((a) => a.id === fallbackId)
      : null;
    const fallbackTpl =
      fallbackAction?.action_template_id != null
        ? (templatesById.get(fallbackAction.action_template_id) ?? null)
        : null;
    return {
      ...l,
      fallback_action_name: fallbackTpl?.name ?? null,
      fallback_action_color_hex: fallbackTpl?.color_hex ?? null,
      fallback_action_icon_type: fallbackTpl?.icon_type ?? null,
      fallback_action_icon_value: fallbackTpl?.icon_value ?? null,
    };
  });

  // The current day's inspection choices, resolved to their actions — the
  // End of Day screen shows this round's delta beside the running total.
  // No extra query: both sides are already loaded.
  const currentDayLetterIds = new Set(
    delivered
      .filter((l) => l.effective_day_id === currentDay?.id)
      .map((l) => l.id)
  );
  const dayActions = choices
    .filter((c) => currentDayLetterIds.has(c.inspection_letter_id))
    .map((c) => actionsById.get(c.chosen_action_id))
    .filter((a): a is ActionRow => a != null);

  // ---- Sorting mini-game + prep window ----
  const currentDaySortingLetters = currentDay
    ? allSortingLetters.filter((l) => l.day_id === currentDay.id)
    : [];
  const answeredLetterIds = new Set(
    sortingAnswers.map((a) => a.sorting_letter_id)
  );

  // The prep window looks one day ahead. Its inspection list is only
  // trustworthy once the *previous* day's inspection has exited — that is when
  // advance_phase writes the fallback choices that decide which branch letters
  // are delivered — so before then it says so instead of showing a list that is
  // about to change.
  const nextDay = currentDay
    ? (allDays.find((d) => d.number === currentDay.number + 1) ?? null)
    : null;
  const nextDaySortingLetters = nextDay
    ? allSortingLetters.filter((l) => l.day_id === nextDay.id)
    : [];
  const inspectionLetters = (inspectionLettersData ?? []) as Pick<
    InspectionLetterView,
    "id" | "content_id" | "summary" | "effective_day_id"
  >[];
  const nextDayInspectionLetters = nextDay
    ? inspectionLetters.filter((l) => l.effective_day_id === nextDay.id)
    : [];
  const currentDayInspectionLetterIds = delivered
    .filter((l) => l.effective_day_id === currentDay?.id)
    .map((l) => l.id);
  const inspectionPendingChoices =
    currentDayInspectionLetterIds.length > 0 &&
    currentDayInspectionLetterIds.some((lid) => !chosenActionByLetter[lid]);

  // End of Day reveals the day's sorting result. A frozen verdict
  // (`graded_correct`, written when the run left the sorting phase) wins over
  // a live grade, so editing a rule later can't rewrite a finished day.
  const dayNumberById = new Map(allDays.map((d) => [d.id, d.number]));
  const nationNameById = new Map(nations.map((n) => [n.id, n.name]));
  const currentDayAnswers = sortingAnswers.filter((a) =>
    currentDaySortingLetters.some((l) => l.id === a.sorting_letter_id)
  );
  const liveGrades = gradeSortingAnswers(
    currentDaySortingLetters,
    currentDayAnswers.map((a) => ({
      sortingLetterId: a.sorting_letter_id,
      chosenSlot: a.chosen_slot,
      choseReporting: a.chose_reporting,
    })),
    activeRules,
    conditionsByRule,
    dayNumberById,
    nationNameById
  );
  const frozenByLetter = new Map(
    currentDayAnswers
      .filter((a) => a.graded_correct !== null)
      .map((a) => [a.sorting_letter_id, a.graded_correct as boolean])
  );
  const letterById = new Map(currentDaySortingLetters.map((l) => [l.id, l]));
  const score = scoreSortingDay(liveGrades.grades, frozenByLetter);
  const sortingAccuracy = score && {
    ...score,
    misses: score.misses.map((g) => ({
      contentId: letterById.get(g.sortingLetterId)?.content_id ?? "—",
      expected: describeDestination(g.expected),
      actual: describeDestination(g.actual),
    })),
  };

  const user = me.user;
  const profile = user ? profileFromMetadata(user.user_metadata) : null;

  // --- Ending data: evaluated server-side when the playthrough has ended ---
  let endingData: {
    frameworkName: string | null;
    paragraphs: string[];
    choices: PlaythroughActionChoice[];
    actions: ActionRow[];
    templates: ActionTemplate[];
    firedSegments: { report_segment_id: string; day_id: string; summary: string | null; report_id: string | null }[];
  } | null = null;

  if (playthrough.ended) {
    const endingResult = vars
      ? await evaluatePlaythroughEnding(
          supabase,
          vars,
          playthrough.ending_document_id
        )
      : { frameworkDocId: null, frameworkName: null, paragraphs: [] };

    // Load fired segments joined with report_segments_view for summary + report_id.
    const { data: firedRaw } = await supabase
      .from("playthrough_report_segments_fired")
      .select("report_segment_id, day_id")
      .eq("playthrough_id", id);

    const firedSegmentIds = (firedRaw ?? []).map((f) => f.report_segment_id as string);
    const { data: segViews } =
      firedSegmentIds.length > 0
        ? await supabase
            .from("report_segments_view")
            .select("id, summary, report_id")
            .in("id", firedSegmentIds)
        : { data: [] };

    const segViewById = new Map(
      (segViews ?? []).map((s) => [s.id as string, s as ReportSegmentView])
    );

    const firedSegments = (firedRaw ?? []).map((f) => {
      const sv = segViewById.get(f.report_segment_id as string);
      return {
        report_segment_id: f.report_segment_id as string,
        day_id: f.day_id as string,
        summary: (sv?.summary as string | null) ?? null,
        report_id: (sv?.report_id as string | null) ?? null,
      };
    });

    endingData = {
      frameworkName: endingResult.frameworkName,
      paragraphs: endingResult.paragraphs,
      choices,
      actions: allActions,
      templates,
      firedSegments,
    };
  }

  return (
    <PlayModeShell
      playthrough={playthrough}
      currentDay={currentDay}
      vars={vars}
      mapImageUrl={mapImageUrl}
      days={allDays}
      phaseLogs={phaseLogs}
      sortingPhaseData={{ rules: activeRules, conditionsByRule }}
      inspectionPhaseData={{
        letters,
        actionsByLetter,
        templates,
        storylines,
        chosenActionByLetter,
      }}
      topOfDayData={{
        items: topOfDayItems,
        actions: allActions,
        templates,
        chosenActionByLetter,
      }}
      endingData={endingData}
      nations={nations}
      dayActions={dayActions}
      sortingGameData={{
        letters: currentDaySortingLetters,
        answeredLetterIds,
      }}
      sortingAccuracy={sortingAccuracy}
      prepData={{
        nextDayLabel: nextDay?.identifier ?? null,
        sortingItems: nextDaySortingLetters.map((l) => ({
          id: l.id,
          contentId: l.content_id,
          line: [l.recipient_name, l.recipient_city_code]
            .filter(Boolean)
            .join(" · "),
        })),
        inspectionItems: nextDayInspectionLetters.map((l) => ({
          id: l.id,
          contentId: l.content_id,
          line: l.summary ?? "",
        })),
        checkedItems: new Set(prepChecks.map((c) => c.item_id)),
        inspectionPendingChoices,
      }}
      currentUserId={user?.id}
      currentEmail={user?.email ?? undefined}
      currentProfile={
        profile
          ? {
              displayName: profile.display_name,
              avatarIconType: profile.avatar_icon_type,
              avatarIconValue: profile.avatar_icon_value,
              avatarColorHex: profile.avatar_color_hex,
            }
          : null
      }
    />
  );
}


/** Render a sorting destination the way the mail-slot grid labels it. */
function describeDestination(
  destination: { slot: number | null; reporting: boolean } | null
): string {
  if (!destination) return "nothing";
  if (destination.reporting) return "Reporting";
  return destination.slot != null ? `slot ${destination.slot}` : "nowhere";
}
