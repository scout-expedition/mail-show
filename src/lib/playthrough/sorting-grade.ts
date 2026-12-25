import { evaluateRule, type RuleContext } from "@/lib/rules/evaluate";
import type {
  SortingLetterView,
  SortingRule,
  SortingRuleCondition,
} from "@/lib/db/types";

/**
 * Grading for the sorting mini-game.
 *
 * The correct destination is *derived* by running the same pure rule evaluator
 * the planner uses, so a rule and its grading can never drift apart. Nothing
 * about the expected answer is stored: the caller freezes the verdict at End of
 * Day (see the plan) so later rule edits don't rewrite an old run's score.
 *
 * Precedence, matching what the sorting phase tells the player ("most recently
 * implemented rule takes precedence on conflict"): among the rules that match a
 * letter, the one implemented on the highest day number wins; ties break on the
 * higher `sort_order`.
 */

export type SortOutcome =
  | "correct"
  | "wrong_slot"
  | "no_destination"
  | "no_rule_matched"
  | "unanswered";

export interface SortDestination {
  slot: number | null;
  reporting: boolean;
}

export interface SortAnswer {
  sortingLetterId: string;
  chosenSlot: number | null;
  choseReporting: boolean;
}

export interface SortGrade {
  sortingLetterId: string;
  outcome: SortOutcome;
  /** The rule that decided the expected destination, when one matched. */
  matchedRuleId: string | null;
  expected: SortDestination | null;
  actual: SortDestination | null;
}

/**
 * Build the evaluator context for a sorting letter.
 *
 * `nationNameById` resolves the letter's nation FKs to the names rules compare
 * against — the sorting-letter row carries only `*_nation_id`, so without the
 * map every nation-targeting condition would silently evaluate against null.
 */
