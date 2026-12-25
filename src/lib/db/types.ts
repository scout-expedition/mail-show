import type {
  AddressType,
  CitizenType,
  ContentRefType,
  DayOfWeek,
  DayReportBlockKind,
  EndingBlockType,
  EndingChipOperator,
  EndingDocumentKind,
  EndingVariableKind,
  IconType,
  Phase,
  RuleMatchMode,
  RuleOperator,
  RuleReferenceType,
  RuleTarget,
  RuleTargetSlice,
} from "@/lib/db/enums";

/** Minimal hand-maintained types for rows we commonly read.
 * (We could replace this with supabase-generated types later.) */

export interface Nation {
  id: string;
  name: string;
  abbreviation: string | null;
  color_hex: string;
  sort_order: number;
  icon_type: IconType;
  icon_value: string | null;
}

export interface City {
  id: string;
  name: string;
  code: string;
  nation_id: string;
}

export interface Citizen {
  id: string;
  type: CitizenType;
  first_name: string;
  last_name: string;
  middle_name: string | null;
  honorific: string | null;
  title: string | null;
  suffix: string | null;
  /** null / "" = "First & Last" (default). See NAME_DISPLAY_FORMATS. */
  name_display_format: string | null;
  address_line: string | null;
  citizen_id: string | null;
  nation_id: string | null;
  city_id: string | null;
  notes: string | null;
}

export interface Day {
  id: string;
  number: number;
  identifier: string;
  name: string | null;
  notes: string | null;
  until_qup: number | null;
  month: number | null;
  day_of_month: number | null;
  year: number | null;
  day_of_week: DayOfWeek | null;
  sort_phase_length_seconds: number | null;
  inspection_phase_length_seconds: number | null;
  base_report: string | null;
  report_sign_off: string | null;
  end_of_day_sign_off: string | null;
}

export interface Storyline {
  id: string;
  name: string;
  abbreviation: string;
  notes: string | null;
  icon_type: IconType;
  icon_value: string | null;
  color_hex: string;
  sort_order: number;
  updated_at: string;
  updated_by: string | null;
}

export interface LetterGroup {
  id: string;
  storyline_id: string;
  name: string;
  notes: string | null;
  sequence: number;
  sort_order: number;
  delivery_day_id: string | null;
  updated_at: string;
  updated_by: string | null;
}

export interface ReportGroup {
  id: string;
  letter_group_id: string;
  name: string;
  notes: string | null;
  display_order: number;
}

export interface InspectionLetter {
  id: string;
  letter_group_id: string;
  variant: string | null;
  piece: number | null;
  sort_order: number;
  delivery_day_override_id: string | null;
  delivery_day_offset: number | null;
  summary: string | null;
  content: string | null;
  sender_citizen_id: string | null;
  receiver_citizen_id: string | null;
  notes: string | null;
  fallback_mirror_action_id: string | null;
  updated_at: string;
  updated_by: string | null;
}

export interface InspectionLetterView extends InspectionLetter {
  effective_day_id: string | null;
  storyline_abbreviation: string;
  group_sequence: number;
  storyline_id: string;
  content_id: string;
}

export interface ActionTemplate {
  id: string;
  name: string;
  icon_type: IconType;
  icon_value: string | null;
  color_hex: string;
  sort_order: number;
  group_id: string | null;
}

export interface ActionTemplateGroup {
  id: string;
  name: string | null;
  sort_order: number;
}

export interface ActionRow {
  id: string;
  inspection_letter_id: string;
  action_template_id: string | null;
  report_segment_id: string | null;
  next_letter_id: string | null;
  impact_world_status: number;
  impact_demerits: number;
  impact_proletariat: number;
  impact_gentry: number;
  impact_epicenter: number;
  impact_folos: number;
  impact_emberlyn: number;
  impact_spokgrad: number;
  impact_pelico: number;
  sort_order: number;
  updated_at: string;
  updated_by: string | null;
}

export interface ReportSegment {
  id: string;
  report_group_id: string;
  variant: string;
  summary: string | null;
  content: string | null;
  delivery_day_override_id: string | null;
  delivery_day_offset: number | null;
  sort_order: number;
  updated_at: string;
  updated_by: string | null;
}

export interface ReportSegmentView extends ReportSegment {
  letter_group_id: string;
  storyline_id: string;
  storyline_abbreviation: string;
  group_sequence: number;
  report_id: string;
  effective_day_id: string | null;
}

export interface DayReportBlock {
  id: string;
  day_id: string;
  kind: DayReportBlockKind;
  letter_group_id: string | null;
  variant: string | null;
  content: string | null;
  summary: string | null;
  sort_order: number;
  updated_at: string;
  updated_by: string | null;
}

export interface DayReportBlockView extends DayReportBlock {
  day_number: number;
  /** R-D{day number}/{variant} for generic blocks; null for letter_group anchors. */
  report_id: string | null;
}

export interface SortingLetter {
  id: string;
  day_id: string;
  sort_id: number;
  storage_location: string | null;
  stamp_valid: boolean;
  recipient_type: AddressType;
  recipient_citizen_id: string | null;
  recipient_name: string | null;
  recipient_citizen_number: string | null;
  recipient_city_id: string | null;
  recipient_city_name: string | null;
  recipient_city_code: string | null;
  recipient_nation_id: string | null;
  sender_type: AddressType;
  sender_citizen_id: string | null;
  sender_name: string | null;
  sender_citizen_number: string | null;
  sender_city_id: string | null;
  sender_city_name: string | null;
  sender_city_code: string | null;
  sender_nation_id: string | null;
  notes: string | null;
}

export interface SortingLetterView extends SortingLetter {
  day_number: number;
  content_id: string;
}

export interface PhysicalLetter {
  id: string;
  letter_id: number;
  rfid_payload: string;
  content_ref_type: ContentRefType;
  content_ref_id: string;
  storage_location: string | null;
  notes: string | null;
}

export interface SortingRule {
  id: string;
  letter: string;
  storage_location: string | null;
  summary: string | null;
  notes: string | null;
  color_hex: string | null;
  day_implemented_id: string | null;
  day_cancelled_id: string | null;
  destination_slot: number | null;
  /** When true the rule routes to Reporting; mutually exclusive with destination_slot. */
  routes_to_reporting: boolean;
  match_mode: RuleMatchMode;
  sort_order: number;
  updated_at: string;
  updated_by: string | null;
}

export interface SortingRuleCondition {
  id: string;
  rule_id: string;
  position: number;
  target: RuleTarget;
  target_slice: RuleTargetSlice;
  operator: RuleOperator;
  reference_value: string | null;
  reference_type: RuleReferenceType;
}

export interface Playthrough {
  id: string;
  name: string;
  notes: string | null;
  current_day_id: string | null;
  current_phase: Phase;
  is_active: boolean;
  /** Server-time-authoritative game clock (set on startPlaythrough). */
  started_at: string | null;
  paused_at: string | null;
  total_paused_ms: number;
  /** Server-time-authoritative phase clock; reset on every advancePhase. */
  phase_started_at: string | null;
  phase_paused_at: string | null;
  phase_total_paused_ms: number;
  /** Per-playthrough override of the day's sort/inspect length (current phase only). */
  phase_allotted_override_ms: number | null;
  /** Drives forward-button visibility — set when the player advances past it. */
  furthest_day_id: string | null;
  furthest_phase: Phase | null;
  started: boolean;
  ended: boolean;
  /** Resolved framework row at game end. Must satisfy kind='framework' (trigger-enforced). */
  ending_document_id: string | null;
}

export interface PlaythroughActionChoice {
  id: string;
  playthrough_id: string;
  inspection_letter_id: string;
  chosen_action_id: string;
  /** Set true by the advance-phase RPC when a NULL choice was filled in
   *  from the letter's `fallback_mirror_action_id`. */
  applied_via_fallback: boolean;
}

export interface PlaythroughPhaseLog {
  id: string;
  playthrough_id: string;
  day_id: string;
  phase: Phase;
  entered_at: string;
  exited_at: string | null;
  elapsed_ms: number | null;
  allotted_ms: number | null;
  overtime_ms: number | null;
  superseded_at: string | null;
  version: number;
}

/** One filed sorting letter in the play-mode mini-game. Stores only the
 *  player's pick — the correct destination is derived by re-running the rule
 *  evaluator (see `src/lib/playthrough/sorting-grade.ts`). `graded_correct` is
 *  frozen when the run advances past the day's sorting phase so later rule
 *  edits can't rewrite an old run's score. */
export interface PlaythroughSortingAnswer {
  id: string;
  playthrough_id: string;
  sorting_letter_id: string;
  chosen_slot: number | null;
  chose_reporting: boolean;
  answered_at: string;
  answered_by: string | null;
  graded_correct: boolean | null;
  graded_at: string | null;
}

/** A ticked prep-window item. Presence of the row means checked; unchecking
 *  deletes it. `item_id` points at either a sorting letter or an inspection
 *  letter, per `item_type`. */
export interface PlaythroughPrepCheck {
  id: string;
  playthrough_id: string;
  item_type: "sorting_letter" | "inspection_letter";
  item_id: string;
  checked_at: string;
  checked_by: string | null;
}

export interface PlaythroughPhaseTimerAdjustment {
  id: string;
  playthrough_id: string;
  day_id: string;
  phase: Phase;
  delta_ms: number;
  applied_at: string;
  applied_by: string | null;
}

export interface PlaythroughActionChoiceHistory {
  id: string;
  playthrough_id: string;
  inspection_letter_id: string;
  chosen_action_id: string | null;
  set_at: string;
  unset_at: string;
  set_by: string | null;
  was_fallback: boolean;
}

export interface PlaythroughReportSegmentFired {
  id: string;
  playthrough_id: string;
  day_id: string;
  report_segment_id: string;
  fired_at: string;
}