export function ruleContextForLetter(
  letter: SortingLetterView,
  nationNameById: Map<string, string> = new Map(),
  dayOfWeek: string | null = null
): RuleContext {
  const [recipientFirst = null, ...recipientRest] = (letter.recipient_name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const [senderFirst = null, ...senderRest] = (letter.sender_name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // A trailing token is the surname; anything between first and last is middle.
  const recipientLast = recipientRest.length > 0 ? recipientRest[recipientRest.length - 1] : null;
  const recipientMiddle = recipientRest.length > 1 ? recipientRest.slice(0, -1).join(" ") : null;
  const senderLast = senderRest.length > 0 ? senderRest[senderRest.length - 1] : null;
  const senderMiddle = senderRest.length > 1 ? senderRest.slice(0, -1).join(" ") : null;

  return {
    sender_name: letter.sender_name,
    sender_first_name: senderFirst,
    sender_middle_name: senderMiddle,
    sender_last_name: senderLast,
    sender_citizen_id: letter.sender_citizen_number,
    sender_city_name: letter.sender_city_name,
    sender_city_code: letter.sender_city_code,
    sender_nation: letter.sender_nation_id
      ? (nationNameById.get(letter.sender_nation_id) ?? null)
      : null,
    recipient_name: letter.recipient_name,
    recipient_first_name: recipientFirst,
    recipient_middle_name: recipientMiddle,
    recipient_last_name: recipientLast,
    recipient_citizen_id: letter.recipient_citizen_number,
    recipient_city_name: letter.recipient_city_name,
    recipient_city_code: letter.recipient_city_code,
    recipient_nation: letter.recipient_nation_id
      ? (nationNameById.get(letter.recipient_nation_id) ?? null)
      : null,
    stamp_valid: letter.stamp_valid,
    current_day_of_week: dayOfWeek,
  };
}

/**
 * The rule that decides a letter's destination, or null when none match.
 *
 * `activeRules` must already be filtered to the day in question (see
 * `activeRulesForDay`) — a draft or cancelled rule never decides anything.
 * `dayNumberById` resolves each rule's implemented day for the precedence sort.
 */
export function decidingRule(
  letter: SortingLetterView,
  activeRules: SortingRule[],
  conditionsByRule: Record<string, SortingRuleCondition[]>,
  dayNumberById: Map<string, number>,
  nationNameById: Map<string, string> = new Map(),
  ctx = ruleContextForLetter(letter, nationNameById)
): SortingRule | null {
  let winner: SortingRule | null = null;
  let winnerDay = -Infinity;

  for (const rule of activeRules) {
    const conditions = conditionsByRule[rule.id] ?? [];
    // `evaluateRule([])` is false by design: a rule with no conditions is
    // incomplete authoring, not a catch-all.
    if (!evaluateRule(conditions, rule.match_mode, ctx)) continue;

    const implementedDay = rule.day_implemented_id
      ? (dayNumberById.get(rule.day_implemented_id) ?? -Infinity)
      : -Infinity;

    if (
      winner === null ||
      implementedDay > winnerDay ||
      (implementedDay === winnerDay && rule.sort_order > winner.sort_order)
    ) {
      winner = rule;
      winnerDay = implementedDay;
    }
  }

  return winner;
}

function sameDestination(a: SortDestination, b: SortDestination): boolean {
  return a.slot === b.slot && a.reporting === b.reporting;
}

/** Grade one letter against the player's answer (or lack of one). */
export function gradeSortingAnswer(
  letter: SortingLetterView,
  answer: SortAnswer | undefined,
  activeRules: SortingRule[],
  conditionsByRule: Record<string, SortingRuleCondition[]>,
  dayNumberById: Map<string, number>,
  nationNameById: Map<string, string> = new Map()
): SortGrade {
  const rule = decidingRule(
    letter,
    activeRules,
    conditionsByRule,
    dayNumberById,
    nationNameById
  );
  const actual: SortDestination | null = answer
    ? { slot: answer.chosenSlot, reporting: answer.choseReporting }
    : null;

  if (rule === null) {
    return {
      sortingLetterId: letter.id,
      outcome: "no_rule_matched",
      matchedRuleId: null,
      expected: null,
      actual,
    };
  }

  const expected: SortDestination = {
    slot: rule.destination_slot,
    reporting: rule.routes_to_reporting,
  };

  // The schema forbids setting both, but permits neither — an authored rule
  // that matches yet routes nowhere is a content gap, not a player mistake.
  if (expected.slot === null && !expected.reporting) {
    return {
      sortingLetterId: letter.id,
      outcome: "no_destination",
      matchedRuleId: rule.id,
      expected,
      actual,
    };
  }

  if (!actual) {
    return {
      sortingLetterId: letter.id,
      outcome: "unanswered",
      matchedRuleId: rule.id,
      expected,
      actual: null,
    };
  }

  return {
    sortingLetterId: letter.id,
    outcome: sameDestination(expected, actual) ? "correct" : "wrong_slot",
    matchedRuleId: rule.id,
    expected,
    actual,
  };
}

/** How many of these letters have been answered; other ids in the set are ignored. */
export function countFiledLetters(
  letters: Pick<SortingLetterView, "id">[],
  answeredLetterIds: ReadonlySet<string>
): number {
  return letters.filter((l) => answeredLetterIds.has(l.id)).length;
}

export interface SortingGradeSummary {
  grades: SortGrade[];
  /** Letters the player got right. */
  correct: number;
  /** Letters that could be scored — i.e. a rule matched and named a slot. */
  scorable: number;
}

/** Grade a day's worth of sorting letters. */
export function gradeSortingAnswers(
  letters: SortingLetterView[],
  answers: SortAnswer[],
  activeRules: SortingRule[],
  conditionsByRule: Record<string, SortingRuleCondition[]>,
  dayNumberById: Map<string, number>,
  nationNameById: Map<string, string> = new Map()
): SortingGradeSummary {
  const answerByLetter = new Map(answers.map((a) => [a.sortingLetterId, a]));
  const grades = letters.map((l) =>
    gradeSortingAnswer(
      l,
      answerByLetter.get(l.id),
      activeRules,
      conditionsByRule,
      dayNumberById,
      nationNameById
    )
  );
  return {
    grades,
    correct: grades.filter((g) => g.outcome === "correct").length,
    scorable: grades.filter(
      (g) => g.outcome === "correct" || g.outcome === "wrong_slot" || g.outcome === "unanswered"
    ).length,
  };
}

export interface SortingDayScore {
  correct: number;
  scorable: number;
  misses: SortGrade[];
}

/**
 * The End of Day result for one day. A frozen verdict wins over the live grade,
 * so editing a rule later can't rewrite a finished day. Null when no letter can
 * be scored.
 */
export function scoreSortingDay(
  grades: SortGrade[],
  frozenByLetter: ReadonlyMap<string, boolean>
): SortingDayScore | null {
  const scored = grades.filter(
    (g) =>
      g.outcome === "correct" ||
      g.outcome === "wrong_slot" ||
      g.outcome === "unanswered"
  );
  if (scored.length === 0) return null;
  const isCorrect = (g: SortGrade) =>
    frozenByLetter.get(g.sortingLetterId) ?? g.outcome === "correct";
  return {
    correct: scored.filter(isCorrect).length,
    scorable: scored.length,
    misses: scored.filter((g) => !isCorrect(g)),
  };
}