export interface PlaythroughReferenceSettings {
  id: string;
  map_image_url: string | null;
  updated_at: string;
}

/** Per-playthrough view of letters delivered on the current day —
 *  scheduled (effective_day_id matches) plus branches walked from
 *  prior-day chosen actions' `next_letter_id`. Queries always filter
 *  `where playthrough_id = $1`. */
export interface PlaythroughDeliveredLetter extends InspectionLetterView {
  playthrough_id: string;
}

export interface PlaythroughVariables {
  playthrough_id: string;
  world_status: number;
  demerits: number;
  proletariat: number;
  gentry: number;
  epicenter: number;
  folos: number;
  emberlyn: number;
  spokgrad: number;
  pelico: number;
  combined_national: number;
}

export interface EndingVariable {
  id: string;
  name: string;
  default_value_id: string | null;
  sort_order: number;
  kind: EndingVariableKind;
  number_ref: string | null;
  aggregate_ref: string | null;
  /** Set when kind === 'smart_ref'. FK to the paired
   *  ending_documents row of kind='smart_variable' that holds the
   *  variable's condition tree. */
  smart_variable_doc_id: string | null;
  color_index: number;
  /** User-set color override; null falls back to `paletteColor(color_index)`. */
  color_hex: string | null;
  /** Folder this variable lives in (null = root). Folders are an
   *  organizational layer for the "All" list view; the "By Ending" view
   *  ignores folder membership. */
  folder_id: string | null;
  created_at: string;
}

export interface EndingVariableValue {
  id: string;
  variable_id: string;
  value: string;
  sort_order: number;
}

export interface EndingVariableFolder {
  id: string;
  name: string;
  /** Self-FK for nestable folders (null = root). DB enforces no cycles
   *  via a trigger; the server action enforces non-destructive reparent
   *  on delete. */
  parent_folder_id: string | null;
  sort_order: number;
  /** Partitions folders into two namespaces:
   *  - 'variable' is owned by /endings/variables (default for legacy rows).
   *  - 'smart_variable' is owned by /endings/smart-variables.
   *  Pages filter server-side; DB triggers reject cross-scope parenting
   *  and cross-scope variable->folder assignment. */
  scope: "variable" | "smart_variable";
  created_at: string;
  updated_at: string;
}

/**
 * Unified document row introduced in 0022. A `framework`-kind document
 * carries the user-facing `name` (and `sort_order`) — that's the row a
 * Framework-tab consumer renders. Logic-kind documents are anonymous
 * singletons; one row per non-framework kind.
 */
export interface EndingDocument {
  id: string;
  kind: EndingDocumentKind;
  name: string | null;
  sort_order: number;
}

/**
 * Block in the unified tree. block_type is one of `text` | `condition` |
 * `result`. Exactly one of `text` / `result_value` is set per leaf block;
 * condition blocks have neither.
 */
export interface EndingBlock {
  id: string;
  document_id: string;
  parent_block_id: string | null;
  parent_row_id: string | null;
  block_type: EndingBlockType;
  text: string | null;
  result_value: string | null;
  summary: string | null;
  sort_order: number;
}

/**
 * Pre-0022 framework row. Retained so the Frameworks workspace keeps
 * compiling until step 2 of `docs/plans/active/endings-logic-v2-plan.md` switches
 * those callers to `EndingDocument`. New code should use `EndingDocument`.
 */
export interface EndingFramework {
  id: string;
  name: string;
  sort_order: number;
}

/**
 * Pre-0022 framework block row. Retained alongside `EndingBlock` for the
 * same step-2 transition reason as `EndingFramework`. New code should
 * use `EndingBlock`.
 */
export interface EndingFrameworkBlock {
  id: string;
  framework_id: string;
  parent_block_id: string | null;
  parent_row_id: string | null;
  block_type: "text" | "condition";
  text: string;
  sort_order: number;
}

export interface EndingConditionRow {
  id: string;
  condition_block_id: string;
  sort_order: number;
}

export interface EndingConditionBlockVariable {
  id: string;
  condition_block_id: string;
  variable_id: string;
  sort_order: number;
}

export interface EndingConditionRowChip {
  id: string;
  row_id: string;
  variable_id: string;
  operator: EndingChipOperator;
  text_value_id: string | null;
  number_value: number | null;
  aggregate_value: string | null;
  sort_order: number;
}

export interface EndingLogicRule {
  id: string;
  framework_id: string;
  sort_order: number;
}

export interface EndingLogicRuleCondition {
  id: string;
  rule_id: string;
  variable_id: string;
  value_id: string;
}

export interface InspectionActionEndingAssignment {
  id: string;
  action_id: string;
  variable_id: string;
  /** Nullable since migration 0033: an action can be assigned a variable
   *  without yet picking a value (the value picker stays open in the UI). */
  value_id: string | null;
}

export interface UserHomeTiles {
  user_id: string;
  tile_hrefs: string[];
  updated_at: string;
}
