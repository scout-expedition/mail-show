"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AppPresence } from "@/components/app-presence";
import { usePresenceUser } from "@/components/presence-user-context";
import { useBreadcrumbExtension } from "@/lib/breadcrumb-context";
import { useClaimWorkspacePeers } from "@/lib/realtime/workspace-peer-claims";
import { IconDisplay } from "@/components/icon-display";
import { CompositeActionChip } from "@/components/composite-action-chip";
import { VariableKindIcon } from "@/lib/endings/variable-kind-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { DaySelect } from "@/components/day-select";
import { filterVariables } from "@/components/variable-picker/variable-filter";
import { VariableOptionList } from "@/components/variable-picker/variable-option-list";
import {
  displayCitizenId,
  formatCitizenIdInput,
  generateRandomCitizenId,
  isValidCitizenId,
  toStorageCitizenId,
} from "@/lib/citizen-id";
import { citizenDisplayName, citizenFullName } from "@/lib/citizen-name";
import { cn } from "@/lib/utils";
import type { IconType, InspectionLetterStatus } from "@/lib/db/enums";
import {
  CITIZEN_HONORIFICS,
  CITIZEN_SUFFIXES,
  NAME_DISPLAY_FORMATS,
  NAME_DISPLAY_FORMAT_LABELS,
  INSPECTION_LETTER_STATUSES,
  INSPECTION_LETTER_STATUS_LABELS,
  INSPECTION_LETTER_STATUS_COLORS,
} from "@/lib/db/enums";
import type {
  ActionRow,
  ActionTemplate,
  ActionTemplateGroup,
  Citizen,
  City,
  Day,
  EndingVariable,
  EndingVariableValue,
  InspectionActionEndingAssignment,
  InspectionLetterView,
  LetterGroup,
  Nation,
  ReportSegmentView,
  Storyline,
} from "@/lib/db/types";
import {
  addActionFromTemplate,
  addActionsForGroup,
  addPieceToLetter,
  applyInspectionLetterPieces,
  applyInspectionLetterVariants,
  deletePieceGroup,
  duplicatePieceGroup,
  extractLetterFromPieceGroup,
  renumberPiecesSequentially,
  sortPiecesById,
  applyLetterGroupSequences,
  applyReportSegmentVariants,
  createInspectionLettersInGroup,
  createLetterGroupInStoryline,
  createLetterInNextGroup,
  createNextDayAndReportSegment,
  createNextLetterGroupAndLetter,
  createReportSegmentForGroup,
  deleteActionRow,
  deleteGroup,
  deleteInspectionLetter,
  deleteReportSegment,
  duplicateAction,
  duplicateInspectionLetter,
  duplicateReportSegment,
  patchAction,
  patchActionEndingAssignments,
  patchInspectionLetter,
  patchLetterGroup,
  patchReportSegment,
  quickCreateCitizen,
  renumberInspectionLettersSequentially,
  renumberLetterGroupsSequentially,
  renumberReportSegmentsSequentially,
  reorderInspectionLetters,
  reorderLetterGroups,
  reorderReportSegments,
  sortInspectionLettersById,
  sortInspectionLettersChronologically,
  sortLetterGroupsById,
  sortLetterGroupsChronologically,
  sortReportSegmentsById,
  sortReportSegmentsChronologically,
  updateCitizen,
} from "./actions";
import {
  groupLettersByPieceGroup,
  isInPieceGroup,
  pieceGroupContentId,
  pieceGroupKey,
} from "@/lib/piece-groups";
import {
  deleteStoryline,
  patchStoryline,
} from "../storylines/actions";
import {
  DeliveryDayPicker,
  type DeliveryOverride,
} from "./delivery-day-picker";
import { IconPickerDialog } from "@/components/icon-picker-dialog";
import { ImpactTile, NationImpactTile } from "@/components/impact-tile";
import { AvatarStack } from "@/lib/realtime/avatar-stack";
import type { PostgresChange } from "@/lib/realtime/channel";
import { FieldHighlight } from "@/lib/realtime/field-highlight";
import type {
  PresenceFocus,
  PresencePeer,
  PresenceProfile,
  PresenceSelection,
} from "@/lib/realtime/presence";
import { focusMatchesView } from "@/lib/realtime/presence";
import {
  WorkspacePresenceProvider,
  usePresenceContext,
} from "@/lib/realtime/presence-context";
import { useInstantField } from "@/lib/realtime/use-instant-field";
import { usePathname, useRouter } from "next/navigation";
import { groupSlug } from "@/lib/letter-groups";
import { useConfirm } from "@/components/confirm-dialog";
import {
  useRenumberDialog,
  type RenumberItem,
} from "@/components/renumber-dialog";
import { useToast } from "@/components/toast";
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Glasses,
  Hash,
  HelpCircle,
  MailCheck,
  MailOpen,
  Mails,
  Megaphone,
  MoreVertical,
  NotepadTextDashed,
  PencilRuler,
  Pin,
  Plus,
  Replace,
  SwatchBook,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { paletteColor } from "@/lib/endings/color-palette";
import {
  IconBolt,
  IconCircleMinus,
  IconDiamond,
  IconHammer,
  IconMailOpened,
  IconUserX,
  IconWorldBolt,
} from "@tabler/icons-react";
import { formatDistanceToNow } from "date-fns";
import { useMenuPosition } from "@/components/use-menu-position";

/**
 * Selection shape used when this workspace is embedded into another page
 * (e.g., the narrative graph) and needs to be driven by an external
 * parent. Mirrors the workspace's internal drill-down levels.
 */
export type ControlledSelection =
  | { kind: "group"; groupId: string }
  | {
      kind: "letter";
      groupId: string;
      variantKey: string;
      /**
       * Optional specific letter id within the variant. Provided when the
       * variant is a piece group and the caller wants to land on a specific
       * piece (not the lowest-piece sibling).
       */
      pieceId?: string;
    }
  | { kind: "segment"; segmentId: string }
  | {
      kind: "actions";
      groupId: string;
      variantKey: string;
      actionId?: string;
    };

/**
 * Two-half delivery pill — filled (no border), fully rounded capsule.
 * Left/right sides separated by a thin divider; renders just one half when
 * the other side is omitted (e.g. an effective-day-only fallback).
 */
function DayPill({
  left,
  right,
  className,
}: {
  left?: ReactNode;
  right: ReactNode;
  className?: string;
}) {
  const halfCls = "flex items-center justify-center px-1.5 leading-none";
  const dividerCls = "h-3 w-px bg-foreground/15";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-foreground/15 py-0.5 font-mono text-[10px] tabular-nums text-foreground/80",
        className
      )}
    >
      {left != null ? (
        <>
          <span className={halfCls}>{left}</span>
          <span className={dividerCls} aria-hidden />
        </>
      ) : null}
      <span className={halfCls}>{right}</span>
    </span>
  );
}

/** Returns the number of *slot* entries in a list of letters — piece-group
 *  siblings collapse into one slot per (group, variant). Standalone letters
 *  (piece null/0) each count as one slot. */
function countLetterSlots(
  letters: Array<{
    letter_group_id: string;
    variant: string | null;
    piece: number | null;
  }>
): number {
  const seen = new Set<string>();
  let n = 0;
  for (const l of letters) {
    if (l.piece != null && l.piece >= 1 && l.variant) {
      const key = `${l.letter_group_id}:${l.variant}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    n++;
  }
  return n;
}

/**
 * Entry-field look: a darker-than-panel fill that darkens further on
 * hover and shows a visible border on focus. The border stays
 * transparent at rest so the field blends with the panel edges.
 */
const GHOST_FIELD =
  "border-transparent bg-black/35 shadow-none hover:bg-black/50 focus:border-border focus-visible:bg-black/50 focus-visible:shadow-sm";

const CLASS_AFFINITY: Array<{
  key: keyof ActionImpacts;
  label: string;
  icon: ReactNode;
}> = [
  {
    key: "impact_proletariat",
    label: "Working",
    icon: <IconHammer size={14} aria-hidden className="text-amber-500" />,
  },
  {
    key: "impact_gentry",
    label: "Gentry",
    icon: <IconDiamond size={14} aria-hidden className="text-fuchsia-500" />,
  },
];

/** Map a nation name (case-insensitive) to its impact column. */
const NATION_IMPACT_KEYS: Record<string, keyof ActionImpacts> = {
  epicenter: "impact_epicenter",
  folos: "impact_folos",
  emberlyn: "impact_emberlyn",
  spokgrad: "impact_spokgrad",
  pelico: "impact_pelico",
};

type ActionImpacts = {
  impact_world_status: number;
  impact_demerits: number;
  impact_proletariat: number;
  impact_gentry: number;
  impact_epicenter: number;
  impact_folos: number;
  impact_emberlyn: number;
  impact_spokgrad: number;
  impact_pelico: number;
};

/** mail-x — used on the "Clear" option of the Next-letter picker. */
function MailXIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M13.5 19H5c-1.105 0-2-.895-2-2V7c0-1.105.895-2 2-2h14c1.105 0 2 .895 2 2v6" />
      <path d="M3 7l9 6 9-6" />
      <path d="M22 22l-5-5" />
      <path d="M17 22l5-5" />
    </svg>
  );
}

/** speakerphone-x — used on the "Clear" option of the Report picker. */
function SpeakerphoneXIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 8c1.657 0 3 1.343 3 3s-1.343 3-3 3" />
      <path d="M10 8v11c0 .552-.448 1-1 1h-1c-.552 0-1-.448-1-1v-5" />
      <path d="M14.506 16.088l-2.506-2.088H4c-.552 0-1-.448-1-1v-4c0-.552.448-1 1-1h8" />
      <path d="M12 8l4.524-3.77c.382-.318.949-.266 1.268.116.135.162.209.366.208.576v9.724" />
      <path d="M22 22l-5-5" />
      <path d="M17 22l5-5" />
    </svg>
  );
}

type EndingAssignmentState = {
  variable_id: string;
  /** Nullable: a peer can save an assignment with just the variable picked,
   *  before they commit to a value (matches DB schema since migration 0033). */
  value_id: string | null;
};

type ActionState = ActionImpacts & {
  id: string;
  action_template_id: string | null;
  report_segment_id: string | null;
  next_letter_id: string | null;
  ending_assignments: EndingAssignmentState[];
  updated_at: string;
  updated_by: string | null;
};

type LetterState = {
  id: string;
  piece: number | null;
  delivery_day_override_id: string | null;
  delivery_day_offset: number | null;
  summary: string | null;
  content: string | null;
  sender_citizen_id: string | null;
  receiver_citizen_id: string | null;
  notes: string | null;
  fallback_mirror_action_id: string | null;
  actions: ActionState[];
};

function toLetterState(
  l: InspectionLetterView,
  actions: ActionRow[],
  endingAssignments: InspectionActionEndingAssignment[]
): LetterState {
  return {
    id: l.id,
    piece: l.piece,
    delivery_day_override_id: l.delivery_day_override_id,
    delivery_day_offset: l.delivery_day_offset,
    summary: l.summary,
    content: l.content,
    sender_citizen_id: l.sender_citizen_id,
    receiver_citizen_id: l.receiver_citizen_id,
    notes: l.notes,
    fallback_mirror_action_id: l.fallback_mirror_action_id,
    actions: actions
      .filter((a) => a.inspection_letter_id === l.id)
      .map((a) => ({
        id: a.id,
        action_template_id: a.action_template_id,
        report_segment_id: a.report_segment_id,
        next_letter_id: a.next_letter_id,
        impact_world_status: a.impact_world_status,
        impact_demerits: a.impact_demerits,
        impact_proletariat: a.impact_proletariat,
        impact_gentry: a.impact_gentry,
        impact_epicenter: a.impact_epicenter,
        impact_folos: a.impact_folos,
        impact_emberlyn: a.impact_emberlyn,
        impact_spokgrad: a.impact_spokgrad,
        impact_pelico: a.impact_pelico,
        updated_at: a.updated_at,
        updated_by: a.updated_by,
        ending_assignments: endingAssignments
          .filter((e) => e.action_id === a.id)
          .map((e) => ({
            variable_id: e.variable_id,
            value_id: e.value_id,
          })),
      })),
  };
}

/**
 * True when the viewport is below Tailwind's `lg` breakpoint (1024px).
 * The workspace uses this to swap the slide layout from "two panels
 * side-by-side" (wide) to "one panel at a time" (narrow).
 */
function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  // Subscribes to the MediaQueryList — an external browser API. Both the
  // initial read and the change-event callback are external-system syncs.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNarrow(mq.matches);
    const handler = (e: MediaQueryListEvent) => setNarrow(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return narrow;
}

export type LettersWorkspaceProps = {
  storylines: Storyline[];
  groups: LetterGroup[];
  days: Day[];
  letters: InspectionLetterView[];
  actions: ActionRow[];
  templates: ActionTemplate[];
  templateGroups: ActionTemplateGroup[];
  heroes: Citizen[];
  allCitizenIds: string[];
  cities: City[];
  nations: Nation[];
  segments: ReportSegmentView[];
  endingVariables: EndingVariable[];
  endingValues: EndingVariableValue[];
  endingAssignments: InspectionActionEndingAssignment[];
  initialGroupId: string | null;
  initialLetterId: string | null;
  initialSegmentId: string | null;
  /**
   * Optional initial view override. Currently used to land the user on
   * the actions panel when reloading a `?actions=<slug>-<variant>` URL.
   * Requires `initialLetterId` to take effect.
   */
  initialView?: "actions" | null;
  /**
   * Optional controlled selection from a parent (e.g., the narrative
   * graph). When provided, the parent owns the URL and drives the
   * workspace's selection state via useEffect; the workspace skips its
   * internal router.replace sync. Internal selection changes bubble up
   * via onSelectionChange. When undefined, the workspace stays
   * uncontrolled and behaves exactly as on /inspection/letters.
   */
  controlledSelection?: ControlledSelection | null;
  onSelectionChange?: (sel: ControlledSelection | null) => void;
  onClose?: () => void;
  /**
   * When true, force the narrow slide layout (one panel visible at a
   * time). Defaults to tracking the viewport width.
   */
  forceNarrow?: boolean;
  /**
   * Current signed-in user — required to activate realtime presence +
   * instant-save. When either is missing (e.g. from a not-yet-updated
   * graph embed), the workspace renders without presence chrome and
   * fields fall through to their existing save-button paths.
   */
  currentUserId?: string;
  currentEmail?: string;
  /** Local user's display-name / avatar / color from `user_metadata`. Forwarded
   *  to the presence provider so peers see the user's customized identity. */
  currentProfile?: PresenceProfile | null;
  /**
   * When true, the workspace assumes its parent already wraps it in a
   * `WorkspacePresenceProvider`. Skips the internal provider wrap (which
   * would otherwise create a second channel of the same name) AND the
   * floating top-right AvatarStack that mounts in controlled mode — the
   * parent is expected to render presence chrome wherever it wants.
   */
  presenceProvided?: boolean;
};

/**
 * Thin wrapper that provides shared presence + focus state to the
 * workspace body. Read the live values via `usePresenceContext()` inside
 * any child component.
 */
/**
 * Tables the workspace subscribes to via postgres_changes. UPDATE events
 * are column-merged into local mirrors (view-derived columns preserved);
 * DELETE events drop the row and surface a toast if it's the currently-
 * selected one; INSERT events trigger a debounced `router.refresh()` so
 * the RSC layer re-derives view-mapped columns (`content_id`, `report_id`,
 * `effective_day_id`) which aren't in the raw postgres payload.
 */
const POSTGRES_TABLES = [
  "inspection_letters",
  "letter_groups",
  "actions",
  "action_templates",
  "action_template_groups",
  "report_segments",
  "storylines",
  "inspection_action_ending_assignments",
];

export function LettersWorkspace(props: LettersWorkspaceProps) {
  if (props.presenceProvided) {
    return <LettersWorkspaceInner {...props} />;
  }
  return (
    <WorkspacePresenceProvider
      channelName="letters-workspace"
      userId={props.currentUserId}
      email={props.currentEmail}
      profile={props.currentProfile}
      postgresTables={POSTGRES_TABLES}
    >
      <LettersWorkspaceInner {...props} />
    </WorkspacePresenceProvider>
  );
}

function LettersWorkspaceInner({
  storylines: storylinesProp,
  groups: allGroupsProp,
  days,
  letters: allLettersProp,
  actions: allActionsProp,
  templates,
  templateGroups,
  heroes: initialHeroes,
  allCitizenIds,
  cities,
  nations,
  segments: allSegmentsProp,
  endingVariables,
  endingValues,
  endingAssignments: endingAssignmentsProp,
  initialGroupId,
  initialLetterId,
  initialSegmentId,
  initialView,
  controlledSelection,
  onSelectionChange,
  forceNarrow,
  presenceProvided,
}: LettersWorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const presenceUser = usePresenceUser();
  const {
    peers,
    selfPeer,
    setFocus,
    setSelection,
    pingActivity,
    onPostgresChanges,
    sendBroadcast,
    subscribeBroadcast,
  } = usePresenceContext();

  // Maps row id → deleter email, populated by the broadcast handler before
  // the DELETE postgres event arrives so the toast can show attribution.
  const pendingDeletersRef = useRef<Map<string, string>>(new Map());
  const { toast, toaster } = useToast();

  // Viewport-mode flag for the slide layout — hoisted before the selection
  // broadcast effect so it can flow into PresenceSelection.narrow.
  const viewportNarrow = useIsNarrow();
  const narrow = forceNarrow ?? viewportNarrow;

  // Mirror server-provided arrays so postgres_changes events can fan out
  // to the UI without a page reload. Structural mutations still revalidate;
  // when the props change, the "adjust state during render" pattern below
  // resyncs the mirrors back to canonical truth.
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [storylines, setStorylines] = useState(storylinesProp);
  const [allGroups, setAllGroups] = useState(allGroupsProp);
  const [allLetters, setAllLetters] = useState(allLettersProp);
  const [allActions, setAllActions] = useState(allActionsProp);
  const [allSegments, setAllSegments] = useState(allSegmentsProp);
  const [endingAssignments, setEndingAssignments] = useState(
    endingAssignmentsProp
  );
  const [prevStorylinesProp, setPrevStorylinesProp] = useState(storylinesProp);
  const [prevGroupsProp, setPrevGroupsProp] = useState(allGroupsProp);
  const [prevLettersProp, setPrevLettersProp] = useState(allLettersProp);
  const [prevActionsProp, setPrevActionsProp] = useState(allActionsProp);
  const [prevSegmentsProp, setPrevSegmentsProp] = useState(allSegmentsProp);
  const [prevEndingAssignmentsProp, setPrevEndingAssignmentsProp] = useState(
    endingAssignmentsProp
  );
  if (storylinesProp !== prevStorylinesProp) {
    setPrevStorylinesProp(storylinesProp);
    setStorylines(storylinesProp);
  }
  if (allGroupsProp !== prevGroupsProp) {
    setPrevGroupsProp(allGroupsProp);
    setAllGroups(allGroupsProp);
  }
  if (allLettersProp !== prevLettersProp) {
    setPrevLettersProp(allLettersProp);
    setAllLetters(allLettersProp);
  }
  if (allActionsProp !== prevActionsProp) {
    setPrevActionsProp(allActionsProp);
    setAllActions(allActionsProp);
  }
  if (allSegmentsProp !== prevSegmentsProp) {
    setPrevSegmentsProp(allSegmentsProp);
    setAllSegments(allSegmentsProp);
  }
  if (endingAssignmentsProp !== prevEndingAssignmentsProp) {
    setPrevEndingAssignmentsProp(endingAssignmentsProp);
    setEndingAssignments(endingAssignmentsProp);
  }
  const { confirm: confirmDialog, dialog: confirmDialogEl } = useConfirm({
    scoped: true,
  });
  const { openRenumber, dialog: renumberDialogEl } = useRenumberDialog({
    scoped: true,
  });
  const { openRenumber: openPieceRenumber, dialog: pieceRenumberDialogEl } =
    useRenumberDialog({ scoped: true });
  const storylineById = useMemo(
    () => new Map(storylines.map((s) => [s.id, s])),
    [storylines]
  );

  // ── Optimistic-create state ──────────────────────────────────────────
  // Ghost rows with `__optimistic: true` are appended to the server lists
  // on click and disappear naturally on the next render after revalidation.
  //
  // letters/segments are dispatched from handleAddLetters/handleAddSegments
  // (inside this component). Letter groups and actions dispatch from their
  // respective child components (StorylineInspector / LetterActionsCard)
  // which own their own useOptimistic hooks for cleaner encapsulation.
  type OptLetter = InspectionLetterView & { __optimistic?: true };
  type OptSegment = ReportSegmentView & { __optimistic?: true };

  const [optimisticLetters, addOptimisticLetter] = useOptimistic(
    allLetters as OptLetter[],
    (prev: OptLetter[], ghost: OptLetter) => [...prev, ghost]
  );
  const [optimisticSegments, addOptimisticSegment] = useOptimistic(
    allSegments as OptSegment[],
    (prev: OptSegment[], ghost: OptSegment) => [...prev, ghost]
  );
  // ────────────────────────────────────────────────────────────────────

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    initialGroupId
  );
  const group = useMemo(
    () => allGroups.find((g) => g.id === selectedGroupId) ?? null,
    [allGroups, selectedGroupId]
  );

  const letters = useMemo(
    () => optimisticLetters.filter((l) => l.letter_group_id === selectedGroupId),
    [optimisticLetters, selectedGroupId]
  );
  const actions = useMemo(() => {
    const letterIds = new Set(letters.map((l) => l.id));
    return allActions.filter((a) => letterIds.has(a.inspection_letter_id));
  }, [allActions, letters]);

  /** Per-letter action stats for the group-panel row badges. */
  const letterActionStats = useMemo(() => {
    const m = new Map<string, { a: number; r: number; n: number }>();
    for (const action of actions) {
      const id = action.inspection_letter_id;
      const prev = m.get(id) ?? { a: 0, r: 0, n: 0 };
      m.set(id, {
        a: prev.a + 1,
        r: prev.r + (action.report_segment_id != null ? 1 : 0),
        n: prev.n + (action.next_letter_id != null ? 1 : 0),
      });
    }
    return m;
  }, [actions]);

  const segments = useMemo(
    () =>
      group
        ? optimisticSegments.filter((s) => s.letter_group_id === group.id)
        : ([] as OptSegment[]),
    [optimisticSegments, group]
  );
  const dayById = useMemo(
    () => new Map(days.map((d) => [d.id, d])),
    [days]
  );

  /**
   * Delivery pill for a letter / report row. Two halves separated by a thin
   * divider, filled (no border), fully-rounded capsule:
   *   • Absolute override → pushpin icon | day identifier
   *   • Relative offset   → "+N" / "-N"  | computed delivery day identifier
   *   • Effective day only (no group day to compare against) → solo day pill
   */
  function deliveryBadge(
    overrideId: string | null,
    effectiveId: string | null
  ): ReactNode {
    if (overrideId) {
      const d = dayById.get(overrideId);
      return (
        <DayPill
          left={<Pin size={9} aria-hidden fill="currentColor" />}
          right={d?.identifier ?? "?"}
        />
      );
    }
    const groupDay = group?.delivery_day_id
      ? dayById.get(group.delivery_day_id)
      : null;
    const eff = effectiveId ? dayById.get(effectiveId) : null;
    if (eff && groupDay) {
      const delta = eff.number - groupDay.number;
      return (
        <DayPill
          left={delta >= 0 ? `+${delta}` : `${delta}`}
          right={eff.identifier}
        />
      );
    }
    if (eff) {
      return <DayPill right={eff.identifier} />;
    }
    return null;
  }

  // The next letter group by storyline sequence. Used ONLY to choose
  // between the dropdown's "+ Letter" (create into this group) and
  // "+ Letter Group + Letter" create rows — next-letter *targets* come
  // from `nextDayLetters` (computed below from the current letter's day).
  const nextGroup = useMemo(() => {
    if (!group) return null;
    return (
      allGroups
        .filter(
          (g) => g.storyline_id === group.storyline_id && g.sequence > group.sequence
        )
        .sort((a, b) => a.sequence - b.sequence)[0] ?? null
    );
  }, [allGroups, group]);

  // ----- Group state -----
  const [groupState, setGroupState] = useState(() => ({
    storyline_id: group?.storyline_id ?? "",
    name: group?.name ?? "",
    delivery_day_id: group?.delivery_day_id ?? null,
    notes: group?.notes ?? null,
  }));
  useEffect(() => {
    if (!group) {
       
      setGroupState({
        storyline_id: "",
        name: "",
        delivery_day_id: null,
        notes: null,
      });
      return;
    }
    setGroupState({
      storyline_id: group.storyline_id,
      name: group.name,
      delivery_day_id: group.delivery_day_id,
      notes: group.notes,
    });
  }, [group]);

  function updateGroup<K extends keyof typeof groupState>(
    k: K,
    v: (typeof groupState)[K]
  ) {
    setGroupState((s) => ({ ...s, [k]: v }));
  }

  // ----- Group panel: instant-save fields -----
  // Each field commits to the server via the narrow patchLetterGroup action
  // after a 400ms debounce, and publishes the user's focus via presence.
  const groupNameField = useInstantField<string>({
    value: group?.name ?? "",
    onCommit: async (next) => {
      if (!group) return;
      await patchLetterGroup(group.id, { name: next });
    },
    onFocusChange: (focused) => {
      if (!group) return setFocus(null);
      setFocus(
        focused
          ? { table: "letter_groups", recordId: group.id, field: "name" }
          : null
      );
    },
    onActivity: pingActivity,
  });
  const groupDayField = useInstantField<string | null>({
    value: group?.delivery_day_id ?? null,
    onCommit: async (next) => {
      if (!group) return;
      await patchLetterGroup(group.id, { delivery_day_id: next });
    },
    onFocusChange: (focused) => {
      if (!group) return setFocus(null);
      setFocus(
        focused
          ? {
              table: "letter_groups",
              recordId: group.id,
              field: "delivery_day_id",
            }
          : null
      );
    },
    onActivity: pingActivity,
  });
  const groupNotesField = useInstantField<string | null>({
    value: group?.notes ?? null,
    onCommit: async (next) => {
      if (!group) return;
      await patchLetterGroup(group.id, { notes: next });
    },
    onFocusChange: (focused) => {
      if (!group) return setFocus(null);
      setFocus(
        focused
          ? { table: "letter_groups", recordId: group.id, field: "notes" }
          : null
      );
    },
    onActivity: pingActivity,
  });
  const groupNameFocus: PresenceFocus | null = group
    ? { table: "letter_groups", recordId: group.id, field: "name" }
    : null;
  const groupDayFocus: PresenceFocus | null = group
    ? {
        table: "letter_groups",
        recordId: group.id,
        field: "delivery_day_id",
      }
    : null;
  const groupNotesFocus: PresenceFocus | null = group
    ? { table: "letter_groups", recordId: group.id, field: "notes" }
    : null;

  // ----- Letter state -----
  const [selectedId, setSelectedId] = useState<string | null>(
    initialLetterId ?? (initialSegmentId ? null : letters[0]?.id ?? null)
  );
  const [letterState, setLetterState] = useState<LetterState | null>(() => {
    const initId =
      initialLetterId ?? (initialSegmentId ? null : letters[0]?.id ?? null);
    const init = initId ? letters.find((l) => l.id === initId) : null;
    return init ? toLetterState(init, actions, endingAssignments) : null;
  });
  // Optimistic ghost action rows the user has just added via the picker.
  // Each entry remembers its parent letter so switching the selection
  // before the server lands doesn't paint the ghost on the wrong row.
  // Reconciliation drops a ghost when the server `actions` prop contains
  // a row with the matching `(letterId, action_template_id)` — the
  // partial unique index `actions_letter_template_unique` guarantees
  // that pair identifies the persisted row.
  type PendingActionAdd = { letterId: string; ghost: ActionState };
  const [pendingActionAdds, setPendingActionAdds] = useState<
    PendingActionAdd[]
  >([]);
  const [listLocked, setListLocked] = useState(true);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);
  // Which piece-group buckets are expanded in slot 2. Key: `piece-group:${lgId}:${variant}`.
  const [openBuckets, setOpenBuckets] = useState<Set<string>>(() => new Set());
  const [segmentListLocked, setSegmentListLocked] = useState(true);
  const [segmentDragIndex, setSegmentDragIndex] = useState<number | null>(null);
  const [segmentOrderOverride, setSegmentOrderOverride] = useState<
    string[] | null
  >(null);
  // Pending requestAnimationFrame handles for the deferred "blank the row"
  // setState — cancelled on drag end so a stale callback can't re-blank a
  // row after the drag is over.
  const dragRafRef = useRef<number | null>(null);
  const segmentDragRafRef = useRef<number | null>(null);
  // Instant-save reorder: each drop fires the reorder action immediately and
  // the optimistic override array shields the list until the revalidated
  // server order catches up — at which point the override is dropped. The
  // drop happens during render (adjust-state-during-render, same pattern as
  // the prop mirrors above) so it stays in sync without an effect.
  if (
    orderOverride &&
    orderOverride.length === letters.length &&
    orderOverride.every((id, i) => id === letters[i]?.id)
  ) {
    setOrderOverride(null);
  }
  if (
    segmentOrderOverride &&
    segmentOrderOverride.length === segments.length &&
    segmentOrderOverride.every((id, i) => id === segments[i]?.id)
  ) {
    setSegmentOrderOverride(null);
  }
  // Records which surface opened the currently-selected report segment so the
  // segment's back button returns to that surface (actions panel vs. letter
  // group panel) regardless of intermediate state changes.
  const segmentOpenedFromRef = useRef<"actions" | "group" | null>(null);
  // Records the action panel that opened the currently-displayed letter via
  // an action's "open next letter" arrow. The letter's back button reads
  // this to return to the source letter's actions panel.
  const openedNextLetterFromRef = useRef<{
    sourceGroupId: string;
    sourceLetterId: string;
  } | null>(null);
  const [rowPending, startRowAction] = useTransition();
  const [view, setView] = useState<
    "list" | "group" | "main" | "actions" | "segment"
  >(
    initialSegmentId
      ? "segment"
      : initialLetterId
        ? initialView === "actions"
          ? "actions"
          : "main"
        : initialGroupId
          ? "group"
          : "list"
  );
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(
    initialSegmentId
  );
  // The action chip selected on the actions panel — only set in controlled
  // (graph) mode, where clicking a chip selects one specific action. Flows
  // into PresenceSelection.actionId so graph peers ring the exact chip
  // instead of the parent letter. Null on the standalone inspection page,
  // whose actions panel isn't scoped to a single action.
  const [selectedActionId, setSelectedActionId] = useState<string | null>(
    null
  );

  // Latest-selection refs — the postgres_changes handler reads these without
  // re-registering itself on every selection change.
  const selectedGroupIdRef = useRef(selectedGroupId);
   
  selectedGroupIdRef.current = selectedGroupId;
  const selectedIdRef = useRef(selectedId);
   
  selectedIdRef.current = selectedId;
  const selectedSegmentIdRef = useRef(selectedSegmentId);
   
  selectedSegmentIdRef.current = selectedSegmentId;

  // Coalesce bursts of INSERTs (e.g. a single create-action that inserts a
  // group + letter + actions) into one RSC refetch. Refresh trip is cheap
  // enough that we don't need to filter self-echoes — the creator's own
  // revalidatePath already kicked the page; this debounced call lands as
  // a near-no-op in that case.
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (refreshTimerRef.current !== null) {
        clearTimeout(refreshTimerRef.current);
      }
    },
    []
  );
  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      // Wrap in startTransition so Next 16 schedules the RSC refetch
      // alongside React's concurrent work — without this, refreshes
      // dispatched from inside a non-React callback (postgres event)
      // can be coalesced away before they invalidate the route. Confirmed
      // empirically: B doesn't see peer INSERTs without this wrap.
      startTransition(() => {
        router.refresh();
      });
    }, 100);
  }, [router]);

  // Receive "row-deleting" broadcasts from all clients (including self) and
  // store the deleter email keyed by row id. The DELETE postgres event
  // arrives shortly after and reads this map for attribution.
  useEffect(() => {
    return subscribeBroadcast("row-deleting", (payload) => {
      const p = payload as { id?: string; by?: string } | undefined;
      if (p?.id && p?.by) {
        pendingDeletersRef.current.set(p.id, p.by);
      }
    });
  }, [subscribeBroadcast]);

  useEffect(() => {
    return onPostgresChanges((change: PostgresChange) => {
      const { table, eventType } = change;
      // Diagnostic toggle: set `localStorage.debug_presence = "1"` in the
      // browser console to log every incoming postgres event from peers.
      // Used to verify the realtime fan-out is reaching this client when
      // remote edits appear to not propagate.
      if (
        typeof window !== "undefined" &&
        window.localStorage?.getItem("debug_presence") === "1"
      ) {
        console.warn("[presence] postgres", eventType, table, change);
      }

      if (eventType === "UPDATE") {
        const newRow = change.new as Record<string, unknown>;
        const id = newRow.id as string | undefined;
        if (!id) return;
        switch (table) {
          case "inspection_letters":
            setAllLetters((prev) =>
              prev.map((r) =>
                r.id === id
                  ? ({ ...r, ...newRow } as unknown as InspectionLetterView)
                  : r
              )
            );
            return;
          case "letter_groups":
            setAllGroups((prev) =>
              prev.map((r) =>
                r.id === id
                  ? ({ ...r, ...newRow } as unknown as LetterGroup)
                  : r
              )
            );
            return;
          case "actions":
            setAllActions((prev) =>
              prev.map((r) =>
                r.id === id ? ({ ...r, ...newRow } as unknown as ActionRow) : r
              )
            );
            return;
          case "report_segments":
            setAllSegments((prev) =>
              prev.map((r) =>
                r.id === id
                  ? ({ ...r, ...newRow } as unknown as ReportSegmentView)
                  : r
              )
            );
            return;
          case "storylines":
            setStorylines((prev) =>
              prev.map((r) =>
                r.id === id ? ({ ...r, ...newRow } as unknown as Storyline) : r
              )
            );
            return;
          case "inspection_action_ending_assignments":
            setEndingAssignments((prev) =>
              prev.map((r) =>
                r.id === id
                  ? ({ ...r, ...newRow } as unknown as InspectionActionEndingAssignment)
                  : r
              )
            );
            return;
        }
        return;
      }

      if (eventType === "DELETE") {
        const oldRow = change.old as Record<string, unknown> | undefined;
        const id = oldRow?.id as string | undefined;
        if (!id) return;
        const by = pendingDeletersRef.current.get(id) ?? "Someone";
        pendingDeletersRef.current.delete(id);

        switch (table) {
          case "inspection_letters":
            setAllLetters((prev) => prev.filter((r) => r.id !== id));
            if (selectedIdRef.current === id) {
              setSelectedId(null);
              setLetterState(null);
              setView("group");
              toast({
                intent: "destructive",
                message: `${by} deleted this letter`,
              });
            }
            return;
          case "letter_groups":
            setAllGroups((prev) => prev.filter((r) => r.id !== id));
            if (selectedGroupIdRef.current === id) {
              setSelectedGroupId(null);
              setSelectedId(null);
              setLetterState(null);
              setSelectedSegmentId(null);
              segmentOpenedFromRef.current = null;
              setView("list");
              toast({
                intent: "destructive",
                message: `${by} deleted this letter group`,
              });
            }
            return;
          case "actions":
            setAllActions((prev) => prev.filter((r) => r.id !== id));
            return;
          case "report_segments":
            setAllSegments((prev) => prev.filter((r) => r.id !== id));
            if (selectedSegmentIdRef.current === id) {
              const target =
                segmentOpenedFromRef.current === "actions"
                  ? "actions"
                  : "group";
              segmentOpenedFromRef.current = null;
              setSelectedSegmentId(null);
              setView(target);
              toast({
                intent: "destructive",
                message: `${by} deleted this report segment`,
              });
            }
            return;
          case "storylines":
            setStorylines((prev) => prev.filter((r) => r.id !== id));
            return;
          case "inspection_action_ending_assignments":
            setEndingAssignments((prev) => prev.filter((r) => r.id !== id));
            return;
        }
        return;
      }

      if (eventType === "INSERT") {
        // Creates from a peer need view-derived columns (content_id,
        // report_id, etc.) which aren't in the postgres payload — and
        // because adding a row can re-compute view fields for OTHER rows
        // (e.g. a second letter in a group flips the existing letter's
        // content_id to include a variant suffix), patching the mirror
        // in-place would leave stale display ids. Fall back to a debounced
        // RSC refetch which gets the views right and reseeds the mirrors.
        //
        // Exception: inspection_action_ending_assignments has no view
        // derivation and no fan-out to other rows, so the raw payload is
        // complete. Patching the mirror in-place avoids forcing an RSC
        // refetch every time a peer adds an ending mapping.
        if (table === "inspection_action_ending_assignments") {
          const newRow = change.new as Record<string, unknown>;
          const row = newRow as unknown as InspectionActionEndingAssignment;
          if (!row.id) return;
          setEndingAssignments((prev) =>
            prev.some((r) => r.id === row.id) ? prev : [...prev, row]
          );
          return;
        }
        scheduleRefresh();
        return;
      }
    });
  }, [onPostgresChanges, toast, scheduleRefresh]);

  const isControlled = !!onSelectionChange;

  // Keep URL in sync with the currently-focused entity. Skipped in
  // controlled mode (parent owns the URL).
  useEffect(() => {
    if (isControlled) return;
    const currentAbbr = group
      ? storylineById.get(group.storyline_id)?.abbreviation ?? ""
      : "";
    const slug = group && currentAbbr ? groupSlug(currentAbbr, group.sequence) : null;
    let target = pathname;
    if (slug) {
      if (selectedSegmentId) {
        const seg = segments.find((s) => s.id === selectedSegmentId);
        if (seg?.variant) {
          target = `${pathname}?report=${encodeURIComponent(`${slug}-${seg.variant}`)}`;
        } else {
          target = `${pathname}?group=${encodeURIComponent(slug)}`;
        }
      } else if (selectedId) {
        const l = letters.find((x) => x.id === selectedId);
        if (l?.variant) {
          const param = view === "actions" ? "actions" : "letter";
          target = `${pathname}?${param}=${encodeURIComponent(`${slug}-${l.variant}`)}`;
        } else {
          target = `${pathname}?group=${encodeURIComponent(slug)}`;
        }
      } else {
        target = `${pathname}?group=${encodeURIComponent(slug)}`;
      }
    }
    router.replace(target, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId, selectedId, selectedSegmentId, view, isControlled]);

  // Controlled mode: push the parent's selection into internal state.
  // The ref guard suppresses the reciprocal bubble-up effect on the same
  // tick to avoid loops.
  const controlledApplyRef = useRef(false);
  useEffect(() => {
    if (!onSelectionChange) return;
    const sel = controlledSelection ?? null;
    controlledApplyRef.current = true;
    // Helper: hydrate letterState in the same render so the slot 3
    // render doesn't see a stale letterState.id pointing into the old
    // group's letter list.
    function hydrateLetterState(
      groupId: string,
      variantKey: string,
      preferredId?: string
    ): string | null {
      const groupLetters = allLetters.filter(
        (l) => l.letter_group_id === groupId
      );
      // For piece groups the variant is shared across siblings — when the
      // graph clicks a specific piece pill we want to land on that exact
      // letter, not the lowest-piece sibling.
      const letter =
        (preferredId
          ? groupLetters.find((l) => l.id === preferredId)
          : null) ??
        groupLetters.find((l) => (l.variant ?? "") === variantKey);
      if (!letter) {
        setLetterState(null);
        return null;
      }
      const groupLetterIds = new Set(groupLetters.map((l) => l.id));
      const groupActions = allActions.filter((a) =>
        groupLetterIds.has(a.inspection_letter_id)
      );
      setLetterState(toLetterState(letter, groupActions, endingAssignments));
      return letter.id;
    }
    if (!sel) {
       
      setSelectedGroupId(null);
      setSelectedId(null);
      setSelectedSegmentId(null);
      setSelectedActionId(null);
      setLetterState(null);
      setView("list");
      return;
    }
    if (sel.kind === "group") {
      setSelectedGroupId(sel.groupId);
      setSelectedId(null);
      setSelectedSegmentId(null);
      setSelectedActionId(null);
      setLetterState(null);
      setView("group");
    } else if (sel.kind === "letter") {
      setSelectedGroupId(sel.groupId);
      const letterId = hydrateLetterState(
        sel.groupId,
        sel.variantKey,
        sel.pieceId
      );
      setSelectedId(letterId);
      setSelectedSegmentId(null);
      setSelectedActionId(null);
      setView("main");
    } else if (sel.kind === "segment") {
      const seg = allSegments.find((s) => s.id === sel.segmentId);
      setSelectedGroupId(seg?.letter_group_id ?? null);
      setSelectedId(null);
      setLetterState(null);
      setSelectedSegmentId(sel.segmentId);
      setSelectedActionId(null);
      setView("main");
    } else if (sel.kind === "actions") {
      setSelectedGroupId(sel.groupId);
      const letterId = hydrateLetterState(sel.groupId, sel.variantKey);
      setSelectedId(letterId);
      setSelectedSegmentId(null);
      setSelectedActionId(sel.actionId ?? null);
      setView("actions");
    }
    // Intentionally only depends on controlledSelection — onSelectionChange
    // is a callback that may be re-created by the parent on every render,
    // and re-firing this effect on identity churn would clobber the
    // user's in-flight edits (resetting letterState + dirty flags).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledSelection]);

  // Controlled mode: bubble internal selection state up to the parent.
  // Skipped on the same tick that controlledSelection just applied.
  useEffect(() => {
    if (!onSelectionChange) return;
    if (controlledApplyRef.current) {
      controlledApplyRef.current = false;
      return;
    }
    if (!selectedGroupId && !selectedId && !selectedSegmentId) {
      onSelectionChange(null);
      return;
    }
    if (selectedSegmentId) {
      onSelectionChange({ kind: "segment", segmentId: selectedSegmentId });
      return;
    }
    if (selectedId && selectedGroupId) {
      const letter = allLetters.find((l) => l.id === selectedId);
      const variantKey = letter?.variant ?? "";
      const pieceId =
        letter && (letter.piece ?? 0) >= 1 ? selectedId : undefined;
      if (view === "actions") {
        onSelectionChange({
          kind: "actions",
          groupId: selectedGroupId,
          variantKey,
          actionId: selectedActionId ?? undefined,
        });
      } else {
        onSelectionChange({
          kind: "letter",
          groupId: selectedGroupId,
          variantKey,
          pieceId,
        });
      }
      return;
    }
    if (selectedGroupId) {
      onSelectionChange({ kind: "group", groupId: selectedGroupId });
    }
    // Intentionally omits onSelectionChange to avoid re-firing on
    // callback identity churn — see the apply effect above. selectedActionId
    // is included so a chip-to-chip switch within the same letter still
    // consumes the controlled-apply guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId, selectedId, selectedSegmentId, view, selectedActionId]);

  // Slot 1 can host either a group or a storyline inspector — mutually
  // exclusive. Selecting a storyline clears any active group and vice versa.
  const [selectedStorylineId, setSelectedStorylineId] = useState<string | null>(
    null
  );
  // ----- Panel history: the mouse back/forward buttons navigate between
  // panels in this workspace instead of browser pages. We record a
  // snapshot whenever the focused entity or view changes; mouse-back
  // moves the pointer one snapshot earlier, mouse-forward one later.
  type PanelSnapshot = {
    storylineId: string | null;
    groupId: string | null;
    letterId: string | null;
    segmentId: string | null;
    view: "list" | "group" | "main" | "actions" | "segment";
  };
  const panelHistory = useRef<PanelSnapshot[]>([]);
  const panelIndex = useRef(-1);
  const applyingPanelSnapshot = useRef(false);

  useEffect(() => {
    if (applyingPanelSnapshot.current) {
      applyingPanelSnapshot.current = false;
      return;
    }
    const snap: PanelSnapshot = {
      storylineId: selectedStorylineId,
      groupId: selectedGroupId,
      letterId: selectedId,
      segmentId: selectedSegmentId,
      view,
    };
    const prev = panelHistory.current[panelIndex.current];
    if (
      prev &&
      prev.storylineId === snap.storylineId &&
      prev.groupId === snap.groupId &&
      prev.letterId === snap.letterId &&
      prev.segmentId === snap.segmentId &&
      prev.view === snap.view
    ) {
      return;
    }
    panelHistory.current = [
      ...panelHistory.current.slice(0, panelIndex.current + 1),
      snap,
    ];
    panelIndex.current = panelHistory.current.length - 1;
  }, [
    selectedStorylineId,
    selectedGroupId,
    selectedId,
    selectedSegmentId,
    view,
  ]);

  // Broadcast the local user's open-panel chain so peers can render a
  // location label, jump to the panel, and gauge whether we're sharing a
  // panel. Fires on every change to any of the five selection vars; the
  // presence layer takes care of debouncing duplicates via JSON.stringify.
  useEffect(() => {
    setSelection({
      storylineId: selectedStorylineId,
      groupId: selectedGroupId,
      letterId: selectedId,
      segmentId: selectedSegmentId,
      actionId: view === "actions" ? selectedActionId : null,
      view,
      narrow,
    });
  }, [
    setSelection,
    selectedStorylineId,
    selectedGroupId,
    selectedId,
    selectedSegmentId,
    selectedActionId,
    view,
    narrow,
  ]);

  // Clear our selection on unmount so a parent surface (e.g. the graph,
  // which keeps the presence provider alive even when the inspector
  // closes) doesn't keep broadcasting a stale "I'm viewing Letter L-…"
  // long after the user has left the panel.
  useEffect(() => {
    return () => {
      setSelection(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function applyPanelSnapshot(s: PanelSnapshot) {
      applyingPanelSnapshot.current = true;
      setSelectedStorylineId(s.storylineId);
      setSelectedGroupId(s.groupId);
      setSelectedId(s.letterId);
      setSelectedSegmentId(s.segmentId);
      setView(s.view);
    }
    function goPanelBack() {
      if (panelIndex.current > 0) {
        panelIndex.current -= 1;
        applyPanelSnapshot(panelHistory.current[panelIndex.current]);
      }
    }
    function goPanelForward() {
      if (panelIndex.current < panelHistory.current.length - 1) {
        panelIndex.current += 1;
        applyPanelSnapshot(panelHistory.current[panelIndex.current]);
      }
    }
    // macOS Chrome doesn't surface the side mouse buttons as JS mouse
    // events we can preventDefault — they go straight to browser-history
    // navigation and only show up via `popstate`. We set up a tiny
    // history "sandwich" (back-trap, mid, forward-trap) and stay parked
    // on `mid`. When the browser pops onto either trap we run the
    // matching panel navigation and silently restore back to mid.
    let lastNavAt = 0;
    function bump() {
      const now = Date.now();
      if (now - lastNavAt < 200) return false;
      lastNavAt = now;
      return true;
    }

    // Mouse / keyboard paths that *do* fire JS events on other browsers.
    function suppress(e: MouseEvent) {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    function navigate(e: MouseEvent) {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      e.stopPropagation();
      if (!bump()) return;
      if (e.button === 3) void goPanelBack();
      else void goPanelForward();
    }
    function navigateKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const isBack =
        (e.metaKey && e.key === "ArrowLeft") ||
        (e.altKey && e.key === "ArrowLeft");
      const isForward =
        (e.metaKey && e.key === "ArrowRight") ||
        (e.altKey && e.key === "ArrowRight");
      if (!isBack && !isForward) return;
      e.preventDefault();
      e.stopPropagation();
      if (!bump()) return;
      if (isBack) void goPanelBack();
      else void goPanelForward();
    }

    // History sandwich. Build the back / mid / forward entries and park
    // on mid. Subsequent router.replace() in the URL-sync effect updates
    // mid's state but leaves the trap entries untouched.
    let restoring = false;
    history.pushState({ _panelTrap: "back" }, "");
    history.pushState({ _panelTrap: "mid" }, "");
    history.pushState({ _panelTrap: "forward" }, "");
    history.go(-1);

    function onPopState(e: PopStateEvent) {
      if (restoring) {
        restoring = false;
        return;
      }
      const trap = (e.state as { _panelTrap?: string } | null)?._panelTrap;
      if (trap === "back") {
        restoring = true;
        history.forward();
        if (bump()) void goPanelBack();
      } else if (trap === "forward") {
        restoring = true;
        history.back();
        if (bump()) void goPanelForward();
      }
    }

    window.addEventListener("mousedown", suppress, true);
    window.addEventListener("mouseup", navigate, true);
    window.addEventListener("auxclick", navigate, true);
    window.addEventListener("keydown", navigateKey, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("mousedown", suppress, true);
      window.removeEventListener("mouseup", navigate, true);
      window.removeEventListener("auxclick", navigate, true);
      window.removeEventListener("keydown", navigateKey, true);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  function selectGroup(id: string | null) {
    if (id === selectedGroupId || id === null) {
      // Closing the group — fall back to the storyline inspector so the
      // slide lands on [list + inspector] instead of bouncing home.
      const currentGroup = selectedGroupId
        ? allGroups.find((g) => g.id === selectedGroupId)
        : null;
      const parentStoryline =
        currentGroup?.storyline_id ?? selectedStorylineId ?? null;
      setSelectedGroupId(null);
      setSelectedStorylineId(parentStoryline);
      setSelectedId(null);
      setLetterState(null);
      setSelectedSegmentId(null);
      setView("list");
      return;
    }
    setSelectedGroupId(id);
    setSelectedStorylineId(null);
    setSelectedId(null);
    setLetterState(null);
    setSelectedSegmentId(null);
    // Slide to the group view (inspector + group detail side-by-side).
    setView("group");
  }

  function selectStoryline(id: string | null) {
    setSelectedStorylineId(id);
    setSelectedGroupId(null);
    setSelectedId(null);
    setLetterState(null);
    setSelectedSegmentId(null);
    setView("list");
  }

  // Heroes may grow via quick-create.
  const [heroes, setHeroes] = useState<Citizen[]>(initialHeroes);
   
  useEffect(() => setHeroes(initialHeroes), [initialHeroes]);

  // When server data reloads, reconcile the selected letter if still present.
  // Depend on the un-optimistic base (allLetters/allActions), not the
  // useOptimistic-derived `letters`/`actions`: React 19 re-runs the optimistic
  // reducer on every render while a transition is pending, yielding new array
  // references each render. Depending on the derived lists here re-fires the
  // effect every render → setLetterState → re-render → Maximum-update-depth.
  useEffect(() => {
    // Clear local drag order once server data matches.
     
    setOrderOverride(null);
    if (!selectedId) {
      return;
    }
    const groupLetters = selectedGroupId
      ? allLetters.filter((l) => l.letter_group_id === selectedGroupId)
      : allLetters;
    const groupLetterIds = new Set(groupLetters.map((l) => l.id));
    const groupActions = allActions.filter((a) =>
      groupLetterIds.has(a.inspection_letter_id)
    );
    const found = groupLetters.find((l) => l.id === selectedId);
    if (!found) {
      // Deleted server-side; fall back to first.
      setSelectedId(groupLetters[0]?.id ?? null);
      setLetterState(
        groupLetters[0]
          ? toLetterState(groupLetters[0], groupActions, endingAssignments)
          : null
      );
      return;
    }
    setLetterState(toLetterState(found, groupActions, endingAssignments));
  }, [allLetters, allActions, endingAssignments, selectedId, selectedGroupId]);

  // Reconcile pending action ghosts whenever the server `actions` prop
  // updates: drop any ghost whose (letterId, templateId) pair now has a
  // real row. The partial unique index `actions_letter_template_unique`
  // guarantees that pair identifies the persisted row.
  useEffect(() => {
    setPendingActionAdds((prev) => {
      if (prev.length === 0) return prev;
      const realPairs = new Set(
        actions
          .filter((a) => a.action_template_id)
          .map(
            (a) => `${a.inspection_letter_id}|${a.action_template_id}`
          )
      );
      const next = prev.filter((entry) => {
        if (!entry.ghost.action_template_id) return true;
        const key = `${entry.letterId}|${entry.ghost.action_template_id}`;
        return !realPairs.has(key);
      });
      return next.length === prev.length ? prev : next;
    });
  }, [actions]);

  function selectLetter(id: string) {
    if (id === selectedId) {
      setSelectedId(null);
      setLetterState(null);
      setSelectedSegmentId(null);
      return;
    }
    const l = letters.find((x) => x.id === id);
    if (!l) return;
    setSelectedId(id);
    setLetterState(toLetterState(l, actions, endingAssignments));
    setView("main");
    setSelectedSegmentId(null);
  }

  /**
   * Pick a letter from the list panel — may live in a different group.
   * Switches the active group when needed and lands on the letter view.
   */
  function selectLetterFromList(id: string) {
    const target = allLetters.find((l) => l.id === id);
    if (!target) return;
    if (target.letter_group_id !== selectedGroupId) {
      setSelectedGroupId(target.letter_group_id);
    }
    setSelectedId(id);
    setSelectedSegmentId(null);
    setView("main");
  }

  function closeActionsPanel() {
    setView("main");
  }

  function openSegmentForAction(actionIdx: number) {
    const segId = letterState?.actions[actionIdx]?.report_segment_id ?? null;
    if (!segId) return;
    segmentOpenedFromRef.current = "actions";
    setSelectedSegmentId(segId);
    setView("segment");
  }

  function openLetterForAction(actionIdx: number) {
    const action = letterState?.actions[actionIdx];
    if (!action?.next_letter_id) return;
    const letter = allLetters.find((l) => l.id === action.next_letter_id);
    if (!letter) return;
    // Snapshot the source so the next letter's back button can return to
    // the action panel that initiated this navigation.
    if (selectedGroupId && selectedId) {
      openedNextLetterFromRef.current = {
        sourceGroupId: selectedGroupId,
        sourceLetterId: selectedId,
      };
    }
    // Hydrate letterState synchronously — without this, slot 3 renders
    // null briefly while the old letterState's id no longer matches the
    // new group's letters, producing a flash before the next letter
    // shows.
    const newGroupLetterIds = new Set(
      allLetters
        .filter((l) => l.letter_group_id === letter.letter_group_id)
        .map((l) => l.id)
    );
    const newGroupActions = allActions.filter((a) =>
      newGroupLetterIds.has(a.inspection_letter_id)
    );
    setLetterState(toLetterState(letter, newGroupActions, endingAssignments));
    setSelectedGroupId(letter.letter_group_id);
    setSelectedId(letter.id);
    setSelectedSegmentId(null);
    setView("main");
  }

  /**
   * Open a segment directly from the group panel — used by the "Report
   * segments" list. Segments can be triggered by several actions across
   * different letters; to avoid forcing the user through the
   * actions-of-one-specific-letter path, we slide to view="main" and
   * render the segment card in slot 2 (where the letter fields usually
   * live) instead of going all the way to view="segment".
   */
  function openSegmentFromGroup(segmentId: string) {
    // Clear the letter detail slot as well — otherwise the letter form stays
    // rendered underneath and the segment detail pane never shows.
    segmentOpenedFromRef.current = "group";
    setSelectedId(null);
    setLetterState(null);
    setSelectedSegmentId(segmentId);
    setView("main");
  }

  function closeSegmentPanel() {
    // Always return to the surface that opened the segment. The ref is set
    // by openSegmentForAction / openSegmentFromGroup. When unknown (e.g.,
    // the graph picks a segment directly), fall back based on whether a
    // letter is loaded — matches "Back to actions" when the deep
    // letter→actions path led here, or "Back to group" otherwise.
    const targetView: "main" | "actions" | "group" =
      segmentOpenedFromRef.current === "group"
        ? "group"
        : segmentOpenedFromRef.current === "actions"
          ? "actions"
          : letterState
            ? "actions"
            : "group";
    setView(targetView);
    setSelectedSegmentId(null);
    segmentOpenedFromRef.current = null;
  }

  /**
   * Open a letter from the segment panel's "Triggers" list. The letter
   * opens in the normal letter-detail panel (view "main") — so Back from
   * there behaves like any other letter, stepping up one panel to the
   * letter's own group. Switches the group selection when the trigger
   * lives in a different letter group (e.g. a sibling storyline's letter
   * pointing at this segment), and hydrates letterState synchronously
   * (see openLetterForAction) so slot 3 doesn't flash blank for a render.
   */
  function jumpToTrigger(letterId: string) {
    const letter = allLetters.find((l) => l.id === letterId);
    if (!letter) return;
    // Stale back-references would otherwise hijack the letter-detail Back
    // button — clear them so Back steps up to the group as normal.
    openedNextLetterFromRef.current = null;
    segmentOpenedFromRef.current = null;
    const newGroupLetterIds = new Set(
      allLetters
        .filter((l) => l.letter_group_id === letter.letter_group_id)
        .map((l) => l.id)
    );
    const newGroupActions = allActions.filter((a) =>
      newGroupLetterIds.has(a.inspection_letter_id)
    );
    setLetterState(toLetterState(letter, newGroupActions, endingAssignments));
    setSelectedGroupId(letter.letter_group_id);
    setSelectedId(letter.id);
    setSelectedSegmentId(null);
    setView("main");
  }

  function updateLetter(patch: Partial<LetterState>) {
    setLetterState((s) => (s ? { ...s, ...patch } : s));
  }

  async function handleSetFallbackMirror(mirrorActionId: string | null) {
    const letterId = letterState?.id;
    if (!letterId) return;
    if (mirrorActionId) {
      const target = letterState?.actions.find((a) => a.id === mirrorActionId);
      // Reject ghost / unknown ids — a ghost-action-<uuid> string would be
      // rejected by Postgres as a non-uuid, and a stale id from a deleted
      // sibling would fail the cross-letter trigger. Either way, no write.
      if (!target || target.id.startsWith("ghost-action-")) return;
    }
    const previous = letterState?.fallback_mirror_action_id ?? null;
    updateLetter({ fallback_mirror_action_id: mirrorActionId });
    try {
      await patchInspectionLetter(letterId, {
        fallback_mirror_action_id: mirrorActionId,
      });
    } catch (e) {
      console.error("patchInspectionLetter (fallback_mirror_action_id) failed:", e);
      // Revert local state so the picker doesn't show a phantom selection.
      updateLetter({ fallback_mirror_action_id: previous });
    }
  }

  // Per-action debounced patcher. Action fields (next_letter, segment, the
  // 9 impacts) auto-save via the narrow patchAction. ending_assignments
  // stay on the coarse saveLetterActionsOnly path because they're multi-row.
  const actionPatchPendingRef = useRef<Map<string, Partial<ActionState>>>(
    new Map()
  );
  const actionPatchTimersRef = useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());
  const scheduleActionPatch = useCallback(
    (actionId: string, patch: Partial<ActionState>) => {
      const pending =
        actionPatchPendingRef.current.get(actionId) ?? {};
      actionPatchPendingRef.current.set(actionId, { ...pending, ...patch });
      const existing = actionPatchTimersRef.current.get(actionId);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(async () => {
        const finalPatch =
          actionPatchPendingRef.current.get(actionId);
        actionPatchPendingRef.current.delete(actionId);
        actionPatchTimersRef.current.delete(actionId);
        if (!finalPatch) return;
        try {
          const { ending_assignments, ...narrow } = finalPatch;
          if (Object.keys(narrow).length > 0) {
            // Cast: remaining keys match patchAction's narrow shape.
            await patchAction(actionId, narrow as never);
          }
          if (ending_assignments !== undefined) {
            await patchActionEndingAssignments(actionId, ending_assignments);
          }
        } catch (e) {
          console.error("patchAction failed:", e);
        }
      }, 400);
      actionPatchTimersRef.current.set(actionId, timer);
    },
    []
  );
  useEffect(() => {
    const timers = actionPatchTimersRef.current;
    const pending = actionPatchPendingRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      pending.clear();
    };
  }, []);

  // Throttle the action-edit activity heartbeat to match useInstantField's
  // 5s window. Sustained impact-tile clicks or next-letter cycles fire
  // updateAction rapidly; we don't need to broadcast on every keystroke.
  const lastActionActivityAtRef = useRef(0);
  function pingActionActivity() {
    const now = Date.now();
    if (now - lastActionActivityAtRef.current < 5000) return;
    lastActionActivityAtRef.current = now;
    pingActivity();
  }

  function updateAction(idx: number, patch: Partial<ActionState>) {
    const actionId = letterState?.actions[idx]?.id;
    setLetterState((s) => {
      if (!s) return s;
      const next = s.actions.slice();
      next[idx] = { ...next[idx], ...patch };
      return { ...s, actions: next };
    });
    // Auto-save every field — including ending_assignments which fans out
    // to patchActionEndingAssignments inside scheduleActionPatch.
    if (actionId && Object.keys(patch).length > 0) {
      scheduleActionPatch(actionId, patch);
      pingActionActivity();
    }
  }



  async function handleAddLetters(count: number) {
    if (!group) return;
    const groupId = group.id;
    const storyAbbr = currentStoryline?.abbreviation ?? "";
    const groupSeq = group.sequence;
    const storyId = group.storyline_id;
    // Dispatch ghost letter rows immediately for each letter being added.
    startRowAction(async () => {
      for (let i = 0; i < count; i++) {
        const tmpId = `tmp-${crypto.randomUUID()}`;
        addOptimisticLetter({
          __optimistic: true,
          id: tmpId,
          letter_group_id: groupId,
          variant: null,
          piece: null,
          sort_order: 9999 + i,
          delivery_day_override_id: null,
          delivery_day_offset: null,
          summary: null,
          content: null,
          sender_citizen_id: null,
          receiver_citizen_id: null,
          notes: null,
          fallback_mirror_action_id: null,
          status: "draft",
          updated_at: new Date().toISOString(),
          updated_by: null,
          effective_day_id: group.delivery_day_id,
          storyline_abbreviation: storyAbbr,
          group_sequence: groupSeq,
          storyline_id: storyId,
          content_id: "…",
        } satisfies OptLetter);
      }
      const ids = await createInspectionLettersInGroup(groupId, count);
      if (ids[0]) setSelectedId(ids[0]);
    });
  }

  async function handleAddSegments(count: number) {
    if (!group) return;
    const groupId = group.id;
    const storyAbbr = currentStoryline?.abbreviation ?? "";
    const groupSeq = group.sequence;
    const storyId = group.storyline_id;
    // Dispatch ghost segment rows immediately.
    startRowAction(async () => {
      for (let i = 0; i < count; i++) {
        const tmpId = `tmp-${crypto.randomUUID()}`;
        addOptimisticSegment({
          __optimistic: true,
          id: tmpId,
          report_group_id: "",
          variant: "…",
          summary: null,
          content: null,
          delivery_day_override_id: null,
          delivery_day_offset: null,
          sort_order: 9999 + i,
          updated_at: new Date().toISOString(),
          updated_by: null,
          letter_group_id: groupId,
          storyline_id: storyId,
          storyline_abbreviation: storyAbbr,
          group_sequence: groupSeq,
          report_id: "…",
          effective_day_id: group.delivery_day_id,
        } satisfies OptSegment);
      }
      for (let i = 0; i < count; i++) {
        await createReportSegmentForGroup(groupId);
      }
    });
  }

  async function handleAddPiece(letterId: string) {
    if (!group) return;
    const groupId = group.id;
    const source = letters.find((l) => l.id === letterId);
    const variant = source?.variant ?? null;
    startRowAction(async () => {
      const { newLetterId } = await addPieceToLetter(groupId, letterId);
      setSelectedId(newLetterId);
      // After the server resolves we know the variant the cluster lives
      // under. Auto-expand the piece-group bucket so the user sees the
      // new sibling immediately.
      if (variant) {
        setOpenBuckets((prev) => {
          const next = new Set(prev);
          next.add(`piece-group:${groupId}:${variant}`);
          return next;
        });
      }
    });
  }

  async function handleDeleteLetter(id: string) {
    if (!group) return;
    const groupId = group.id;
    const l = letters.find((x) => x.id === id);
    if (!l) return;
    const ok = await confirmDialog({
      title: "Delete letter?",
      message: `${l.content_id} will be permanently removed, along with all of its actions. Any other actions that reference this letter as their next-letter target will be cleared.`,
      confirmLabel: "Delete",
      intent: "destructive",
    });
    if (!ok) return;
    sendBroadcast("row-deleting", { id, by: presenceUser?.profile?.displayName ?? presenceUser?.email ?? "Someone" });
    startRowAction(async () => {
      await deleteInspectionLetter(groupId, id);
      if (selectedId === id) {
        setSelectedId(null);
        setLetterState(null);
      }
    });
  }

  function handleDuplicateLetter(letterId: string) {
    startRowAction(async () => {
      const { newLetterId } = await duplicateInspectionLetter(letterId);
      setSelectedId(newLetterId);
    });
  }

  function handleDuplicateSegment(segmentId: string) {
    startRowAction(async () => {
      await duplicateReportSegment(segmentId);
    });
  }

  async function handleDeleteGroup() {
    if (!group) return;
    const groupId = group.id;
    const ok = await confirmDialog({
      title: "Delete letter group?",
      message: `"${group.name}" and everything inside it — all letters, report segments, and actions — will be permanently removed. Any actions in other groups that reference this group's letters will be cleared.`,
      confirmLabel: "Delete",
      intent: "destructive",
    });
    if (!ok) return;
    sendBroadcast("row-deleting", { id: groupId, by: presenceUser?.profile?.displayName ?? presenceUser?.email ?? "Someone" });
    startRowAction(async () => {
      await deleteGroup(groupId);
    });
  }

  // --- Edit-ID popup ---
  async function handleEditGroupId() {
    if (!group || !currentStoryline) return;
    const items: RenumberItem[] = allGroups
      .filter((g) => g.storyline_id === group.storyline_id)
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((g) => ({
        id: g.id,
        numberToken: String(g.sequence),
        name: g.name,
      }));
    const result = await openRenumber({
      kind: "letterGroup",
      items,
      targetId: group.id,
      prefix: currentStoryline.abbreviation ?? "",
    });
    if (!result) return;
    const storylineId = group.storyline_id;
    startRowAction(async () => {
      await applyLetterGroupSequences(
        storylineId,
        result.edits.map((e) => ({
          groupId: e.id,
          newSequence: Number(e.newNumberToken),
        }))
      );
    });
  }

  async function handleEditLetterId(letterId: string) {
    if (!group) return;
    const target = letters.find((l) => l.id === letterId);
    if (!target || !target.variant) return;
    // Collapse pieces — one popup row per distinct variant.
    const byVariant = new Map<string, InspectionLetterView>();
    for (const l of letters) {
      if (l.variant && !byVariant.has(l.variant)) byVariant.set(l.variant, l);
    }
    const items: RenumberItem[] = Array.from(byVariant.values())
      .sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? ""))
      .map((l) => ({
        id: l.variant as string,
        numberToken: l.variant as string,
        name: l.summary || "(no summary)",
      }));
    const result = await openRenumber({
      kind: "inspectionLetter",
      items,
      targetId: target.variant,
      prefix: `L-${target.storyline_abbreviation}${target.group_sequence}/`,
    });
    if (!result) return;
    // Expand each variant edit across all pieces sharing that old variant.
    const assignments = result.edits.flatMap((e) =>
      letters
        .filter((l) => l.variant === e.id)
        .map((l) => ({
          letterId: l.id,
          newVariant: e.newNumberToken,
          newPiece: l.piece,
        }))
    );
    const groupId = group.id;
    startRowAction(async () => {
      await applyInspectionLetterVariants(groupId, assignments);
    });
  }

  async function handleEditPieceId(letterId: string) {
    if (!group) return;
    const target = letters.find((l) => l.id === letterId);
    if (!target || !isInPieceGroup(target) || !target.variant) return;
    const members = letters
      .filter((l) => l.variant === target.variant && isInPieceGroup(l))
      .slice()
      .sort((a, b) => (a.piece ?? 0) - (b.piece ?? 0));
    const items: RenumberItem[] = members.map((m) => ({
      id: m.id,
      numberToken: String(m.piece ?? 1),
      name: m.summary || "(no summary)",
    }));
    const result = await openPieceRenumber({
      kind: "piece",
      items,
      targetId: letterId,
      prefix: `${pieceGroupContentId(target)}#`,
    });
    if (!result) return;
    const groupId = group.id;
    const variant = target.variant;
    if (!variant) return;
    const assignments = result.edits.map((e) => ({
      id: e.id,
      newPiece: Number(e.newNumberToken),
    }));
    startRowAction(async () => {
      await applyInspectionLetterPieces(groupId, variant, assignments);
    });
  }

  async function handleSortPiecesById(variant: string) {
    if (!group) return;
    const groupId = group.id;
    startRowAction(async () => {
      await sortPiecesById(groupId, variant);
    });
  }

  async function handleRenumberPieces(variant: string) {
    if (!group) return;
    const groupId = group.id;
    startRowAction(async () => {
      await renumberPiecesSequentially(groupId, variant);
    });
  }

  async function handleDuplicatePieceGroup(variant: string) {
    if (!group) return;
    const groupId = group.id;
    startRowAction(async () => {
      await duplicatePieceGroup(groupId, variant);
    });
  }

  async function handleDeletePieceGroup(variant: string) {
    if (!group) return;
    const groupId = group.id;
    const members = letters
      .filter((l) => l.variant === variant && isInPieceGroup(l))
      .slice()
      .sort((a, b) => (a.piece ?? 0) - (b.piece ?? 0));
    const label = members[0] ? pieceGroupContentId(members[0]) : variant;
    const ok = await confirmDialog({
      title: "Delete piece group?",
      message: `${label} and all its pieces (${members.length}) will be permanently removed, along with all their actions. Any actions that reference these letters will be cleared.`,
      confirmLabel: "Delete",
      intent: "destructive",
    });
    if (!ok) return;
    startRowAction(async () => {
      await deletePieceGroup(groupId, variant);
    });
  }

  async function handleExtractLetter(letterId: string) {
    if (!group) return;
    startRowAction(async () => {
      await extractLetterFromPieceGroup(letterId);
    });
  }

  async function handleEditSegmentId(segmentId: string) {
    const target = segments.find((s) => s.id === segmentId);
    if (!target) return;
    const reportGroupId = target.report_group_id;
    const items: RenumberItem[] = segments
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((s) => ({
        id: s.id,
        numberToken: s.variant,
        name: s.summary || "(no summary)",
      }));
    const result = await openRenumber({
      kind: "reportSegment",
      items,
      targetId: segmentId,
      prefix: `R-${target.storyline_abbreviation}${target.group_sequence}/`,
    });
    if (!result) return;
    startRowAction(async () => {
      await applyReportSegmentVariants(
        reportGroupId,
        result.edits.map((e) => ({
          segmentId: e.id,
          newVariant: e.newNumberToken,
        }))
      );
    });
  }

  // --- Renumber / sort-chronologically (letters & report segments) ---
  async function handleRenumberLetters() {
    if (!group) return;
    const ok = await confirmDialog({
      title: "Renumber letters sequentially?",
      message:
        "Every letter's variant in this group will be rewritten to a, b, c… in their current order.",
      confirmLabel: "Renumber",
      intent: "destructive",
    });
    if (!ok) return;
    const groupId = group.id;
    startRowAction(async () => {
      await renumberInspectionLettersSequentially(groupId);
    });
  }

  function handleSortLettersChronologically() {
    if (!group) return;
    const groupId = group.id;
    startRowAction(async () => {
      await sortInspectionLettersChronologically(groupId);
    });
  }

  function handleSortLettersById() {
    if (!group) return;
    const groupId = group.id;
    startRowAction(async () => {
      await sortInspectionLettersById(groupId);
    });
  }

  async function handleRenumberSegments() {
    const reportGroupId = segments[0]?.report_group_id;
    if (!reportGroupId) return;
    const ok = await confirmDialog({
      title: "Renumber report segments sequentially?",
      message:
        "Every report segment's variant in this group will be rewritten to i, ii, iii… in their current order.",
      confirmLabel: "Renumber",
      intent: "destructive",
    });
    if (!ok) return;
    startRowAction(async () => {
      await renumberReportSegmentsSequentially(reportGroupId);
    });
  }

  function handleSortSegmentsChronologically() {
    const reportGroupId = segments[0]?.report_group_id;
    if (!reportGroupId) return;
    startRowAction(async () => {
      await sortReportSegmentsChronologically(reportGroupId);
    });
  }

  function handleSortSegmentsById() {
    const reportGroupId = segments[0]?.report_group_id;
    if (!reportGroupId) return;
    startRowAction(async () => {
      await sortReportSegmentsById(reportGroupId);
    });
  }

  function makeGhostActionState(templateId: string): ActionState {
    return {
      id: `ghost-action-${crypto.randomUUID()}`,
      action_template_id: templateId,
      report_segment_id: null,
      next_letter_id: null,
      impact_world_status: 0,
      impact_demerits: 0,
      impact_proletariat: 0,
      impact_gentry: 0,
      impact_epicenter: 0,
      impact_folos: 0,
      impact_emberlyn: 0,
      impact_spokgrad: 0,
      impact_pelico: 0,
      ending_assignments: [],
      updated_at: new Date().toISOString(),
      updated_by: null,
    };
  }

  function handleAddAction(templateId: string) {
    if (!group) return;
    const groupId = group.id;
    if (!selectedId || !templateId) return;
    // Skip if the letter already has this template — either as a real
    // row or an in-flight ghost — to suppress rapid double-clicks that
    // would otherwise enqueue two ghosts (the second server call would
    // fail silently on the partial unique index).
    const realPresent = (letterState?.actions ?? []).some(
      (a) => a.action_template_id === templateId
    );
    const ghostPresent = pendingActionAdds.some(
      (entry) =>
        entry.letterId === selectedId &&
        entry.ghost.action_template_id === templateId
    );
    if (realPresent || ghostPresent) return;
    const ghost = makeGhostActionState(templateId);
    const letterIdAtClick = selectedId;
    setPendingActionAdds((prev) => [
      ...prev,
      { letterId: letterIdAtClick, ghost },
    ]);
    startRowAction(async () => {
      try {
        await addActionFromTemplate(groupId, letterIdAtClick, templateId);
      } catch {
        setPendingActionAdds((prev) =>
          prev.filter((entry) => entry.ghost.id !== ghost.id)
        );
      }
    });
  }

  function handleAddActionGroup(templateGroupId: string) {
    if (!group) return;
    const groupId = group.id;
    if (!selectedId || !templateGroupId) return;
    const letterIdAtClick = selectedId;
    // Spawn one ghost per unused member so the rows appear immediately.
    // "Used" means real-on-letter OR an in-flight ghost — covers rapid
    // double-clicks on the group entry.
    const ghostedTemplateIdsForLetter = new Set(
      pendingActionAdds
        .filter((entry) => entry.letterId === letterIdAtClick)
        .map((entry) => entry.ghost.action_template_id)
        .filter((id): id is string => !!id)
    );
    const realPresent = new Set(
      (letterState?.actions ?? [])
        .map((a) => a.action_template_id)
        .filter((id): id is string => !!id)
    );
    const memberTemplateIds = templates
      .filter((t) => t.group_id === templateGroupId)
      .map((t) => t.id)
      .filter(
        (id) => !realPresent.has(id) && !ghostedTemplateIdsForLetter.has(id)
      );
    if (memberTemplateIds.length === 0) return;
    const ghosts = memberTemplateIds.map((id) => makeGhostActionState(id));
    const entries = ghosts.map((g) => ({
      letterId: letterIdAtClick,
      ghost: g,
    }));
    setPendingActionAdds((prev) => [...prev, ...entries]);
    startRowAction(async () => {
      try {
        await addActionsForGroup(groupId, letterIdAtClick, templateGroupId);
      } catch {
        const ghostIds = new Set(ghosts.map((g) => g.id));
        setPendingActionAdds((prev) =>
          prev.filter((entry) => !ghostIds.has(entry.ghost.id))
        );
      }
    });
  }

  function handleDuplicateAction(actionId: string) {
    startRowAction(async () => {
      await duplicateAction(actionId);
    });
  }

  async function handleDeleteAction(actionId: string) {
    if (!group) return;
    const groupId = group.id;
    const ok = await confirmDialog({
      title: "Delete action?",
      message: "The action will be permanently removed.",
      confirmLabel: "Delete",
      intent: "destructive",
    });
    if (!ok) return;
    startRowAction(async () => {
      await deleteActionRow(groupId, actionId);
    });
  }

  // Post-confirm delete handler — callers MUST gate this behind a confirm
  // dialog (LetterSegmentCard does). The row-deleting broadcast is fired
  // unconditionally here, so calling it without a prior confirm would
  // poison pendingDeletersRef with an entry for a delete that never lands.
  function handleDeleteSegment(segmentId: string) {
    sendBroadcast("row-deleting", { id: segmentId, by: presenceUser?.profile?.displayName ?? presenceUser?.email ?? "Someone" });
    startRowAction(async () => {
      await deleteReportSegment(segmentId);
      setSelectedSegmentId(null);
      setView("actions");
    });
  }

  const [heroDialogRole, setHeroDialogRole] = useState<
    "sender" | "receiver" | null
  >(null);
  const [editingCitizen, setEditingCitizen] = useState<Citizen | null>(null);

  async function handleEditCitizen(fields: {
    first_name: string;
    last_name: string;
    citizen_id: string | null;
    city_id: string | null;
    nation_id: string | null;
    middle_name: string | null;
    honorific: string | null;
    title: string | null;
    suffix: string | null;
    name_display_format: string | null;
    address_line: string | null;
  }) {
    if (!editingCitizen) return;
    await updateCitizen({ id: editingCitizen.id, ...fields });
    const patched: Citizen = {
      ...editingCitizen,
      first_name: fields.first_name,
      last_name: fields.last_name,
      citizen_id: fields.citizen_id,
      city_id: fields.city_id,
      nation_id: fields.nation_id,
      middle_name: fields.middle_name,
      honorific: fields.honorific,
      title: fields.title,
      suffix: fields.suffix,
      name_display_format: fields.name_display_format,
      address_line: fields.address_line,
    };
    setHeroes((prev) =>
      prev
        .map((h) => (h.id === patched.id ? patched : h))
        .sort((a, b) => citizenFullName(a).localeCompare(citizenFullName(b)))
    );
    setEditingCitizen(null);
  }

  async function handleCreateHero(fields: {
    first_name: string;
    last_name: string;
    citizen_id: string | null;
    city_id: string | null;
    nation_id: string | null;
    middle_name: string | null;
    honorific: string | null;
    title: string | null;
    suffix: string | null;
    name_display_format: string | null;
    address_line: string | null;
  }) {
    const row = await quickCreateCitizen({
      first_name: fields.first_name,
      last_name: fields.last_name,
      type: "hero",
      citizen_id: fields.citizen_id,
      city_id: fields.city_id,
      nation_id: fields.nation_id,
      middle_name: fields.middle_name,
      honorific: fields.honorific,
      title: fields.title,
      suffix: fields.suffix,
      name_display_format: fields.name_display_format,
      address_line: fields.address_line,
    });
    const created: Citizen = {
      id: row.id,
      first_name: row.first_name,
      last_name: row.last_name,
      middle_name: row.middle_name ?? null,
      honorific: row.honorific ?? null,
      title: row.title ?? null,
      suffix: row.suffix ?? null,
      name_display_format: row.name_display_format ?? null,
      address_line: row.address_line ?? null,
      type: row.type,
      citizen_id: row.citizen_id,
      nation_id: row.nation_id,
      city_id: row.city_id,
      notes: row.notes ?? null,
    };
    setHeroes((prev) =>
      [...prev, created].sort((a, b) => citizenFullName(a).localeCompare(citizenFullName(b)))
    );
    if (heroDialogRole === "sender") {
      updateLetter({ sender_citizen_id: created.id });
    } else if (heroDialogRole === "receiver") {
      updateLetter({ receiver_citizen_id: created.id });
    }
    setHeroDialogRole(null);
  }

  const currentStoryline =
    storylineById.get(groupState.storyline_id) ??
    (selectedStorylineId ? storylineById.get(selectedStorylineId) : undefined);

  /** The storyline the inspector panel (slot 1) is currently bound to. */
  const inspectorStoryline = selectedStorylineId
    ? storylineById.get(selectedStorylineId) ?? null
    : group
      ? storylineById.get(group.storyline_id) ?? null
      : null;

  const selectedLetter = selectedId
    ? letters.find((l) => l.id === selectedId)
    : null;
  const selectedSegment = selectedSegmentId
    ? segments.find((s) => s.id === selectedSegmentId)
    : null;

  // Next-letter targets: every letter in the current letter's storyline
  // that delivers on the SOONEST day strictly after it. Multi-piece
  // letters collapse to one row per (group, variant), lowest piece. Empty
  // when the current letter has no resolved effective day.
  const nextDayLetters = useMemo(() => {
    const cur = selectedLetter;
    if (!cur?.effective_day_id) return [] as InspectionLetterView[];
    const dayNumberById = new Map(days.map((d) => [d.id, d.number]));
    const curNumber = dayNumberById.get(cur.effective_day_id);
    if (curNumber === undefined) return [] as InspectionLetterView[];
    const later = allLetters.filter((l) => {
      if (l.storyline_id !== cur.storyline_id) return false;
      if (!l.effective_day_id) return false;
      const n = dayNumberById.get(l.effective_day_id);
      return n !== undefined && n > curNumber;
    });
    if (later.length === 0) return [] as InspectionLetterView[];
    const soonest = Math.min(
      ...later.map((l) => dayNumberById.get(l.effective_day_id as string) as number)
    );
    const seen = new Map<string, InspectionLetterView>();
    for (const l of later) {
      if (dayNumberById.get(l.effective_day_id as string) !== soonest) continue;
      const k = `${l.letter_group_id}:${l.variant ?? ""}`;
      const existing = seen.get(k);
      if (!existing || (l.piece ?? 0) < (existing.piece ?? 0)) {
        seen.set(k, l);
      }
    }
    return Array.from(seen.values()).sort((a, b) => {
      const ga = a.group_sequence ?? 0;
      const gb = b.group_sequence ?? 0;
      if (ga !== gb) return ga - gb;
      return (a.variant ?? "").localeCompare(b.variant ?? "");
    });
  }, [allLetters, days, selectedLetter]);

  // Publish workspace peer userIds so the global AppPresence stack
  // (othersOnly) can dedupe — peers on the letters-workspace channel get
  // hidden from the elsewhere stack even when their app-presence track has
  // drifted (multi-tab / mid-navigation race).
  useClaimWorkspacePeers(peers.map((p) => p.userId));

  // Publish a single deepest-id segment so the AppPresence popup reads
  // "Inspection > <ID>". Priority: segment report_id → letter content_id →
  // group code (storylineAbbrev + sequence) → storyline abbrev → fallback
  // "Letters". The pathname-derived base is just ["Inspection"] for the
  // letters surface so the final popup is exactly two lines.
  useBreadcrumbExtension(
    (() => {
      const ab = currentStoryline?.abbreviation ?? "";
      const id =
        selectedSegment?.report_id ||
        selectedLetter?.content_id ||
        (group ? `G${ab}${group.sequence}` : null) ||
        ab ||
        "Letters";
      return [id];
    })()
  );

  /**
   * Transform offset (as a percentage of the slide container) that moves
   * the desired panels into the viewport. At wide viewports the slide
   * shows two panels at a time; at narrow viewports it shows one (the
   * rightmost open panel, or the lone panel if only one is open).
   */
  const slideOffset = useMemo(() => {
    const baseByView: Record<typeof view, number> = {
      list: 0,
      group: -(100 / 6),
      main: -(100 / 6) * 2,
      actions: -(100 / 6) * 3,
      segment: -(100 / 6) * 4,
    };
    let offset = baseByView[view];
    if (narrow) {
      // At narrow widths show only the rightmost open panel. For the
      // initial "list" view, that's the storyline inspector when
      // something is selected — otherwise the lone list panel.
      const rightPanelHasContent =
        view !== "list" || !!inspectorStoryline;
      if (rightPanelHasContent) offset -= 100 / 6;
    }
    return offset;
  }, [view, narrow, inspectorStoryline]);

  /**
   * Going-up navigation from the breadcrumb. For each panel that would
   * be closed and is dirty, ask the user (one dialog per panel):
   * Save / Don't save / Cancel. Cancel aborts the entire navigation;
   * Save flushes that panel; Don't save drops its edits.
   * Inner-most panels are asked first so users see them in reading
   * order from the panel they were just on.
   */
  function goToBreadcrumb(level: "root" | "group" | "letter" | "actions") {
    if (level === "root") {
      setSelectedGroupId(null);
      setSelectedStorylineId(null);
      setSelectedId(null);
      setLetterState(null);
      setSelectedSegmentId(null);
      setView("list");
    } else if (level === "group") {
      setSelectedId(null);
      setLetterState(null);
      setSelectedSegmentId(null);
      setView("group");
    } else if (level === "letter") {
      setSelectedSegmentId(null);
      setView("main");
    } else if (level === "actions") {
      setSelectedSegmentId(null);
      setView("actions");
    }
  }

  // Build a userId → location label map for the AvatarStack hover popup.
  // Prefer the peer's focused entity (most precise); fall back to the
  // deepest non-null id in their selection chain. Empty entries fall through
  // to "Idle" inside AvatarStack.
  const peerLocations = useMemo(() => {
    const m = new Map<string, string>();
    // Build labels for peers AND the local user — selfPeer carries the same
    // focus/selection fields, so a single pass produces the location string
    // for both, and the hover popup shows e.g. "Letter L-A1/a" instead of
    // a flat "You" when the local user is editing a specific row.
    const all = selfPeer ? [selfPeer, ...peers] : peers;
    for (const peer of all) {
      const label = (() => {
        // Trust focus only when it agrees with the panel the peer is on —
        // a stale focused field (e.g. an action input still focused after
        // navigating to a report) would otherwise mislabel their location.
        if (peer.focus && focusMatchesView(peer.focus, peer.selection)) {
          const id = peer.focus.recordId;
          switch (peer.focus.table) {
            case "inspection_letters": {
              const l = allLetters.find((x) => x.id === id);
              if (l?.content_id) return `Letter ${l.content_id}`;
              break;
            }
            case "letter_groups": {
              const g = allGroups.find((x) => x.id === id);
              if (g) {
                const s = storylineById.get(g.storyline_id);
                return `Group ${s?.abbreviation ?? ""}${g.sequence}`;
              }
              break;
            }
            case "actions": {
              const a = allActions.find((x) => x.id === id);
              const l = a
                ? allLetters.find((x) => x.id === a.inspection_letter_id)
                : null;
              if (l?.content_id) return `Actions ${l.content_id}`;
              break;
            }
            case "report_segments": {
              const seg = allSegments.find((x) => x.id === id);
              if (seg?.report_id) return `Report ${seg.report_id}`;
              break;
            }
            case "storylines": {
              const s = storylines.find((x) => x.id === id);
              if (s) return `Storyline ${s.name}`;
              break;
            }
          }
        }
        const sel = peer.selection;
        if (sel) {
          if (sel.segmentId) {
            const seg = allSegments.find((x) => x.id === sel.segmentId);
            if (seg?.report_id) return `Report ${seg.report_id}`;
          }
          // Actions panel — the deepest record is the letter, but the peer
          // is on the actions list, not the letter form, so label it as
          // such even when no action field is focused yet.
          if (sel.view === "actions" && sel.letterId) {
            const l = allLetters.find((x) => x.id === sel.letterId);
            if (l?.content_id) return `Actions ${l.content_id}`;
          }
          if (sel.letterId) {
            const l = allLetters.find((x) => x.id === sel.letterId);
            if (l?.content_id) return `Letter ${l.content_id}`;
          }
          if (sel.groupId) {
            const g = allGroups.find((x) => x.id === sel.groupId);
            if (g) {
              const s = storylineById.get(g.storyline_id);
              return `Group ${s?.abbreviation ?? ""}${g.sequence}`;
            }
          }
          if (sel.storylineId) {
            const s = storylines.find((x) => x.id === sel.storylineId);
            if (s) return `Storyline ${s.name}`;
          }
        }
        return null;
      })();
      if (label) m.set(peer.userId, label);
    }
    return m;
  }, [
    peers,
    selfPeer,
    allLetters,
    allGroups,
    allActions,
    allSegments,
    storylines,
    storylineById,
  ]);

  const selfSelection: PresenceSelection = {
    storylineId: selectedStorylineId,
    groupId: selectedGroupId,
    letterId: selectedId,
    segmentId: selectedSegmentId,
    actionId: view === "actions" ? selectedActionId : null,
    view,
  };

  // Jump to the peer's panel by applying their selection chain to local state.
  // Mirrors the panel-history snapshot apply path (back/forward navigation).
  function jumpToPeer(peer: PresencePeer) {
    const sel = peer.selection;
    if (!sel) return;
    applyingPanelSnapshot.current = true;
    setSelectedStorylineId(sel.storylineId);
    setSelectedGroupId(sel.groupId);
    setSelectedId(sel.letterId);
    setSelectedSegmentId(sel.segmentId);
    setView(
      (sel.view as "list" | "group" | "main" | "actions" | "segment") ?? "list"
    );
  }

  return (
    <div className="relative flex flex-col gap-6">
      {isControlled ? (
        // In controlled mode the parent surface owns the avatar chrome
        // (graph header). The internal floating stack only renders when
        // no parent provider is wrapping us — i.e. a standalone embed
        // that hasn't adopted the `presenceProvided` contract.
        !presenceProvided && (peers.length > 0 || !!selfPeer) ? (
          <div className="absolute right-2 top-2 z-10">
            <AvatarStack
              peers={peers}
              self={selfPeer}
              selfSelection={selfSelection}
              peerLocations={peerLocations}
              onAvatarClick={jumpToPeer}
              onSelfClick={() => router.push("/settings")}
              narrow={narrow}
            />
          </div>
        ) : null
      ) : (
      <div className="flex flex-wrap items-center gap-1 border-b border-border pb-3 font-mono text-sm text-muted-foreground">
        <BreadcrumbLink
          onClick={() => goToBreadcrumb("root")}
          color="#ffffff"
          icon={<IconMailOpened size={13} aria-hidden />}
        >
          Inspection Letters
        </BreadcrumbLink>
        {currentStoryline ? (
          <>
            <ChevronRight size={12} aria-hidden className="opacity-50" />
            <BreadcrumbPill
              onClick={() => goToBreadcrumb("group")}
              active={!group && view === "list"}
            >
              <StorylinePill storyline={currentStoryline} />
            </BreadcrumbPill>
          </>
        ) : null}
        {group ? (
          <>
            <ChevronRight size={12} aria-hidden className="opacity-50" />
            <BreadcrumbPill
              onClick={() => goToBreadcrumb("group")}
              active={view === "group"}
            >
              <LetterGroupPill
                storyline={currentStoryline}
                sequence={group.sequence}
              />
            </BreadcrumbPill>
          </>
        ) : null}
        {selectedLetter ? (
          <>
            <ChevronRight size={12} aria-hidden className="opacity-50" />
            <BreadcrumbPill
              onClick={() => goToBreadcrumb("letter")}
              active={view === "main"}
            >
              <InspectionLetterPill
                storyline={currentStoryline}
                contentId={selectedLetter.content_id}
              />
            </BreadcrumbPill>
          </>
        ) : null}
        {(view === "actions" || view === "segment") && selectedLetter ? (
          <>
            <ChevronRight size={12} aria-hidden className="opacity-50" />
            <BreadcrumbLink
              onClick={() => goToBreadcrumb("actions")}
              active={view === "actions"}
              color="#ffffff"
              icon={<IconBolt size={12} aria-hidden />}
            >
              Actions
            </BreadcrumbLink>
          </>
        ) : null}
        {selectedSegment ? (
          <>
            <ChevronRight size={12} aria-hidden className="opacity-50" />
            <BreadcrumbPill active={view === "segment"}>
              <ReportSegmentPill
                storyline={currentStoryline}
                reportId={selectedSegment.report_id}
              />
            </BreadcrumbPill>
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {/* Global elsewhere-stack — renders LEFT of the self avatar so the
              user is always rightmost. This page has no PageHeader, so
              without this mount the global AppPresence never renders on
              /inspection/letters. othersOnly filters out same-parent-page
              peers so they don't duplicate the workspace stack. */}
          {presenceUser ? (
            <AppPresence
              userId={presenceUser.userId}
              email={presenceUser.email}
              profile={presenceUser.profile}
              othersOnly
            />
          ) : null}
          {/* Workspace-scoped stack (focus rings + per-letter location +
              self avatar). `narrow` flows in so sharesPanel uses the
              "visible slot only" comparison when the local viewport is
              showing one panel at a time. */}
          <AvatarStack
            peers={peers}
            self={selfPeer}
            selfSelection={selfSelection}
            peerLocations={peerLocations}
            onAvatarClick={jumpToPeer}
            onSelfClick={() => router.push("/settings")}
            narrow={narrow}
          />
        </div>
      </div>
      )}

      <LetterStatusProvider
        letterId={letterState?.id ?? null}
        value={
          letterState
            ? letters.find((l) => l.id === letterState.id)?.status ?? null
            : null
        }
      >
      <div className="relative overflow-hidden">
        <div
          className={cn(
            "flex",
            // Snap (no transition) when embedded in the graph — sliding
            // across intermediate slots would briefly expose their
            // dashed empty-state placeholders.
            forceNarrow ? null : "transition-transform duration-150 ease-out",
            narrow ? "w-[600%]" : "w-[600%] lg:w-[300%]"
          )}
          style={{ transform: `translateX(${slideOffset}%)` }}
        >
        {/* Slot 0 — storylines list (always). */}
        <div className={cn("flex w-1/6 shrink-0 flex-col gap-4", narrow ? null : "px-3")}>
          <StorylinesListPanel
            storylines={storylines}
            groups={allGroups}
            letters={allLetters}
            days={days}
            selectedGroupId={selectedGroupId}
            selectedLetterId={selectedId}
            selectedStorylineId={selectedStorylineId}
            onSelectGroup={(id) => selectGroup(id)}
            onSelectLetter={(id) => selectLetterFromList(id)}
            onOpenStoryline={(id) => selectStoryline(id)}
          />
        </div>

        {/* Slot 1 — storyline inspector (for selectedStorylineId, or the
            parent of the currently-open letter group). */}
        <div className={cn("flex w-1/6 shrink-0 flex-col gap-4", narrow ? null : "px-3")}>
          {inspectorStoryline ? (
            <StorylineInspector
              key={inspectorStoryline.id}
              storyline={inspectorStoryline}
              groups={allGroups.filter(
                (g) => g.storyline_id === inspectorStoryline.id
              )}
              allLetters={allLetters}
              days={days}
              selectedGroupId={selectedGroupId}
              onBack={() =>
                group
                  ? selectStoryline(group.storyline_id)
                  : selectStoryline(null)
              }
              onSelectGroup={(id) => selectGroup(id)}
              onCreateGroup={(created) => {
                // Optimistically seed the mirror with the new row so
                // `group = allGroups.find(...)` resolves on the very
                // next render and slot 2 doesn't go blank while the
                // RSC refetch is in flight. The subsequent
                // revalidatePath / router.refresh both reseed to the
                // same canonical row — idempotent.
                setAllGroups((prev) =>
                  prev.some((g) => g.id === created.id)
                    ? prev
                    : [...prev, created]
                );
                selectGroup(created.id);
              }}
              onDeselectGroup={() =>
                selectStoryline(inspectorStoryline.id)
              }
              onConfirmDialog={confirmDialog}
            />
          ) : null}
        </div>

        {/* Slot 2 — letter group card (letters list + report segments
            list). Hidden placeholder when no group is selected. */}
        <div className={cn("flex w-1/6 shrink-0 flex-col gap-4", narrow ? null : "px-3")}>
          {!group ? null : (
          <>
          <div className="rounded-md border border-border bg-card">
            <PanelHeader
              title="Letter Group"
              icon={<Mails size={14} aria-hidden className="text-muted-foreground/70" />}
              dirty={false}
              showSaved={!!group}
              menu={
                <OverflowMenu
                  items={[
                    {
                      label: "Edit ID",
                      icon: <Hash size={12} aria-hidden />,
                      onClick: handleEditGroupId,
                    },
                    {
                      label: "Delete Letter Group",
                      intent: "destructive",
                      icon: <Trash2 size={12} aria-hidden />,
                      onClick: handleDeleteGroup,
                    },
                  ]}
                />
              }
            />
            <div className="p-4">
              <div className="mb-3 flex items-center gap-2">
                <BackLink onNavigate={() => selectGroup(null)} />
                <LetterGroupPill
                  storyline={currentStoryline}
                  sequence={group.sequence}
                />
                <FieldHighlight
                  peers={peers}
                  focusKey={groupNameFocus}
                  className="flex-1"
                >
                  <Input
                    value={groupState.name}
                    onChange={(e) => {
                      updateGroup("name", e.target.value);
                      groupNameField.set(e.target.value);
                    }}
                    onFocus={groupNameField.onFocus}
                    onBlur={groupNameField.onBlur}
                    placeholder="Group name"
                    className={cn(
                      "h-7 w-full px-1 text-base font-semibold text-foreground",
                      GHOST_FIELD
                    )}
                  />
                </FieldHighlight>
              </div>
              <div className="grid grid-cols-6 gap-3">
                <div className="col-span-6 flex flex-col gap-1">
                  <Label>Delivery day</Label>
                  <FieldHighlight peers={peers} focusKey={groupDayFocus}>
                    <div
                      onFocus={groupDayField.onFocus}
                      onBlur={groupDayField.onBlur}
                    >
                      <DaySelect
                        value={groupState.delivery_day_id ?? ""}
                        days={days}
                        onChange={(v) => {
                          updateGroup("delivery_day_id", v || null);
                          groupDayField.set(v || null);
                        }}
                        className={cn("h-8", GHOST_FIELD)}
                      />
                    </div>
                  </FieldHighlight>
                </div>
                <div className="col-span-6 flex flex-col gap-1">
                  <Label>Notes</Label>
                  <FieldHighlight peers={peers} focusKey={groupNotesFocus}>
                    <AutoTextarea
                      value={groupState.notes ?? ""}
                      onChange={(e) => {
                        updateGroup("notes", e.target.value || null);
                        groupNotesField.set(e.target.value || null);
                      }}
                      onFocus={groupNotesField.onFocus}
                      onBlur={groupNotesField.onBlur}
                      minRows={2}
                      className={GHOST_FIELD}
                    />
                  </FieldHighlight>
                </div>
              </div>

              <div className="mt-4 rounded-md border border-border">
            <div className="flex h-10 items-center gap-2 rounded-t-md border-b border-border bg-white/[0.04] px-3">
              <MailOpen
                size={14}
                aria-hidden
                className="text-muted-foreground/70"
              />
              <span className="font-mono text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Letters
              </span>
              <div className="ml-auto flex items-center gap-2">
                <ReorderControls
                  active={!listLocked}
                  pending={rowPending}
                  onToggle={() => {
                    if (listLocked) {
                      setListLocked(false);
                    } else {
                      setListLocked(true);
                      setOrderOverride(null);
                      setDragIndex(null);
                    }
                  }}
                />
                <OverflowMenu
                  items={[
                    ...[1, 2, 3].map((n) => ({
                      label: n === 1 ? "Letter" : `${n} Letters`,
                      icon: (
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden>+</span>
                          <MailOpen size={11} aria-hidden />
                        </span>
                      ),
                      onClick: () => handleAddLetters(n),
                    })),
                    { separator: true },
                    {
                      label: "Sort by Day",
                      icon: <Calendar size={12} aria-hidden />,
                      onClick: handleSortLettersChronologically,
                    },
                    {
                      label: "Sort by ID",
                      icon: <Hash size={12} aria-hidden />,
                      onClick: handleSortLettersById,
                    },
                    { separator: true },
                    {
                      label: "Renumber Letters",
                      icon: <ArrowDownWideNarrow size={12} aria-hidden />,
                      onClick: handleRenumberLetters,
                    },
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-col overflow-hidden rounded-b-md">
              {(() => {
                // Build a display list: if we have an orderOverride, reconstruct
                // a letter list from it, then group into slots. Otherwise use
                // the server-ordered letters directly.
                const displayLetters: OptLetter[] = orderOverride
                  ? (orderOverride
                      .map((id) => letters.find((x) => x.id === id))
                      .filter(Boolean) as OptLetter[])
                  : (letters as OptLetter[]);

                // Optimistic ghost letters are rendered before slot grouping.
                const ghosts = displayLetters.filter(
                  (l) => (l as OptLetter).__optimistic
                );
                const realLetters = displayLetters.filter(
                  (l) => !(l as OptLetter).__optimistic
                );

                // Group real letters into piece-group and standalone slots.
                const slots = groupLettersByPieceGroup(realLetters);

                // For drag-reorder we need a flat index that maps to the slot list.
                // Dragging moves slots (not individual letters within a piece group).
                const rows: React.ReactNode[] = [];

                ghosts.forEach((l) => {
                  rows.push(
                    <div
                      key={l.id}
                      className="flex items-center gap-2 border-t border-border px-3 py-2 first:border-t-0 opacity-60 italic pointer-events-none"
                    >
                      <CreatingPill />
                    </div>
                  );
                });

                slots.forEach((slot, slotIndex) => {
                  const isGhost = !listLocked && dragIndex === slotIndex;

                  if (slot.kind === "pieceGroup") {
                    const { key: bucketKey, variant, letterGroupId, members } = slot;
                    const pgBucketKey = `piece-group:${letterGroupId}:${variant}`;
                    const pgOpen = openBuckets.has(pgBucketKey);
                    const firstMember = members[0];

                    rows.push(
                      <div
                        key={bucketKey}
                        draggable={!listLocked}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          dragRafRef.current = requestAnimationFrame(() => {
                            dragRafRef.current = null;
                            setDragIndex(slotIndex);
                          });
                        }}
                        onDragOver={(e) => {
                          if (listLocked || dragIndex === null) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragIndex === slotIndex) return;
                          const current =
                            orderOverride ?? letters.map((x) => x.id);
                          const next = current.slice();
                          const [moved] = next.splice(dragIndex, 1);
                          next.splice(slotIndex, 0, moved);
                          setOrderOverride(next);
                          setDragIndex(slotIndex);
                        }}
                        onDrop={(e) => e.preventDefault()}
                        onDragEnd={() => {
                          if (dragRafRef.current !== null) {
                            cancelAnimationFrame(dragRafRef.current);
                            dragRafRef.current = null;
                          }
                          setDragIndex(null);
                          if (listLocked || !orderOverride) return;
                          const serverIds = letters.map((x) => x.id);
                          const unchanged =
                            serverIds.length === orderOverride.length &&
                            serverIds.every(
                              (id, idx) => id === orderOverride[idx]
                            );
                          if (unchanged) return;
                          const final = orderOverride;
                          const gId = group.id;
                          startRowAction(async () => {
                            await reorderInspectionLetters(gId, final);
                          });
                        }}
                        className={cn(
                          "border-t border-border first:border-t-0",
                          isGhost && "opacity-60",
                          !listLocked && "cursor-grab active:cursor-grabbing"
                        )}
                      >
                        {isGhost ? (
                          <div
                            aria-hidden
                            className="flex items-center gap-2 px-3 py-2"
                          >
                            <div className="h-6 flex-1 rounded-sm bg-accent/10" />
                          </div>
                        ) : (
                          <>
                            {/* Piece-group header row */}
                            <div className="group/pgrow flex items-center gap-2 px-3 py-2">
                              {!listLocked ? (
                                <span
                                  aria-hidden
                                  className="text-muted-foreground"
                                  title="Drag to reorder"
                                >
                                  ⋮⋮
                                </span>
                              ) : null}
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenBuckets((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(pgBucketKey))
                                      next.delete(pgBucketKey);
                                    else next.add(pgBucketKey);
                                    return next;
                                  })
                                }
                                className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
                                aria-expanded={pgOpen}
                                aria-label={
                                  pgOpen
                                    ? "Collapse piece group"
                                    : "Expand piece group"
                                }
                              >
                                <ChevronDown
                                  size={12}
                                  aria-hidden
                                  className={cn(
                                    "transition-transform",
                                    !pgOpen && "-rotate-90"
                                  )}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenBuckets((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(pgBucketKey))
                                      next.delete(pgBucketKey);
                                    else next.add(pgBucketKey);
                                    return next;
                                  })
                                }
                                disabled={!listLocked}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-grab"
                                aria-label={
                                  pgOpen
                                    ? "Collapse piece group"
                                    : "Expand piece group"
                                }
                              >
                                <InspectionLetterPill
                                  storyline={currentStoryline}
                                  contentId={
                                    firstMember
                                      ? `${pieceGroupContentId(firstMember)} (${members.length})`
                                      : variant
                                  }
                                />
                                {/* Collapsed-folder summary mirrors what the
                                    first piece would show in its own row, so
                                    a glance at the header tells the user what
                                    the group is about without expanding. */}
                                <span className="min-w-0 flex-1 truncate text-xs">
                                  {firstMember?.summary || (
                                    <span className="text-muted-foreground italic">
                                      (no summary)
                                    </span>
                                  )}
                                </span>
                              </button>
                              {listLocked ? (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="shrink-0 opacity-0 transition-opacity group-hover/pgrow:opacity-100"
                                >
                                  <OverflowMenu
                                    items={[
                                      {
                                        label: "Sort by ID",
                                        icon: (
                                          <Hash size={12} aria-hidden />
                                        ),
                                        onClick: () =>
                                          handleSortPiecesById(variant),
                                      },
                                      {
                                        label: "Renumber pieces",
                                        icon: (
                                          <ArrowDownWideNarrow
                                            size={12}
                                            aria-hidden
                                          />
                                        ),
                                        onClick: () =>
                                          handleRenumberPieces(variant),
                                      },
                                      {
                                        label: "Duplicate",
                                        icon: (
                                          <Copy size={12} aria-hidden />
                                        ),
                                        onClick: () =>
                                          handleDuplicatePieceGroup(variant),
                                      },
                                      {
                                        label: "Delete",
                                        intent: "destructive",
                                        icon: (
                                          <Trash2 size={12} aria-hidden />
                                        ),
                                        onClick: () =>
                                          handleDeletePieceGroup(variant),
                                      },
                                    ]}
                                  />
                                </div>
                              ) : null}
                            </div>
                            {/* Expanded piece member rows */}
                            {pgOpen
                              ? members.map((m) => {
                                  const memberActive = m.id === selectedId;
                                  return (
                                    <div
                                      key={m.id}
                                      className={cn(
                                        "group/row flex items-center gap-2 border-t border-border pl-14 pr-3 py-1.5",
                                        memberActive
                                          ? "bg-accent/40"
                                          : "hover:bg-accent/15"
                                      )}
                                    >
                                      <StatusDot status={m.status} className="shrink-0" />
                                      <button
                                        type="button"
                                        onClick={() => selectLetter(m.id)}
                                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                      >
                                        <InspectionLetterPill
                                          storyline={currentStoryline}
                                          contentId={m.content_id}
                                        />
                                        <span className="min-w-0 flex-1 truncate text-xs">
                                          {m.summary || (
                                            <span className="text-muted-foreground italic">
                                              (no summary)
                                            </span>
                                          )}
                                        </span>
                                      </button>
                                      {(() => {
                                        const stats = letterActionStats.get(
                                          m.id
                                        );
                                        const aC = stats?.a ?? 0;
                                        const rC = stats?.r ?? 0;
                                        const nC = stats?.n ?? 0;
                                        if (aC === 0) {
                                          return (
                                            <span
                                              aria-hidden
                                              className="ml-auto inline-block w-10 shrink-0"
                                            />
                                          );
                                        }
                                        return (
                                          <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                                            <span className="flex items-center gap-0.5">
                                              <IconBolt
                                                size={11}
                                                aria-hidden
                                              />
                                              {aC}
                                            </span>
                                            {rC > 0 && rC < aC ? (
                                              <span className="flex items-center gap-0.5">
                                                <Megaphone
                                                  size={11}
                                                  aria-hidden
                                                />
                                                {rC}
                                              </span>
                                            ) : null}
                                            {nC > 0 && nC < aC ? (
                                              <span className="flex items-center gap-0.5">
                                                <MailCheck
                                                  size={11}
                                                  aria-hidden
                                                />
                                                {nC}
                                              </span>
                                            ) : null}
                                          </span>
                                        );
                                      })()}
                                      {deliveryBadge(
                                        m.delivery_day_override_id,
                                        m.effective_day_id
                                      )}
                                      {listLocked ? (
                                        <div
                                          onClick={(e) => e.stopPropagation()}
                                          className={cn(
                                            "shrink-0 transition-opacity",
                                            memberActive
                                              ? "opacity-100"
                                              : "opacity-0 group-hover/row:opacity-100"
                                          )}
                                        >
                                          <OverflowMenu
                                            items={[
                                              {
                                                label: "Piece",
                                                icon: (
                                                  <Plus
                                                    size={12}
                                                    aria-hidden
                                                  />
                                                ),
                                                onClick: () =>
                                                  handleAddPiece(m.id),
                                              },
                                              { separator: true },
                                              {
                                                label: "Edit Variant ID",
                                                icon: (
                                                  <Hash
                                                    size={12}
                                                    aria-hidden
                                                  />
                                                ),
                                                onClick: () =>
                                                  handleEditLetterId(m.id),
                                              },
                                              {
                                                label: "Edit Piece ID",
                                                icon: (
                                                  <Hash
                                                    size={12}
                                                    aria-hidden
                                                  />
                                                ),
                                                onClick: () =>
                                                  handleEditPieceId(m.id),
                                              },
                                              {
                                                label: "Extract from group",
                                                icon: (
                                                  <Replace
                                                    size={12}
                                                    aria-hidden
                                                  />
                                                ),
                                                onClick: () =>
                                                  handleExtractLetter(m.id),
                                              },
                                              {
                                                label: "Duplicate",
                                                icon: (
                                                  <Copy
                                                    size={12}
                                                    aria-hidden
                                                  />
                                                ),
                                                onClick: () =>
                                                  handleDuplicateLetter(m.id),
                                              },
                                              {
                                                label: "Delete",
                                                intent: "destructive",
                                                icon: (
                                                  <Trash2
                                                    size={12}
                                                    aria-hidden
                                                  />
                                                ),
                                                onClick: () =>
                                                  handleDeleteLetter(m.id),
                                              },
                                            ]}
                                          />
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })
                              : null}
                          </>
                        )}
                      </div>
                    );
                  } else {
                    // Standalone letter slot
                    const l = slot.letter;
                    const active = l.id === selectedId;
                    rows.push(
                      <div
                        key={l.id}
                        draggable={!listLocked}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          dragRafRef.current = requestAnimationFrame(() => {
                            dragRafRef.current = null;
                            setDragIndex(slotIndex);
                          });
                        }}
                        onDragOver={(e) => {
                          if (listLocked || dragIndex === null) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragIndex === slotIndex) return;
                          const current =
                            orderOverride ?? letters.map((x) => x.id);
                          const next = current.slice();
                          const [moved] = next.splice(dragIndex, 1);
                          next.splice(slotIndex, 0, moved);
                          setOrderOverride(next);
                          setDragIndex(slotIndex);
                        }}
                        onDrop={(e) => e.preventDefault()}
                        onDragEnd={() => {
                          if (dragRafRef.current !== null) {
                            cancelAnimationFrame(dragRafRef.current);
                            dragRafRef.current = null;
                          }
                          setDragIndex(null);
                          if (listLocked || !orderOverride) return;
                          const serverIds = letters.map((x) => x.id);
                          const unchanged =
                            serverIds.length === orderOverride.length &&
                            serverIds.every(
                              (id, idx) => id === orderOverride[idx]
                            );
                          if (unchanged) return;
                          const final = orderOverride;
                          const gId = group.id;
                          startRowAction(async () => {
                            await reorderInspectionLetters(gId, final);
                          });
                        }}
                        className={cn(
                          "group/row flex items-center gap-2 border-t border-border px-3 py-2 first:border-t-0",
                          isGhost
                            ? null
                            : active
                              ? "bg-accent/40"
                              : "hover:bg-accent/15",
                          !listLocked && "cursor-grab active:cursor-grabbing"
                        )}
                      >
                        {isGhost ? (
                          <div
                            aria-hidden
                            className="h-6 flex-1 rounded-sm bg-accent/10"
                          />
                        ) : (
                          <>
                            {!listLocked ? (
                              <span
                                aria-hidden
                                className="text-muted-foreground"
                                title="Drag to reorder"
                              >
                                ⋮⋮
                              </span>
                            ) : null}
                            <StatusDot status={l.status} className="shrink-0" />
                            <button
                              type="button"
                              onClick={() => selectLetter(l.id)}
                              disabled={!listLocked}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-grab"
                            >
                              <InspectionLetterPill
                                storyline={currentStoryline}
                                contentId={l.content_id}
                              />
                              <span className="min-w-0 flex-1 truncate text-xs">
                                {l.summary || (
                                  <span className="text-muted-foreground italic">
                                    (no summary)
                                  </span>
                                )}
                              </span>
                            </button>
                            {/* Stats come BEFORE the day; an empty placeholder
                                with the same min-width prevents the day pill
                                from shifting when a row has no actions. The
                                report (📢) / next-letter (✉) counts only
                                render when they're INCOMPLETE — every action
                                already carrying both is implied by the total. */}
                            {(() => {
                              const stats = letterActionStats.get(l.id);
                              const aC = stats?.a ?? 0;
                              const rC = stats?.r ?? 0;
                              const nC = stats?.n ?? 0;
                              if (aC === 0) {
                                return (
                                  <span
                                    aria-hidden
                                    className="ml-auto inline-block w-10 shrink-0"
                                  />
                                );
                              }
                              return (
                                <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                                  <span className="flex items-center gap-0.5">
                                    <IconBolt size={11} aria-hidden />
                                    {aC}
                                  </span>
                                  {rC > 0 && rC < aC ? (
                                    <span className="flex items-center gap-0.5">
                                      <Megaphone size={11} aria-hidden />
                                      {rC}
                                    </span>
                                  ) : null}
                                  {nC > 0 && nC < aC ? (
                                    <span className="flex items-center gap-0.5">
                                      <MailCheck size={11} aria-hidden />
                                      {nC}
                                    </span>
                                  ) : null}
                                </span>
                              );
                            })()}
                            {deliveryBadge(
                              l.delivery_day_override_id,
                              l.effective_day_id
                            )}
                            {listLocked ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className={cn(
                                  "shrink-0 transition-opacity",
                                  active
                                    ? "opacity-100"
                                    : "opacity-0 group-hover/row:opacity-100"
                                )}
                              >
                                <OverflowMenu
                                  items={[
                                    {
                                      label: "Piece",
                                      icon: <Plus size={12} aria-hidden />,
                                      onClick: () => handleAddPiece(l.id),
                                    },
                                    { separator: true },
                                    {
                                      label: "Edit ID",
                                      icon: <Hash size={12} aria-hidden />,
                                      onClick: () =>
                                        handleEditLetterId(l.id),
                                    },
                                    {
                                      label: "Duplicate",
                                      icon: <Copy size={12} aria-hidden />,
                                      onClick: () =>
                                        handleDuplicateLetter(l.id),
                                    },
                                    {
                                      label: "Delete",
                                      intent: "destructive",
                                      icon: (
                                        <Trash2 size={12} aria-hidden />
                                      ),
                                      onClick: () =>
                                        handleDeleteLetter(l.id),
                                    },
                                  ]}
                                />
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  }
                });

                if (letters.length === 0) {
                  rows.push(
                    <p
                      key="empty"
                      className="px-4 py-4 text-center text-sm text-muted-foreground"
                    >
                      No letters in this group yet.
                    </p>
                  );
                }

                return rows;
              })()}
            </div>
              </div>

              <div className="mt-3 rounded-md border border-border">
            <div className="flex h-10 items-center gap-2 rounded-t-md border-b border-border bg-white/[0.04] px-3">
              <Megaphone
                size={14}
                aria-hidden
                className="text-muted-foreground/70"
              />
              <span className="font-mono text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Report segments
              </span>
              <div className="ml-auto flex items-center gap-2">
                <ReorderControls
                  active={!segmentListLocked}
                  pending={rowPending}
                  onToggle={() => {
                    if (segmentListLocked) {
                      setSegmentListLocked(false);
                    } else {
                      setSegmentListLocked(true);
                      setSegmentOrderOverride(null);
                      setSegmentDragIndex(null);
                    }
                  }}
                />
                <OverflowMenu
                  items={[
                    ...[1, 2, 3].map((n) => ({
                      label:
                        n === 1 ? "Report Segment" : `${n} Report Segments`,
                      icon: (
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden>+</span>
                          <Megaphone size={11} aria-hidden />
                        </span>
                      ),
                      onClick: () => handleAddSegments(n),
                    })),
                    { separator: true },
                    {
                      label: "Sort by Day",
                      icon: <Calendar size={12} aria-hidden />,
                      onClick: handleSortSegmentsChronologically,
                    },
                    {
                      label: "Sort by ID",
                      icon: <Hash size={12} aria-hidden />,
                      onClick: handleSortSegmentsById,
                    },
                    { separator: true },
                    {
                      label: "Renumber Report Segments",
                      icon: <ArrowDownWideNarrow size={12} aria-hidden />,
                      onClick: handleRenumberSegments,
                    },
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-col overflow-hidden rounded-b-md">
              {(segmentOrderOverride
                ? (segmentOrderOverride
                    .map((id) => segments.find((x) => x.id === id))
                    .filter(Boolean) as OptSegment[])
                : segments
              ).map((seg, i) => {
                // Ghost rows (optimistic creates) render as a simple
                // non-interactive placeholder.
                if ((seg as OptSegment).__optimistic) {
                  return (
                    <div
                      key={seg.id}
                      className="flex items-center gap-2 border-t border-border px-3 py-2 first:border-t-0 opacity-60 italic pointer-events-none"
                    >
                      <CreatingPill />
                    </div>
                  );
                }
                const active = seg.id === selectedSegmentId;
                const preview = (seg.summary ?? "").trim();
                const isGhost =
                  !segmentListLocked && segmentDragIndex === i;
                return (
                  <div
                    key={seg.id}
                    draggable={!segmentListLocked}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      // Defer blanking the in-list row by a frame so the
                      // browser captures the drag image (which travels with
                      // the cursor) while the row still has its content.
                      segmentDragRafRef.current = requestAnimationFrame(() => {
                        segmentDragRafRef.current = null;
                        setSegmentDragIndex(i);
                      });
                    }}
                    onDragOver={(e) => {
                      if (segmentListLocked || segmentDragIndex === null)
                        return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (segmentDragIndex === i) return;
                      const current =
                        segmentOrderOverride ?? segments.map((x) => x.id);
                      const next = current.slice();
                      const [moved] = next.splice(segmentDragIndex, 1);
                      next.splice(i, 0, moved);
                      setSegmentOrderOverride(next);
                      setSegmentDragIndex(i);
                    }}
                    onDrop={(e) => e.preventDefault()}
                    onDragEnd={() => {
                      if (segmentDragRafRef.current !== null) {
                        cancelAnimationFrame(segmentDragRafRef.current);
                        segmentDragRafRef.current = null;
                      }
                      setSegmentDragIndex(null);
                      if (segmentListLocked || !segmentOrderOverride) return;
                      const serverIds = segments.map((x) => x.id);
                      const unchanged =
                        serverIds.length === segmentOrderOverride.length &&
                        serverIds.every(
                          (id, idx) => id === segmentOrderOverride[idx]
                        );
                      if (unchanged) return;
                      const final = segmentOrderOverride;
                      startRowAction(async () => {
                        await reorderReportSegments(final);
                      });
                    }}
                    className={cn(
                      "group/row flex items-center gap-2 border-t border-border px-3 py-2 first:border-t-0",
                      isGhost
                        ? null
                        : active
                          ? "bg-accent/40"
                          : "hover:bg-accent/15",
                      !segmentListLocked && "cursor-grab active:cursor-grabbing"
                    )}
                  >
                    {isGhost ? (
                      <div
                        aria-hidden
                        className="h-6 flex-1 rounded-sm bg-accent/10"
                      />
                    ) : (
                      <>
                        {!segmentListLocked ? (
                          <span
                            aria-hidden
                            className="text-muted-foreground"
                            title="Drag to reorder"
                          >
                            ⋮⋮
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openSegmentFromGroup(seg.id)}
                          disabled={!segmentListLocked}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-grab"
                        >
                          <ReportSegmentPill
                            storyline={currentStoryline}
                            reportId={seg.report_id}
                          />
                          <span className="min-w-0 flex-1 truncate text-xs">
                            {preview ? (
                              preview
                            ) : (
                              <span className="text-muted-foreground italic">
                                (empty)
                              </span>
                            )}
                          </span>
                        </button>
                        {deliveryBadge(
                          seg.delivery_day_override_id,
                          seg.effective_day_id
                        )}
                        {segmentListLocked ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={cn(
                              "shrink-0 transition-opacity",
                              active
                                ? "opacity-100"
                                : "opacity-0 group-hover/row:opacity-100"
                            )}
                          >
                            <OverflowMenu
                              items={[
                                {
                                  label: "Edit ID",
                                  icon: <Hash size={12} aria-hidden />,
                                  onClick: () => handleEditSegmentId(seg.id),
                                },
                                {
                                  label: "Duplicate",
                                  icon: <Copy size={12} aria-hidden />,
                                  onClick: () => handleDuplicateSegment(seg.id),
                                },
                                {
                                  label: "Delete",
                                  intent: "destructive",
                                  icon: <Trash2 size={12} aria-hidden />,
                                  onClick: async () => {
                                    const ok = await confirmDialog({
                                      title: "Delete report segment?",
                                      message: `Segment ${seg.report_id} will be removed from the report. This cannot be undone.`,
                                      confirmLabel: "Delete",
                                      intent: "destructive",
                                    });
                                    if (!ok) return;
                                    handleDeleteSegment(seg.id);
                                  },
                                },
                              ]}
                            />
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                );
              })}
              {segments.length === 0 ? (
                <p className="px-4 py-4 text-center text-sm text-muted-foreground">
                  No report segments yet.
                </p>
              ) : null}
            </div>
              </div>
            </div>

            <LastUpdatedFooter
              at={group.updated_at}
              by={group.updated_by}
              hidden={peers.some((p) => p.focus?.recordId === group.id)}
            />
          </div>
          </>
          )}
        </div>

        {/* Slot 3 — letter fields OR a segment card (when the user
            opened a segment directly from the group panel, no letter
            selected). */}
        <div className={cn("flex w-1/6 shrink-0 flex-col gap-4", narrow ? null : "px-3")}>
          {letterState && letters.find((l) => l.id === letterState.id) ? (
            <LetterFieldsCard
              key={letterState.id}
              state={letterState}
              letterView={letters.find((l) => l.id === letterState.id)!}
              storyline={currentStoryline}
              groupDeliveryDayId={groupState.delivery_day_id}
              days={days}
              heroes={heroes}
              cities={cities}
              nations={nations}
              onChange={updateLetter}
              onQuickCreateHero={(role) => setHeroDialogRole(role)}
              onEditCitizen={(c) => setEditingCitizen(c)}
              onDelete={() => handleDeleteLetter(letterState.id)}
              onDuplicate={() => handleDuplicateLetter(letterState.id)}
              onAddPiece={() => handleAddPiece(letterState.id)}
              onEditId={() => handleEditLetterId(letterState.id)}
              onEditPieceId={() => handleEditPieceId(letterState.id)}
              onBack={() => {
                // From actions/segment views, "back" steps up one level
                // to the letter detail. From the letter detail itself,
                // it steps up one panel to the group — unless the letter
                // was opened via an action's "open next letter" arrow, in
                // which case back returns to the source action panel.
                if (view === "actions" || view === "segment") {
                  setView("main");
                  setSelectedSegmentId(null);
                  return;
                }
                const fromAction = openedNextLetterFromRef.current;
                if (fromAction) {
                  openedNextLetterFromRef.current = null;
                  const sourceLetter = allLetters.find(
                    (l) => l.id === fromAction.sourceLetterId
                  );
                  if (sourceLetter) {
                    const sourceGroupLetterIds = new Set(
                      allLetters
                        .filter(
                          (l) => l.letter_group_id === fromAction.sourceGroupId
                        )
                        .map((l) => l.id)
                    );
                    const sourceGroupActions = allActions.filter((a) =>
                      sourceGroupLetterIds.has(a.inspection_letter_id)
                    );
                    setLetterState(
                      toLetterState(
                        sourceLetter,
                        sourceGroupActions,
                        endingAssignments
                      )
                    );
                    setSelectedGroupId(fromAction.sourceGroupId);
                    setSelectedId(fromAction.sourceLetterId);
                    setSelectedSegmentId(null);
                    setView("actions");
                    return;
                  }
                }
                goToBreadcrumb("group");
              }}
              actionsCount={letterState.actions.length}
              actionsActive={view === "actions"}
              onShowActions={() => setView("actions")}
            />
          ) : selectedSegmentId ? (
            <LetterSegmentCard
              key={selectedSegmentId}
              segment={
                segments.find((s) => s.id === selectedSegmentId) ?? null
              }
              days={days}
              groupDeliveryDayId={groupState.delivery_day_id}
              allActions={allActions}
              allLetters={allLetters}
              storylines={storylines}
              templates={templates}
              onBack={closeSegmentPanel}
              onDelete={handleDeleteSegment}
              onDuplicate={handleDuplicateSegment}
              onEditId={handleEditSegmentId}
              onJumpToTrigger={jumpToTrigger}
              onConfirmDialog={confirmDialog}
            />
          ) : null}
        </div>

        {/* Slot 4 — action editors for the currently-open letter. */}
        <div className={cn("flex w-1/6 shrink-0 flex-col gap-4", narrow ? null : "px-3")}>
          {letterState ? (
            <LetterActionsCard
              key={letterState.id}
              actions={(() => {
                const here = pendingActionAdds.filter(
                  (entry) => entry.letterId === letterState.id
                );
                return here.length === 0
                  ? letterState.actions
                  : [...letterState.actions, ...here.map((e) => e.ghost)];
              })()}
              templates={templates}
              templateGroups={templateGroups}
              nations={nations}
              segments={segments}
              storyline={currentStoryline}
              letterContentId={selectedLetter?.content_id ?? ""}
              letterView={
                (letters.find((l) => l.id === letterState.id) ??
                  selectedLetter) as InspectionLetterView
              }
              nextGroup={nextGroup}
              nextDayLetters={nextDayLetters}
              allLetters={allLetters}
              groupId={group?.id ?? ""}
              days={days}
              currentLetterDayId={
                selectedLetter?.effective_day_id ??
                groupState.delivery_day_id
              }
              endingVariables={endingVariables}
              endingValues={endingValues}
              rowPending={rowPending}
              active={view === "actions"}
              onActionChange={updateAction}
              onAddAction={handleAddAction}
              onAddActionGroup={handleAddActionGroup}
              onDeleteAction={handleDeleteAction}
              onDuplicateAction={handleDuplicateAction}
              onOpenSegment={openSegmentForAction}
              openSegmentId={selectedSegmentId}
              onOpenLetter={openLetterForAction}
              openLetterId={selectedId}
              highlightedActionId={
                controlledSelection?.kind === "actions"
                  ? controlledSelection.actionId ?? null
                  : null
              }
              letterId={letterState.id}
              fallbackMirrorActionId={letterState.fallback_mirror_action_id}
              onChangeFallback={handleSetFallbackMirror}
              onBack={closeActionsPanel}
            />
          ) : null}
        </div>

        {/* Slot 5 — report segment opened from an action. */}
        <div className={cn("flex w-1/6 shrink-0 flex-col gap-4", narrow ? null : "px-3")}>
          {selectedSegmentId ? (
            <LetterSegmentCard
              key={selectedSegmentId}
              segment={
                segments.find((s) => s.id === selectedSegmentId) ?? null
              }
              days={days}
              groupDeliveryDayId={groupState.delivery_day_id}
              allActions={allActions}
              allLetters={allLetters}
              storylines={storylines}
              templates={templates}
              onBack={closeSegmentPanel}
              onDelete={handleDeleteSegment}
              onDuplicate={handleDuplicateSegment}
              onEditId={handleEditSegmentId}
              onJumpToTrigger={jumpToTrigger}
              onConfirmDialog={confirmDialog}
            />
          ) : null}
        </div>
        </div>
      </div>
      </LetterStatusProvider>

      {heroDialogRole ? (
        <CitizenDialog
          mode="create"
          role={heroDialogRole}
          cities={cities}
          nations={nations}
          allCitizenIds={allCitizenIds}
          onCancel={() => setHeroDialogRole(null)}
          onSubmit={handleCreateHero}
        />
      ) : null}
      {editingCitizen ? (
        <CitizenDialog
          mode="edit"
          existing={editingCitizen}
          cities={cities}
          nations={nations}
          allCitizenIds={allCitizenIds}
          onCancel={() => setEditingCitizen(null)}
          onSubmit={handleEditCitizen}
        />
      ) : null}
      {confirmDialogEl}
      {renumberDialogEl}
      {pieceRenumberDialogEl}
      {toaster}
    </div>
  );
}

function LetterFieldsCard({
  state,
  letterView,
  storyline,
  groupDeliveryDayId,
  days,
  heroes,
  cities,
  nations,
  onChange,
  onQuickCreateHero,
  onEditCitizen,
  onDelete,
  onDuplicate,
  onAddPiece,
  onEditId,
  onEditPieceId,
  onBack,
  actionsCount,
  actionsActive,
  onShowActions,
}: {
  state: LetterState;
  letterView: InspectionLetterView;
  storyline: Storyline | undefined;
  groupDeliveryDayId: string | null;
  days: Day[];
  heroes: Citizen[];
  cities: City[];
  nations: Nation[];
  onChange: (patch: Partial<LetterState>) => void;
  onQuickCreateHero: (role: "sender" | "receiver") => void;
  onEditCitizen: (citizen: Citizen) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onAddPiece: () => void;
  /** Opens the Edit-ID popup for this letter's variant. */
  onEditId: () => void;
  /** Opens the Edit-Piece-ID popup (only when in a piece group). */
  onEditPieceId: () => void;
  /** Called by the back-arrow in the panel header — typically
   * deselects the current letter, dropping the panel view back to
   * the group card. */
  onBack: () => void;
  actionsCount: number;
  actionsActive: boolean;
  onShowActions: () => void;
}) {
  const { peers, setFocus, pingActivity } = usePresenceContext();

  function focusKey(field: string): PresenceFocus {
    return { table: "inspection_letters", recordId: state.id, field };
  }
  function onFocusChangeFor(field: string) {
    return (focused: boolean) =>
      setFocus(focused ? focusKey(field) : null);
  }

  // The delivery picker emits a discriminated union; we mirror it into a single
  // instant field so debounce + LWW conflict handling apply atomically to the
  // two underlying columns. The server action normalizes the patch so writing
  // an offset clears any leftover absolute pin and vice versa. Memoized
  // because useInstantField's remote-effect depends on this prop's reference,
  // and re-deriving the object on every parent render triggers Maximum
  // update-depth via the dirty/saving pendingRemote stash.
  const serverOverride = useMemo<DeliveryOverride>(
    () =>
      letterView.delivery_day_override_id != null
        ? { kind: "absolute", dayId: letterView.delivery_day_override_id }
        : letterView.delivery_day_offset != null
          ? { kind: "offset", offset: letterView.delivery_day_offset }
          : { kind: "none" },
    [letterView.delivery_day_override_id, letterView.delivery_day_offset]
  );
  const deliveryField = useInstantField<DeliveryOverride>({
    value: serverOverride,
    equals: (a, b) =>
      a.kind === b.kind &&
      ((a.kind === "none" && b.kind === "none") ||
        (a.kind === "offset" &&
          b.kind === "offset" &&
          a.offset === b.offset) ||
        (a.kind === "absolute" &&
          b.kind === "absolute" &&
          a.dayId === b.dayId)),
    onCommit: async (next) => {
      const patch =
        next.kind === "none"
          ? { delivery_day_override_id: null, delivery_day_offset: null }
          : next.kind === "offset"
            ? {
                delivery_day_offset: next.offset,
                delivery_day_override_id: null,
              }
            : {
                delivery_day_override_id: next.dayId,
                delivery_day_offset: null,
              };
      await patchInspectionLetter(state.id, patch);
    },
    onFocusChange: onFocusChangeFor("delivery_day_override_id"),
    onActivity: pingActivity,
  });
  const overrideSet = deliveryField.value.kind !== "none";
  const effectiveDayId = letterView.effective_day_id;
  const offsetUnresolved =
    deliveryField.value.kind === "offset" && effectiveDayId == null;
  const summaryField = useInstantField<string | null>({
    value: letterView.summary,
    onCommit: async (next) => {
      await patchInspectionLetter(state.id, { summary: next });
    },
    onFocusChange: onFocusChangeFor("summary"),
    onActivity: pingActivity,
  });
  const senderField = useInstantField<string | null>({
    value: letterView.sender_citizen_id,
    onCommit: async (next) => {
      await patchInspectionLetter(state.id, { sender_citizen_id: next });
    },
    onFocusChange: onFocusChangeFor("sender_citizen_id"),
    onActivity: pingActivity,
  });
  const receiverField = useInstantField<string | null>({
    value: letterView.receiver_citizen_id,
    onCommit: async (next) => {
      await patchInspectionLetter(state.id, { receiver_citizen_id: next });
    },
    onFocusChange: onFocusChangeFor("receiver_citizen_id"),
    onActivity: pingActivity,
  });
  const contentField = useInstantField<string | null>({
    value: letterView.content,
    onCommit: async (next) => {
      await patchInspectionLetter(state.id, { content: next });
    },
    onFocusChange: onFocusChangeFor("content"),
    onActivity: pingActivity,
  });
  const notesField = useInstantField<string | null>({
    value: letterView.notes,
    onCommit: async (next) => {
      await patchInspectionLetter(state.id, { notes: next });
    },
    onFocusChange: onFocusChangeFor("notes"),
    onActivity: pingActivity,
  });

  return (
    <div className="rounded-md border border-border bg-card">
      <PanelHeader
        title="Inspection Letter"
        icon={<MailOpen size={14} aria-hidden className="text-muted-foreground/70" />}
        showSaved
        statusPicker={<LetterStatusPicker />}
        menu={
          <OverflowMenu
            items={[
              {
                label: "Piece",
                icon: <Plus size={12} aria-hidden />,
                onClick: onAddPiece,
              },
              { separator: true },
              {
                label: isInPieceGroup(letterView)
                  ? "Edit Variant ID"
                  : "Edit ID",
                icon: <Hash size={12} aria-hidden />,
                onClick: onEditId,
              },
              ...(isInPieceGroup(letterView)
                ? [
                    {
                      label: "Edit Piece ID",
                      icon: <Hash size={12} aria-hidden />,
                      onClick: onEditPieceId,
                    },
                  ]
                : []),
              {
                label: "Duplicate",
                icon: <Copy size={12} aria-hidden />,
                onClick: onDuplicate,
              },
              {
                label: "Delete Inspection Letter",
                intent: "destructive" as const,
                icon: <Trash2 size={12} aria-hidden />,
                onClick: onDelete,
              },
            ]}
          />
        }
      />
      <div className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <BackLink onNavigate={onBack} />
        <InspectionLetterPill
          storyline={storyline}
          contentId={letterView.content_id}
        />
      </div>
      <div className="grid grid-cols-6 gap-3">
        <div className="col-span-2 flex flex-col gap-1">
          <Label>Delivery</Label>
          <div
            className={cn(
              "flex h-8 items-center rounded-md border border-transparent px-3 font-mono text-sm text-muted-foreground",
              overrideSet && "line-through"
            )}
          >
            {days.find((d) => d.id === groupDeliveryDayId)?.identifier ?? "—"}
          </div>
        </div>
        <div className="col-span-2 flex flex-col gap-1">
          <Label>Delivery override</Label>
          <FieldHighlight
            peers={peers}
            focusKey={focusKey("delivery_day_override_id")}
          >
            <div
              onFocus={deliveryField.onFocus}
              onBlur={deliveryField.onBlur}
            >
              <DeliveryDayPicker
                base={{ dayId: groupDeliveryDayId, offsetFromBase: 0 }}
                override={deliveryField.value}
                days={days}
                allowNegative
                onChange={(next) => {
                  onChange({
                    delivery_day_override_id:
                      next.kind === "absolute" ? next.dayId : null,
                    delivery_day_offset:
                      next.kind === "offset" ? next.offset : null,
                  });
                  deliveryField.set(next);
                }}
              />
            </div>
          </FieldHighlight>
          {offsetUnresolved ? (
            <div className="font-mono text-[11px] text-destructive">
              Override resolves to a day that doesn’t exist. Pick a valid day
              or clear the override.
            </div>
          ) : null}
        </div>
        <div className="col-span-2 flex flex-col items-end gap-1">
          <Label>Actions</Label>
          <button
            type="button"
            onClick={onShowActions}
            aria-label={`Show ${actionsCount} action${actionsCount === 1 ? "" : "s"}`}
            title="Show actions"
            aria-pressed={actionsActive}
            className={cn(
              "inline-flex h-8 items-center justify-center gap-1 rounded-md border px-2 transition-colors",
              actionsActive
                ? "border-foreground/60 bg-accent text-foreground"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <IconBolt size={14} aria-hidden />
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>

        <div className="col-span-6 flex flex-col gap-1">
          <Label>Summary</Label>
          <FieldHighlight peers={peers} focusKey={focusKey("summary")}>
            <Input
              value={state.summary ?? ""}
              onChange={(e) => {
                const next = e.target.value || null;
                onChange({ summary: next });
                summaryField.set(next);
              }}
              onFocus={summaryField.onFocus}
              onBlur={summaryField.onBlur}
              className={cn("h-8 w-full", GHOST_FIELD)}
            />
          </FieldHighlight>
        </div>

        <div className="col-span-3 flex flex-col gap-1">
          <Label>Sender</Label>
          <FieldHighlight
            peers={peers}
            focusKey={focusKey("sender_citizen_id")}
          >
            <div onFocus={senderField.onFocus} onBlur={senderField.onBlur}>
              <HeroSearch
                value={state.sender_citizen_id}
                heroes={heroes}
                cities={cities}
                nations={nations}
                onChange={(v) => {
                  onChange({ sender_citizen_id: v });
                  senderField.set(v);
                }}
                onCreate={() => onQuickCreateHero("sender")}
                onEdit={onEditCitizen}
              />
            </div>
          </FieldHighlight>
        </div>
        <div className="col-span-3 flex flex-col gap-1">
          <Label>Receiver</Label>
          <FieldHighlight
            peers={peers}
            focusKey={focusKey("receiver_citizen_id")}
          >
            <div onFocus={receiverField.onFocus} onBlur={receiverField.onBlur}>
              <HeroSearch
                value={state.receiver_citizen_id}
                heroes={heroes}
                cities={cities}
                nations={nations}
                onChange={(v) => {
                  onChange({ receiver_citizen_id: v });
                  receiverField.set(v);
                }}
                onCreate={() => onQuickCreateHero("receiver")}
                onEdit={onEditCitizen}
              />
            </div>
          </FieldHighlight>
        </div>

        <div className="col-span-6 flex flex-col gap-1">
          <Label>Content</Label>
          <FieldHighlight peers={peers} focusKey={focusKey("content")}>
            <RichTextEditor
              value={state.content}
              onChange={(next) => {
                const value = next || null;
                onChange({ content: value });
                contentField.set(value);
              }}
              onFocus={contentField.onFocus}
              onBlur={contentField.onBlur}
              minRows={6}
              className={cn("text-xs", GHOST_FIELD)}
            />
          </FieldHighlight>
        </div>
        <div className="col-span-6 flex flex-col gap-1">
          <Label>Notes</Label>
          <FieldHighlight peers={peers} focusKey={focusKey("notes")}>
            <AutoTextarea
              value={state.notes ?? ""}
              onChange={(e) => {
                const next = e.target.value || null;
                onChange({ notes: next });
                notesField.set(next);
              }}
              onFocus={notesField.onFocus}
              onBlur={notesField.onBlur}
              minRows={2}
              className={GHOST_FIELD}
            />
          </FieldHighlight>
        </div>
      </div>

      <LastUpdatedFooter
        at={letterView.updated_at}
        by={letterView.updated_by}
        hidden={peers.some((p) => p.focus?.recordId === state.id)}
      />
      </div>
    </div>
  );
}

function LetterActionsCard({
  actions,
  templates,
  templateGroups,
  nations,
  segments,
  storyline,
  letterContentId,
  letterView,
  nextGroup,
  nextDayLetters,
  allLetters,
  groupId,
  days,
  currentLetterDayId,
  endingVariables,
  endingValues,
  rowPending,
  active,
  onActionChange,
  onAddAction,
  onAddActionGroup,
  onDeleteAction,
  onDuplicateAction,
  onOpenSegment,
  openSegmentId,
  onOpenLetter,
  openLetterId,
  highlightedActionId,
  letterId,
  fallbackMirrorActionId,
  onChangeFallback,
  onBack,
}: {
  actions: ActionState[];
  templates: ActionTemplate[];
  templateGroups: ActionTemplateGroup[];
  nations: Nation[];
  segments: ReportSegmentView[];
  storyline: Storyline | undefined;
  letterContentId: string;
  /** The parent letter row — used for the status picker. */
  letterView: InspectionLetterView;
  nextGroup: Pick<LetterGroup, "id" | "storyline_id" | "sequence" | "name"> | null;
  nextDayLetters: InspectionLetterView[];
  allLetters: InspectionLetterView[];
  groupId: string;
  days: Day[];
  currentLetterDayId: string | null;
  endingVariables: EndingVariable[];
  endingValues: EndingVariableValue[];
  rowPending: boolean;
  /** True while the actions panel is the visible slide step. Flipping
   *  this true moves keyboard focus into the panel. */
  active: boolean;
  onActionChange: (idx: number, patch: Partial<ActionState>) => void;
  onAddAction: (templateId: string) => void;
  onAddActionGroup: (templateGroupId: string) => void;
  onDeleteAction: (actionId: string) => void;
  onDuplicateAction: (actionId: string) => void;
  onOpenSegment: (actionIdx: number) => void;
  openSegmentId: string | null;
  onOpenLetter: (actionIdx: number) => void;
  openLetterId: string | null;
  /** Action selected in the graph (chip/connector click) — outlined here. */
  highlightedActionId: string | null;
  /** Current letter's id — needed for presence focus on the fallback
   *  field. Empty string is harmless (no letter selected). */
  letterId: string;
  /** Action this letter falls back to when the player makes no choice.
   *  null = no fallback. */
  fallbackMirrorActionId: string | null;
  onChangeFallback: (mirrorActionId: string | null) => void;
  onBack: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // When the panel becomes the active slide step, pull focus into it so
  // the next Tab lands on the panel's first control rather than wherever
  // focus was on the previous panel. `preventScroll` is essential: the
  // panel sits inside the `overflow-hidden` slide track and is moved into
  // view by a CSS transform — a default `focus()` would also scroll the
  // track to the panel's untransformed layout box, double-offsetting it.
  const wasActiveRef = useRef(active);
  useEffect(() => {
    if (active && !wasActiveRef.current) {
      panelRef.current?.focus({ preventScroll: true });
    }
    wasActiveRef.current = active;
  }, [active]);


  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="rounded-md border border-border bg-card focus:outline-none"
    >
      <PanelHeader
        title="Letter Actions"
        icon={
          <IconBolt
            size={14}
            aria-hidden
            className="text-muted-foreground/70"
          />
        }
        showSaved
        statusPicker={<LetterStatusPicker />}
      />
      <div className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <BackLink onNavigate={onBack} label="Back to letter" />
        <InspectionLetterPill
          storyline={storyline}
          contentId={letterContentId}
        />
      </div>
      <div className="flex flex-col gap-3">
        {(() => {
          // Sort the letter's actions by the order their template appears
          // on the admin page: primary by group sort_order, secondary by
          // within-group template sort_order. Untyped actions sink to the
          // end. Index references stay aligned with the parent's `actions`
          // array (which scheduleActionPatch / onDelete / etc. address by
          // index), so we sort INDICES, not the rows themselves.
          const orderFor = (a: ActionState): [number, number] => {
            if (!a.action_template_id) return [Infinity, Infinity];
            const tpl = templates.find((t) => t.id === a.action_template_id);
            if (!tpl) return [Infinity, Infinity];
            const grp = templateGroups.find((g) => g.id === tpl.group_id);
            return [grp?.sort_order ?? Infinity, tpl.sort_order];
          };
          const sortedIndices = actions
            .map((_, i) => i)
            .sort((ia, ib) => {
              const [ga, ta] = orderFor(actions[ia]);
              const [gb, tb] = orderFor(actions[ib]);
              if (ga !== gb) return ga - gb;
              if (ta !== tb) return ta - tb;
              return ia - ib;
            });
          return sortedIndices.map((i) => {
            const a = actions[i];
            const siblingTemplateIds = actions
              .filter((_, j) => j !== i)
              .map((o) => o.action_template_id)
              .filter((id): id is string => !!id);
            return (
              <ActionEditor
                key={a.id}
                action={a}
                templates={templates}
                templateGroups={templateGroups}
                nations={nations}
                segments={segments}
                storyline={storyline}
                nextGroup={nextGroup}
                nextDayLetters={nextDayLetters}
                allLetters={allLetters}
                groupId={groupId}
                days={days}
                currentLetterDayId={currentLetterDayId}
                endingVariables={endingVariables}
                endingValues={endingValues}
                siblingTemplateIds={siblingTemplateIds}
                onChange={(patch) => onActionChange(i, patch)}
                onDelete={() => onDeleteAction(a.id)}
                onDuplicate={() => onDuplicateAction(a.id)}
                onOpenSegment={() => onOpenSegment(i)}
                segmentOpen={
                  !!a.report_segment_id && a.report_segment_id === openSegmentId
                }
                onOpenLetter={() => onOpenLetter(i)}
                letterOpen={
                  !!a.next_letter_id && a.next_letter_id === openLetterId
                }
                highlighted={a.id === highlightedActionId}
              />
            );
          });
        })()}
        {actions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No actions yet.</p>
        ) : null}
        <FallbackActionRow
          letterId={letterId}
          actions={actions}
          fallbackMirrorActionId={fallbackMirrorActionId}
          onChange={onChangeFallback}
          templates={templates}
          nations={nations}
          segments={segments}
          allLetters={allLetters}
          storyline={storyline}
        />
        <div className="flex justify-center pt-1">
          <AddActionMenu
            templates={templates}
            groups={templateGroups}
            existingTemplateIds={actions
              .map((a) => a.action_template_id)
              .filter((id): id is string => !!id)}
            disabled={rowPending || templates.length === 0}
            onAddTemplate={(templateId) => onAddAction(templateId)}
            onAddGroup={(templateGroupId) => onAddActionGroup(templateGroupId)}
          />
        </div>
      </div>
      </div>
    </div>
  );
}

/** Row that sits beneath the letter's option-action rows, letting the
 *  author declare what happens if the player makes no choice.
 *
 *  V1 supports two states:
 *    - None  → fallback_mirror_action_id is null.
 *    - Mirror → points at one of the letter's existing actions; the
 *      fallback behaves identically to that action. If the mirrored
 *      action is deleted, the FK `on delete set null` clears this
 *      pointer automatically.
 *
 *  Read-only preview of the mirrored action (impacts + report + next-
 *  letter pills) renders below the dropdown so authors can see the
 *  current fallback at a glance without clicking through. */
function FallbackActionRow({
  letterId,
  actions,
  fallbackMirrorActionId,
  onChange,
  templates,
  nations,
  segments,
  allLetters,
  storyline,
}: {
  letterId: string;
  actions: ActionState[];
  fallbackMirrorActionId: string | null;
  onChange: (mirrorActionId: string | null) => void;
  templates: ActionTemplate[];
  nations: Nation[];
  segments: ReportSegmentView[];
  allLetters: InspectionLetterView[];
  storyline: Storyline | undefined;
}) {
  const { peers } = usePresenceContext();
  // Ghost actions (in-flight optimistic adds) carry non-uuid ids and would
  // be rejected by the patch — exclude them from the picker entirely so
  // authors can only mirror persisted rows.
  const pickableActions = actions.filter(
    (a) => !a.id.startsWith("ghost-action-")
  );
  const mirrored = fallbackMirrorActionId
    ? pickableActions.find((a) => a.id === fallbackMirrorActionId) ?? null
    : null;
  const mirroredTpl = mirrored?.action_template_id
    ? templates.find((t) => t.id === mirrored.action_template_id) ?? null
    : null;

  const items: PillSelectItem[] = [
    {
      key: "__none",
      active: fallbackMirrorActionId === null,
      label: (
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          None
        </span>
      ),
      onPick: () => onChange(null),
    },
    ...pickableActions.map<PillSelectItem>((a) => {
      const tpl = a.action_template_id
        ? templates.find((t) => t.id === a.action_template_id) ?? null
        : null;
      return {
        key: a.id,
        active: fallbackMirrorActionId === a.id,
        label: (
          <span className="inline-flex items-center gap-1.5">
            {tpl ? (
              <CompositeActionChip members={[tpl]} size={14} />
            ) : null}
            <span className={tpl ? undefined : "text-muted-foreground"}>
              {tpl?.name ?? "Unset action"}
            </span>
          </span>
        ),
        onPick: () => onChange(a.id),
      };
    }),
  ];

  const pill = mirrored ? (
    <span className="inline-flex items-center gap-1.5">
      {mirroredTpl ? (
        <CompositeActionChip members={[mirroredTpl]} size={14} />
      ) : null}
      <span className={mirroredTpl ? undefined : "text-muted-foreground"}>
        {mirroredTpl?.name ?? "Unset action"}
      </span>
    </span>
  ) : null;

  return (
    <div className="rounded-md border border-dashed border-border/60 bg-black/15 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
          Fallback
        </span>
        <span className="text-[10px] text-muted-foreground/50">
          (when player makes no choice)
        </span>
      </div>
      <LinkField
        label="Mirror action"
        pill={pill}
        pillNavigates={false}
        navAriaLabel="Fallback action"
        onPillClick={() => {}}
        pillActive={false}
        items={items}
        chevronAriaLabel="Pick fallback action"
        summary={mirrored ? "Mirrors this action when no choice is made." : ""}
        focusKey={{
          table: "inspection_letters",
          recordId: letterId,
          field: "fallback_mirror_action_id",
        }}
        peers={peers}
        creating={false}
      />
      {mirrored ? (
        <FallbackPreview
          action={mirrored}
          nations={nations}
          segments={segments}
          allLetters={allLetters}
          storyline={storyline}
        />
      ) : null}
    </div>
  );
}

/** Dimmed, non-interactive preview of the action the fallback mirrors —
 *  shows its impacts, report segment pill, and next-letter pill so the
 *  author can see at a glance what the fallback will do. */
function FallbackPreview({
  action,
  nations,
  segments,
  allLetters,
  storyline,
}: {
  action: ActionState;
  nations: Nation[];
  segments: ReportSegmentView[];
  allLetters: InspectionLetterView[];
  storyline: Storyline | undefined;
}) {
  const orderedNations = nations
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter((n) => NATION_IMPACT_KEYS[n.name.toLowerCase()]);
  const reportSegment = action.report_segment_id
    ? segments.find((s) => s.id === action.report_segment_id) ?? null
    : null;
  const nextLetter = action.next_letter_id
    ? allLetters.find((l) => l.id === action.next_letter_id) ?? null
    : null;
  return (
    <div className="pointer-events-none mt-3 flex flex-col gap-2 opacity-70">
      {reportSegment ? (
        <div className="flex items-center gap-2 text-[11px]">
          <span className="uppercase tracking-wide text-muted-foreground/60">
            Report
          </span>
          <ReportSegmentPill
            storyline={storyline}
            reportId={reportSegment.report_id}
          />
        </div>
      ) : null}
      {nextLetter ? (
        <div className="flex items-center gap-2 text-[11px]">
          <span className="uppercase tracking-wide text-muted-foreground/60">
            Next letter
          </span>
          <InspectionLetterPill
            storyline={storyline}
            contentId={nextLetter.content_id}
          />
        </div>
      ) : null}
      <ImpactBlock
        action={action}
        actionId={action.id}
        orderedNations={orderedNations}
        onChange={() => {}}
        peers={[]}
      />
    </div>
  );
}

function LetterSegmentCard({
  segment,
  days,
  groupDeliveryDayId,
  allActions,
  allLetters,
  storylines,
  templates,
  onBack,
  onDelete,
  onDuplicate,
  onEditId,
  onJumpToTrigger,
  onConfirmDialog,
}: {
  segment: ReportSegmentView | null;
  days: Day[];
  groupDeliveryDayId: string | null;
  allActions: ActionRow[];
  allLetters: InspectionLetterView[];
  storylines: Storyline[];
  templates: ActionTemplate[];
  onBack: () => void;
  onDelete: (segmentId: string) => void;
  onDuplicate: (segmentId: string) => void;
  /** Opens the Edit-ID popup for this report segment's variant. */
  onEditId: (segmentId: string) => void;
  onJumpToTrigger: (letterId: string) => void;
  onConfirmDialog: (options: {
    title: string;
    message?: string;
    confirmLabel?: string;
    intent?: "destructive" | "default";
  }) => Promise<boolean>;
}) {
  const { peers, setFocus, pingActivity } = usePresenceContext();
  const segmentId = segment?.id ?? "";

  function focusKey(field: string): PresenceFocus {
    return { table: "report_segments", recordId: segmentId, field };
  }
  function onFocusChangeFor(field: string) {
    return (focused: boolean) =>
      setFocus(focused ? focusKey(field) : null);
  }

  // IMPORTANT: useInstantField's `value` MUST be the canonical server row
  // (segment.X), not local edit state — otherwise commitNow's equality
  // check short-circuits the save. See Track B3 lesson in
  // docs/plans/active/multi-user-collab-plan.md.
  // The roman-numeral `variant` is no longer edited inline — it is changed
  // only through the Edit-ID popup (see the kebab menu).
  const serverOverride: DeliveryOverride =
    segment?.delivery_day_override_id != null
      ? { kind: "absolute", dayId: segment.delivery_day_override_id }
      : segment?.delivery_day_offset != null
        ? { kind: "offset", offset: segment.delivery_day_offset }
        : { kind: "none" };
  const dayField = useInstantField<DeliveryOverride>({
    value: serverOverride,
    equals: (a, b) =>
      a.kind === b.kind &&
      ((a.kind === "none" && b.kind === "none") ||
        (a.kind === "offset" &&
          b.kind === "offset" &&
          a.offset === b.offset) ||
        (a.kind === "absolute" &&
          b.kind === "absolute" &&
          a.dayId === b.dayId)),
    onCommit: async (next) => {
      if (!segment) return;
      const patch =
        next.kind === "none"
          ? { delivery_day_override_id: null, delivery_day_offset: null }
          : next.kind === "offset"
            ? {
                delivery_day_offset: next.offset,
                delivery_day_override_id: null,
              }
            : {
                delivery_day_override_id: next.dayId,
                delivery_day_offset: null,
              };
      await patchReportSegment(segment.id, patch);
    },
    onFocusChange: onFocusChangeFor("delivery_day_override_id"),
    onActivity: pingActivity,
  });
  const summaryField = useInstantField<string | null>({
    value: segment?.summary ?? null,
    onCommit: async (next) => {
      if (!segment) return;
      await patchReportSegment(segment.id, { summary: next });
    },
    onFocusChange: onFocusChangeFor("summary"),
    onActivity: pingActivity,
  });
  const contentField = useInstantField<string | null>({
    value: segment?.content ?? null,
    onCommit: async (next) => {
      if (!segment) return;
      await patchReportSegment(segment.id, { content: next });
    },
    onFocusChange: onFocusChangeFor("content"),
    onActivity: pingActivity,
  });

  type Trigger = {
    actionId: string;
    actionName: string;
    actionIconType: IconType | null;
    actionIconValue: string | null;
    actionColorHex: string;
    letterId: string;
    contentId: string;
    storylineId: string;
    /** True when the trigger letter's effective day is the same as or
     *  after the report's effective day — the report can't actually
     *  include that letter's outcome. */
    invalid: boolean;
  };
  const triggers = useMemo(() => {
    if (!segment) return [] as Trigger[];
    const segDay = segment.effective_day_id
      ? days.find((d) => d.id === segment.effective_day_id)
      : undefined;
    return allActions
      .filter((a) => a.report_segment_id === segment.id)
      .map((a): Trigger | null => {
        const letter = allLetters.find((l) => l.id === a.inspection_letter_id);
        if (!letter) return null;
        const letterDay = letter.effective_day_id
          ? days.find((d) => d.id === letter.effective_day_id)
          : undefined;
        const invalid = !!(
          letterDay &&
          segDay &&
          letterDay.number >= segDay.number
        );
        const tpl = a.action_template_id
          ? templates.find((t) => t.id === a.action_template_id)
          : undefined;
        return {
          actionId: a.id,
          actionName: tpl?.name ?? "Unset action",
          actionIconType: tpl?.icon_type ?? null,
          actionIconValue: tpl?.icon_value ?? null,
          actionColorHex: tpl?.color_hex ?? "#3f3f46",
          letterId: letter.id,
          contentId: letter.content_id,
          storylineId: letter.storyline_id,
          invalid,
        };
      })
      .filter((v): v is Trigger => v !== null);
  }, [segment, allActions, allLetters, templates, days]);

  // The report's "base" day for relative offsets: the earliest effective day
  // among triggering letters (the same MIN logic report_segments_view uses),
  // falling back to the letter group's day when there are no triggers.
  const triggerLetters = useMemo(() => {
    if (!segment) return [] as InspectionLetterView[];
    const ids = new Set(triggers.map((t) => t.letterId));
    return allLetters.filter((l) => ids.has(l.id));
  }, [segment, triggers, allLetters]);
  const letterMinEffectiveDayId = useMemo(() => {
    const candidateIds = triggerLetters
      .map((l) => l.effective_day_id)
      .filter((id): id is string => !!id);
    if (candidateIds.length === 0) return groupDeliveryDayId;
    const numberById = new Map(days.map((d) => [d.id, d.number]));
    let bestId = candidateIds[0];
    let bestNum = numberById.get(bestId) ?? Number.POSITIVE_INFINITY;
    for (const id of candidateIds) {
      const n = numberById.get(id);
      if (n != null && n < bestNum) {
        bestId = id;
        bestNum = n;
      }
    }
    return bestId;
  }, [triggerLetters, days, groupDeliveryDayId]);

  const defaultReportDayNumber = useMemo(() => {
    const baseDay = days.find((d) => d.id === letterMinEffectiveDayId);
    return baseDay ? baseDay.number + 1 : null;
  }, [days, letterMinEffectiveDayId]);
  const defaultReportDay =
    defaultReportDayNumber != null
      ? days.find((d) => d.number === defaultReportDayNumber)
      : undefined;
  const overrideSet = dayField.value.kind !== "none";
  const offsetUnresolved =
    dayField.value.kind === "offset" &&
    segment?.effective_day_id == null;

  if (!segment) {
    return (
      <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        Segment not available.
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card">
      <PanelHeader
        title="Report Segment"
        icon={<Megaphone size={14} aria-hidden className="text-muted-foreground/70" />}
        showSaved
        menu={
          <OverflowMenu
            items={[
              {
                label: "Edit ID",
                icon: <Hash size={12} aria-hidden />,
                onClick: () => onEditId(segment.id),
              },
              {
                label: "Duplicate",
                icon: <Copy size={12} aria-hidden />,
                onClick: () => onDuplicate(segment.id),
              },
              {
                label: "Delete Report Segment",
                intent: "destructive",
                icon: <Trash2 size={12} aria-hidden />,
                onClick: async () => {
                  const ok = await onConfirmDialog({
                    title: "Delete report segment?",
                    message: `Segment ${segment.report_id} will be removed from the report. This cannot be undone.`,
                    confirmLabel: "Delete",
                    intent: "destructive",
                  });
                  if (!ok) return;
                  onDelete(segment.id);
                },
              },
            ]}
          />
        }
      />
      <div className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <BackLink onNavigate={onBack} label="Back to actions" />
        <ReportSegmentPill
          storyline={storylines.find((s) => s.id === segment.storyline_id)}
          reportId={segment.report_id}
        />
      </div>
      <div className="grid grid-cols-6 gap-3">
        <div className="col-span-3 flex flex-col gap-1">
          <Label>Delivery</Label>
          <div
            className={cn(
              "flex h-8 items-center rounded-md border border-transparent px-3 font-mono text-sm text-muted-foreground",
              overrideSet && "line-through"
            )}
            title={
              triggers.length > 0
                ? triggers
                    .map((t) => {
                      const l = allLetters.find((x) => x.id === t.letterId);
                      const d = l
                        ? days.find((x) => x.id === l.effective_day_id)
                        : undefined;
                      return `${t.contentId} · ${d?.identifier ?? "?"}`;
                    })
                    .join("\n")
                : undefined
            }
          >
            {defaultReportDay?.identifier ??
              (defaultReportDayNumber != null
                ? `D${defaultReportDayNumber}`
                : "—")}
          </div>
        </div>
        <div className="col-span-3 flex flex-col gap-1">
          <Label>Delivery override</Label>
          <FieldHighlight
            peers={peers}
            focusKey={focusKey("delivery_day_override_id")}
          >
            <div onFocus={dayField.onFocus} onBlur={dayField.onBlur}>
              <DeliveryDayPicker
                base={{
                  dayId: letterMinEffectiveDayId,
                  offsetFromBase: 1,
                }}
                override={dayField.value}
                days={days}
                allowNegative={false}
                minOffset={1}
                onChange={(next) => dayField.set(next)}
              />
            </div>
          </FieldHighlight>
          {offsetUnresolved ? (
            <div className="font-mono text-[11px] text-destructive">
              Override resolves to a day that doesn’t exist. Pick a valid day
              or clear the override.
            </div>
          ) : null}
        </div>
        <div className="col-span-6 flex flex-col gap-1">
          <Label>Summary</Label>
          <FieldHighlight peers={peers} focusKey={focusKey("summary")}>
            <Input
              value={summaryField.value ?? ""}
              onChange={(e) => summaryField.set(e.target.value || null)}
              onFocus={summaryField.onFocus}
              onBlur={summaryField.onBlur}
              className={cn("h-8 w-full", GHOST_FIELD)}
            />
          </FieldHighlight>
        </div>
        <div className="col-span-6 flex flex-col gap-1">
          <Label>Content</Label>
          <FieldHighlight peers={peers} focusKey={focusKey("content")}>
            <RichTextEditor
              value={contentField.value}
              onChange={(next) => contentField.set(next || null)}
              onFocus={contentField.onFocus}
              onBlur={contentField.onBlur}
              minRows={8}
              className={cn("text-xs", GHOST_FIELD)}
            />
          </FieldHighlight>
        </div>
      </div>
      {triggers.length > 0 ? (
        <div className="mt-4 border-t border-border pt-3">
          <div className="mb-2 font-mono text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Triggers ({triggers.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {triggers.map((t) => {
              const s = storylines.find((x) => x.id === t.storylineId);
              const letter = allLetters.find((l) => l.id === t.letterId);
              const letterDay = letter
                ? days.find((d) => d.id === letter.effective_day_id)
                : undefined;
              const dayLabel = letterDay?.identifier ?? "?";
              return (
                <button
                  key={t.actionId}
                  type="button"
                  onClick={() => onJumpToTrigger(t.letterId)}
                  title={
                    t.invalid
                      ? `${t.contentId} · ${dayLabel} delivers on/after this report — outcome won't be included`
                      : `Jump to ${t.contentId} · ${dayLabel} · ${t.actionName}`
                  }
                  className={cn(
                    "inline-flex items-center rounded-md transition-opacity hover:opacity-80",
                    t.invalid &&
                      "rounded-md ring-2 ring-destructive ring-offset-1 ring-offset-background"
                  )}
                >
                  <InspectionLetterPill
                    storyline={s}
                    contentId={t.contentId}
                    className="rounded-r-none"
                  />
                  <ActionPill
                    name={t.actionName}
                    iconType={t.actionIconType ?? "lucide"}
                    iconValue={t.actionIconValue}
                    colorHex={t.actionColorHex}
                    iconOnly
                    className="rounded-l-none"
                  />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      <LastUpdatedFooter
        at={segment.updated_at}
        by={segment.updated_by}
        hidden={peers.some((p) => p.focus?.recordId === segment.id)}
      />
      </div>
    </div>
  );
}

function addressParts(
  hero: Citizen,
  cities: City[],
  nations: Nation[]
): { citizenId: string | null; cityName: string | null; nation: Nation | null } {
  const city = hero.city_id ? cities.find((c) => c.id === hero.city_id) : null;
  const nation = hero.nation_id
    ? nations.find((n) => n.id === hero.nation_id) ?? null
    : null;
  return {
    citizenId: hero.citizen_id,
    cityName: city?.name ?? null,
    nation,
  };
}

type HeroOption =
  | { kind: "citizen"; citizen: Citizen }
  | { kind: "create" };

function HeroSearch({
  value,
  heroes,
  cities,
  nations,
  onChange,
  onCreate,
  onEdit,
}: {
  value: string | null;
  heroes: Citizen[];
  cities: City[];
  nations: Nation[];
  onChange: (v: string | null) => void;
  onCreate: () => void;
  onEdit: (citizen: Citizen) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // While a citizen is committed, `editing` true means the user opened
  // a search over it — the value is held until they commit a new one,
  // so Escape / blur reverts to it.
  const [editing, setEditing] = useState(false);
  // Highlighted dropdown row; -1 = nothing highlighted.
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = heroes.find((h) => h.id === value) ?? null;
  // Display mode: a citizen is committed and we're not mid-search.
  const showCitizen = !!selected && !editing;
  const selectedCity = selected
    ? cities.find((c) => c.id === selected.city_id) ?? null
    : null;
  const selectedNation = selected
    ? nations.find((n) => n.id === selected.nation_id) ?? null
    : null;

  // Citizen matches plus the "add new citizen" row, combined into one
  // keyboard-navigable list. The create row leads when the field is
  // empty and trails once the user has typed something.
  const options = useMemo<HeroOption[]>(() => {
    const q = query.trim().toLowerCase();
    const citizenOpts: HeroOption[] = (
      q
        ? heroes.filter((h) =>
            citizenDisplayName(h).toLowerCase().includes(q)
          )
        : heroes
    )
      .slice(0, 50)
      .map((c) => ({ kind: "citizen", citizen: c }));
    const createOpt: HeroOption = { kind: "create" };
    return q ? [...citizenOpts, createOpt] : [createOpt, ...citizenOpts];
  }, [heroes, query]);

  // Keep the highlighted row scrolled into view.
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelectorAll("[role='option']")[
      activeIndex
    ] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  function commitOption(opt: HeroOption) {
    if (opt.kind === "create") onCreate();
    else onChange(opt.citizen.id);
    setEditing(false);
    setQuery("");
    setOpen(false);
    setActiveIndex(-1);
  }

  // Leave search mode without touching the committed citizen — Escape
  // and blur use this so an uncommitted edit reverts to the previous
  // value.
  function revert() {
    setEditing(false);
    setQuery("");
    setActiveIndex(-1);
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    // A citizen is committed and on display: Delete clears it outright;
    // ArrowDown opens a search that keeps the value until something new
    // is committed (Escape / blur reverts to it).
    if (showCitizen) {
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        onChange(null);
        revert();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setEditing(true);
        setQuery("");
        setActiveIndex(-1);
        setOpen(true);
      }
      return;
    }
    // Search mode (empty field, or editing an existing citizen).
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i < 0 ? 0 : Math.min(i + 1, options.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? 0 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) commitOption(opt);
    } else if (e.key === "Escape") {
      e.preventDefault();
      revert();
    }
  }

  return (
    <div className="relative">
      {/* Same chrome whether or not a citizen is set — input on the top
          row, address row below — so selecting/clearing doesn't change
          the field's height. Clicking anywhere in the field (padding,
          address line) focuses the input; only direct hits on the input
          or the hover buttons are left to their own handlers. */}
      <div
        onMouseDown={(e) => {
          const target = e.target as HTMLElement;
          if (target === inputRef.current) return;
          if (target.closest("button")) return;
          e.preventDefault();
          inputRef.current?.focus();
        }}
        className="group flex flex-col rounded-md bg-black/35 px-3 py-1 transition-colors focus-within:bg-black/50 hover:bg-black/50"
      >
        <div className="flex h-5 items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            // While a citizen is on display the input just shows the
            // name and is read-only; searching starts via Delete /
            // ArrowDown.
            value={
              selected && !editing
                ? `${citizenDisplayName(selected)}${
                    selected.citizen_id ? ` ${displayCitizenId(selected.citizen_id)}` : ""
                  }`
                : query
            }
            readOnly={showCitizen}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setActiveIndex(0);
            }}
            onFocus={() => {
              if (!showCitizen) setOpen(true);
            }}
            onBlur={revert}
            onKeyDown={handleKeyDown}
            aria-label="Search citizen"
            className="h-5 min-w-0 flex-1 bg-transparent !text-[10px] leading-5 focus:outline-none"
          />
          {selected && !editing ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                tabIndex={-1}
                onClick={() => onEdit(selected)}
                aria-label="Edit citizen"
                title="Edit citizen"
                className="inline-flex h-5 w-5 items-center justify-center text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
                </svg>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => onChange(null)}
                aria-label="Clear citizen"
                title="Clear"
                className="inline-flex h-5 w-5 items-center justify-center text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
              >
                <IconUserX size={13} aria-hidden />
              </button>
            </div>
          ) : null}
        </div>
        {/* Address rows — the area always reserves height so the field
            stays a stable size whether or not a citizen is set. */}
        <div className="flex min-h-[42px] flex-col">
          {selected && !editing ? (
            <>
              {selected.address_line ? (
                <span className="block text-[10px] leading-[14px] text-muted-foreground">
                  {selected.address_line}
                </span>
              ) : null}
              {selectedCity || selectedNation ? (
                <span className="block text-[10px] leading-[14px] text-muted-foreground">
                  {selectedCity?.name ?? ""}
                  {selectedCity && selectedNation ? ", " : ""}
                  {selectedNation ? (
                    <span style={{ color: selectedNation.color_hex }}>
                      {selectedNation.name}
                    </span>
                  ) : null}
                </span>
              ) : null}
              {selectedCity?.code ? (
                <span className="block text-[10px] leading-[14px] text-muted-foreground">
                  {selectedCity.code}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      {open && !showCitizen ? (
        <div
          ref={listRef}
          role="listbox"
          // tabIndex -1 so the scrollable container isn't itself a tab
          // stop (Chrome makes overflowing scrollers keyboard-focusable).
          tabIndex={-1}
          className="absolute left-0 right-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-card shadow-md"
        >
          {options.map((opt, i) => {
            const active = i === activeIndex;
            if (opt.kind === "create") {
              return (
                <button
                  key="create"
                  type="button"
                  tabIndex={-1}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitOption(opt);
                  }}
                  className={cn(
                    "flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[10px]",
                    active
                      ? "bg-accent/40 text-foreground"
                      : "text-muted-foreground hover:bg-accent/40"
                  )}
                >
                  <Plus size={12} aria-hidden />
                  <span>Add new citizen</span>
                </button>
              );
            }
            const parts = addressParts(opt.citizen, cities, nations);
            return (
              <button
                key={opt.citizen.id}
                type="button"
                tabIndex={-1}
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitOption(opt);
                }}
                className={cn(
                  "flex w-full flex-col items-start px-3 py-1.5 text-left",
                  active ? "bg-accent/40" : "hover:bg-accent/40"
                )}
              >
                <span className="text-[10px]">
                  {citizenDisplayName(opt.citizen)}
                </span>
                <span className="block text-[10px] leading-[14px] text-muted-foreground">
                  {parts.cityName ?? ""}
                  {parts.cityName && parts.nation ? ", " : ""}
                  {parts.nation ? (
                    <span style={{ color: parts.nation.color_hex }}>
                      {parts.nation.name}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function CitizenDialog({
  mode,
  role,
  existing,
  cities,
  nations,
  allCitizenIds,
  onCancel,
  onSubmit,
}: {
  mode: "create" | "edit";
  role?: "sender" | "receiver";
  existing?: Citizen | null;
  cities: City[];
  nations: Nation[];
  allCitizenIds: string[];
  onCancel: () => void;
  onSubmit: (fields: {
    first_name: string;
    last_name: string;
    citizen_id: string | null;
    city_id: string | null;
    nation_id: string | null;
    middle_name: string | null;
    honorific: string | null;
    title: string | null;
    suffix: string | null;
    name_display_format: string | null;
    address_line: string | null;
  }) => Promise<void>;
}) {
  const [firstName, setFirstName] = useState(existing?.first_name ?? "");
  const [lastName, setLastName] = useState(existing?.last_name ?? "");
  const [middleName, setMiddleName] = useState(existing?.middle_name ?? "");
  const [honorific, setHonorific] = useState(existing?.honorific ?? "");
  const [jobTitle, setJobTitle] = useState(existing?.title ?? "");
  const [suffix, setSuffix] = useState(existing?.suffix ?? "");
  const [nameDisplayFormat, setNameDisplayFormat] = useState(existing?.name_display_format ?? "");
  const [addressLine, setAddressLine] = useState(existing?.address_line ?? "");
  const [citizenId, setCitizenId] = useState(displayCitizenId(existing?.citizen_id));
  const [cityId, setCityId] = useState(existing?.city_id ?? "");
  const [nationId, setNationId] = useState(existing?.nation_id ?? "");
  const [pending, startTransition] = useTransition();

  const cityById = useMemo(
    () => new Map(cities.map((c) => [c.id, c])),
    [cities]
  );
  const availableCities = useMemo(
    () => (nationId ? cities.filter((c) => c.nation_id === nationId) : cities),
    [cities, nationId]
  );
  const takenIds = useMemo(() => {
    const s = new Set(allCitizenIds);
    if (existing?.citizen_id) s.delete(existing.citizen_id);
    return s;
  }, [allCitizenIds, existing]);

  function updateNation(v: string) {
    setNationId(v);
    if (cityId) {
      const currentCity = cityById.get(cityId);
      if (currentCity && currentCity.nation_id !== v) setCityId("");
    }
  }
  function updateCity(v: string) {
    setCityId(v);
    if (v) {
      const city = cityById.get(v);
      if (city) setNationId(city.nation_id);
    }
  }

  const cidInvalid = citizenId.length > 0 && !isValidCitizenId(citizenId);
  const cidDuplicate = citizenId.length > 0 && takenIds.has(toStorageCitizenId(citizenId) ?? "");
  const canSubmit = (firstName.trim().length > 0 || lastName.trim().length > 0) && !cidInvalid && !cidDuplicate && !pending;
  const title =
    mode === "edit"
      ? `Edit citizen · ${existing ? citizenFullName(existing) : ""}`
      : role
        ? `New ${role} · Hero`
        : "New citizen · Hero";
  const submitLabel = mode === "edit" ? "Save changes" : "Create citizen";
  const submitPendingLabel = mode === "edit" ? "Saving…" : "Creating…";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    startTransition(async () => {
      await onSubmit({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        citizen_id: toStorageCitizenId(citizenId),
        city_id: cityId || null,
        nation_id: nationId || null,
        middle_name: middleName.trim() || null,
        honorific: honorific || null,
        title: jobTitle.trim() || null,
        suffix: suffix || null,
        name_display_format: nameDisplayFormat || null,
        address_line: addressLine.trim() || null,
      });
    });
  }

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onCancel}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-md border border-border bg-card p-6 shadow-xl"
      >
        <h3 className="mb-4 font-mono text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          {title}
        </h3>
        <div className="flex flex-col gap-3">
          {/* Row 1: Honorific + First name + Middle name */}
          <div className="grid grid-cols-[100px_1fr_1fr] gap-3">
            <div className="flex flex-col gap-1">
              <Label>Honorific</Label>
              <Select
                value={honorific}
                onChange={(e) => setHonorific(e.target.value)}
                className="h-8"
              >
                <option value="">—</option>
                {CITIZEN_HONORIFICS.map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label>First name</Label>
              <Input
                autoFocus
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>Middle name</Label>
              <Input
                value={middleName}
                onChange={(e) => setMiddleName(e.target.value)}
                className="h-8"
              />
            </div>
          </div>
          {/* Row 2: Last name + Suffix */}
          <div className="grid grid-cols-[1fr_100px] gap-3">
            <div className="flex flex-col gap-1">
              <Label>Last name</Label>
              <Input
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>Suffix</Label>
              <Select
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                className="h-8"
              >
                <option value="">—</option>
                {CITIZEN_SUFFIXES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </div>
          </div>
          {/* Row 3: Title + Name display format */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label>Title</Label>
              <Input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Chief Inspector"
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label>Name display format</Label>
              <Select
                value={nameDisplayFormat}
                onChange={(e) => setNameDisplayFormat(e.target.value)}
                className="h-8"
              >
                <option value="">First &amp; Last</option>
                {NAME_DISPLAY_FORMATS.map((f) => (
                  <option key={f} value={f}>{NAME_DISPLAY_FORMAT_LABELS[f]}</option>
                ))}
              </Select>
            </div>
          </div>
          {/* Row 4: Address line / organization */}
          <div className="flex flex-col gap-1">
            <Label>Address line / organization</Label>
            <Input
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="e.g. Ministry of Posts"
              className="h-8"
            />
          </div>
          {/* Row 5: Citizen ID */}
          <div className="flex flex-col gap-1">
            <Label>Citizen ID</Label>
            <div className="relative flex items-center">
              <Input
                value={citizenId}
                onChange={(e) => setCitizenId(formatCitizenIdInput(e.target.value))}
                placeholder="#0042"
                maxLength={5}
                className={cn(
                  "h-8 pr-8",
                  (cidInvalid || cidDuplicate) &&
                    "ring-2 ring-destructive ring-offset-0"
                )}
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setCitizenId(displayCitizenId(generateRandomCitizenId(takenIds)))}
                aria-label="Generate random citizen ID"
                title="Generate random ID"
                className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <circle cx="8" cy="8" r="1.1" fill="currentColor" />
                  <circle cx="12" cy="12" r="1.1" fill="currentColor" />
                  <circle cx="16" cy="16" r="1.1" fill="currentColor" />
                </svg>
              </button>
            </div>
            {cidDuplicate ? (
              <span className="text-[11px] text-destructive">
                That citizen ID is already in use.
              </span>
            ) : cidInvalid ? (
              <span className="text-[11px] text-destructive">
                Use # + 4 chars (A–Z without I, or 0–9).
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                Leave blank or click the die for a random ID.
              </span>
            )}
          </div>
          {/* Row 6: City + Nation */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label>City</Label>
              <Select
                value={cityId}
                onChange={(e) => updateCity(e.target.value)}
                className="h-8"
              >
                <option value="">—</option>
                {availableCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label>Nation</Label>
              <Select
                value={nationId}
                onChange={(e) => updateNation(e.target.value)}
                className="h-8"
              >
                <option value="">—</option>
                {nations.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!canSubmit}>
            {pending ? (
              <>
                <Spinner />
                {submitPendingLabel}
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

function AutoTextarea({
  value,
  onChange,
  minRows = 2,
  className,
  ...rest
}: {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  minRows?: number;
  className?: string;
} & Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange" | "rows" | "className"
>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <Textarea
      ref={ref}
      value={value}
      onChange={onChange}
      rows={minRows}
      className={cn("resize-none overflow-hidden", className)}
      {...rest}
    />
  );
}

/**
 * Letter group pill: [icon][abbr][sequence] with a border in the storyline
 * color. Use anywhere we display a letter group id like "U2".
 */
function LetterGroupPill({
  storyline,
  sequence,
  className,
}: {
  storyline: Pick<Storyline, "abbreviation" | "color_hex"> | undefined;
  sequence: number;
  className?: string;
}) {
  const abbr = storyline?.abbreviation ?? "?";
  const color = storyline?.color_hex ?? "#888888";
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border-[1.5px] bg-card px-1.5 font-mono text-[11px] font-normal normal-case leading-none tracking-normal text-white",
        className
      )}
      style={{ borderColor: color }}
    >
      <Mails size={11} aria-hidden className="shrink-0" />
      <span className="whitespace-nowrap">
        {abbr}
        {sequence}
      </span>
    </span>
  );
}

/**
 * Storyline pill: a filled circle on the left (storyline icon over the
 * storyline color) visually overlapping a bordered pill on the right
 * (storyline name in white, border in the storyline color). Meant for
 * the storylines list panel and breadcrumbs.
 */
function StorylinePill({
  storyline,
  className,
}: {
  storyline: Pick<
    Storyline,
    "name" | "abbreviation" | "color_hex" | "icon_type" | "icon_value"
  >;
  className?: string;
}) {
  const color = storyline.color_hex;
  const fg = readableOnHex(color);
  return (
    <span
      className={cn(
        "relative inline-flex h-6 items-center",
        className
      )}
    >
      {/* Pill body. Left padding reserves room for the icon square that
          overlaps the left cap. */}
      <span
        className="inline-flex h-6 min-w-0 items-center rounded-md border-[1.5px] bg-card pl-7 pr-1.5 font-mono text-[11px] font-normal normal-case leading-none tracking-normal text-white"
        style={{ borderColor: color }}
      >
        <span className="truncate">{storyline.name}</span>
      </span>
      {/* Rounded-square icon tile (storyline icon over fill). Matches the
          pill's corner radius so the left cap reads as one shape. */}
      <span
        aria-hidden
        className="absolute left-0 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md"
        style={{ background: color, color: fg }}
      >
        {storyline.icon_value ? (
          <IconDisplay
            type={storyline.icon_type}
            value={storyline.icon_value}
            size={12}
          />
        ) : (
          <span className="font-mono text-[10px] font-semibold">
            {storyline.abbreviation}
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * Report segment pill: [megaphone][report_id] with the storyline color as
 * a stroke/border and the fill being card grey tinted slightly toward the
 * storyline color. Use alongside LetterGroupPill / InspectionLetterPill.
 */
function ReportSegmentPill({
  storyline,
  reportId,
  className,
}: {
  storyline: Pick<Storyline, "color_hex"> | undefined;
  reportId: string;
  className?: string;
}) {
  const color = storyline?.color_hex ?? "#888888";
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-transparent px-1.5 font-mono text-[11px] font-normal normal-case leading-none tracking-normal text-white",
        className
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 40%, var(--card))`,
      }}
    >
      <Megaphone size={11} aria-hidden className="shrink-0" />
      <span className="whitespace-nowrap">{reportId}</span>
    </span>
  );
}

/**
 * Inspection letter pill: [icon][content_id] filled with the storyline
 * color. Use wherever we display an inspection letter id like "L-U2/a".
 */
function InspectionLetterPill({
  storyline,
  contentId,
  className,
}: {
  storyline: Pick<Storyline, "color_hex"> | undefined;
  contentId: string;
  className?: string;
}) {
  const color = storyline?.color_hex ?? "#888888";
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-transparent px-1.5 font-mono text-[11px] font-normal normal-case leading-none tracking-normal text-white",
        className
      )}
      style={{ background: color }}
    >
      <MailOpen size={11} aria-hidden className="shrink-0" />
      <span className="whitespace-nowrap">{contentId}</span>
    </span>
  );
}

/**
 * Action pill: rounded rectangle filled with the action's color, showing
 * the action icon and name. Icon + text adopt the same foreground color
 * the action icon uses on the actions tab (readable on the action color).
 */
function ActionPill({
  name,
  iconType,
  iconValue,
  colorHex,
  iconOnly,
  className,
}: {
  name: string;
  iconType: IconType;
  iconValue: string | null;
  colorHex: string;
  iconOnly?: boolean;
  className?: string;
}) {
  const fg = readableOnHex(colorHex);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-transparent font-mono text-[11px] font-normal normal-case leading-none tracking-normal",
        iconOnly ? "w-6 justify-center px-0" : "px-1.5",
        className
      )}
      style={{ background: colorHex, color: fg }}
      title={iconOnly ? name : undefined}
      aria-label={iconOnly ? name : undefined}
    >
      {iconValue ? (
        <IconDisplay
          type={iconType}
          value={iconValue}
          size={11}
          className="shrink-0"
        />
      ) : null}
      {iconOnly ? null : <span className="whitespace-nowrap">{name}</span>}
    </span>
  );
}

function readableOnHex(hex: string): string {
  const h = hex.replace(/^#/, "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return "#ffffff";
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? "#0b0d10" : "#ffffff";
}

/**
 * Impact-tile wrapper that adds two layers of collab chrome around the
 * stock ImpactTile / NationImpactTile:
 *
 * - **Focus ring** via `<FieldHighlight>` so a peer focusing this tile shows
 *   their color around it. The `data-focus-field` attribute stamped by
 *   FieldHighlight is what `ActionEditor.handleEnterFocus` reads to derive
 *   the column key from the bubbled focus event — no need to wire explicit
 *   onFocus handlers into the underlying button/input.
 * - **Remote-change flash** — when the `value` prop changes more than
 *   ~250ms after the user's last click on this tile's own +/- (or any
 *   typing), the wrapper assumes the change came from a peer and pulses a
 *   yellow inset ring for ~600ms. Local clicks set `lastLocalChangeAtRef`
 *   right before calling `onChange`, so they're correctly suppressed.
 */
function HighlightableImpactTile({
  peers,
  focusKey,
  value,
  onChange,
  children,
}: {
  peers: PresencePeer[];
  focusKey: PresenceFocus;
  value: number;
  onChange: (v: number) => void;
  children: (value: number, onChange: (v: number) => void) => React.ReactNode;
}) {
  const [flashColor, setFlashColor] = useState<string | null>(null);
  const lastLocalChangeAtRef = useRef(0);
  const prevValueRef = useRef(value);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevValueRef.current = value;
      return;
    }
    if (prevValueRef.current === value) return;
    prevValueRef.current = value;
    const sinceLocal = Date.now() - lastLocalChangeAtRef.current;
    if (sinceLocal < 250) return;
    // Prefer the peer who currently has focus on this tile (almost always
    // the same peer who just clicked +/-); fall back to white so the
    // change is still visible if focus has already moved away.
    const focused = peers.find(
      (p) =>
        p.focus &&
        p.focus.table === focusKey.table &&
        p.focus.recordId === focusKey.recordId &&
        p.focus.field === focusKey.field
    );
    setFlashColor(focused?.color ?? "#ffffff");
    const t = setTimeout(() => setFlashColor(null), 600);
    return () => clearTimeout(t);
    // peers / focusKey fields intentionally omitted from deps — we only
    // want this effect to re-run on value change. The latest peers from
    // the value-change render is captured in the closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function handleChange(v: number) {
     
    lastLocalChangeAtRef.current = Date.now();
    onChange(v);
  }

  // While flashing, suppress FieldHighlight's own ring (passing focusKey=null)
  // so the flash is the single visible indicator. Otherwise the outer
  // FieldHighlight ring + the inner flash ring rendered concentrically as a
  // distinctive "double ring" — same color but at two radii.
  return (
    <FieldHighlight
      peers={peers}
      focusKey={flashColor ? null : focusKey}
      className="rounded-md p-0.5 transition-shadow"
    >
      <div
        className="rounded-md transition-shadow"
        style={
          flashColor
            ? { boxShadow: `0 0 0 2px ${flashColor}` }
            : undefined
        }
      >
        { }
        {children(value, handleChange)}
      </div>
    </FieldHighlight>
  );
}

function ActionEditor({
  action,
  templates,
  templateGroups,
  nations,
  segments,
  storyline,
  nextGroup,
  nextDayLetters,
  allLetters,
  groupId,
  days,
  currentLetterDayId,
  endingVariables,
  endingValues,
  siblingTemplateIds,
  onChange,
  onDelete,
  onDuplicate,
  onOpenSegment,
  segmentOpen,
  onOpenLetter,
  letterOpen,
  highlighted,
}: {
  action: ActionState;
  templates: ActionTemplate[];
  templateGroups: ActionTemplateGroup[];
  nations: Nation[];
  segments: ReportSegmentView[];
  storyline: Storyline | undefined;
  nextGroup: Pick<LetterGroup, "id" | "storyline_id" | "sequence" | "name"> | null;
  nextDayLetters: InspectionLetterView[];
  allLetters: InspectionLetterView[];
  groupId: string;
  days: Day[];
  currentLetterDayId: string | null;
  endingVariables: EndingVariable[];
  endingValues: EndingVariableValue[];
  /** Template IDs already in use by OTHER actions on this letter — used to
   *  filter the "Change type to…" picker so a stray click can't trip the
   *  partial unique index `actions_letter_template_unique`. */
  siblingTemplateIds: string[];
  onChange: (patch: Partial<ActionState>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onOpenSegment: () => void;
  segmentOpen: boolean;
  onOpenLetter: () => void;
  letterOpen: boolean;
  /** Outline this editor — the action is the one selected in the graph
   *  (via a chip / connector-line click) so it's easy to spot here. */
  highlighted?: boolean;
}) {
  const [creatingLetter, startCreateLetter] = useTransition();
  const [creatingSegment, startCreateSegment] = useTransition();
  const { peers, setFocus, selfColor } = usePresenceContext();
  const nextLetterFocus: PresenceFocus = {
    table: "actions",
    recordId: action.id,
    field: "next_letter_id",
  };
  const segmentFocus: PresenceFocus = {
    table: "actions",
    recordId: action.id,
    field: "report_segment_id",
  };

  // The letter this action's next-letter link currently points at (any
  // letter, resolved against the full set). Dropdown rows are the next
  // day's letters, plus the current target if it sits outside that day
  // (an older link or a further-out graph drag) so the active selection
  // is always visible and selectable.
  const currentNextLetter = action.next_letter_id
    ? allLetters.find((l) => l.id === action.next_letter_id) ?? null
    : null;
  // When currentNextLetter is in a piece group, nextDayLetters already holds
  // the canonical (lowest-piece) sibling — compare by piece-group key so we
  // don't inject a duplicate entry for a non-canonical piece.
  const currentNextLetterKey = currentNextLetter
    ? pieceGroupKey(currentNextLetter)
    : null;
  const pickableLetters = useMemo(
    () =>
      currentNextLetter &&
      !nextDayLetters.some((l) =>
        currentNextLetterKey !== null
          ? pieceGroupKey(l) === currentNextLetterKey
          : l.id === currentNextLetter.id
      )
        ? [currentNextLetter, ...nextDayLetters]
        : nextDayLetters,
    [currentNextLetter, currentNextLetterKey, nextDayLetters]
  );

  // Count members in each piece-group across the full letter set so the picker
  // (and the current-target pill) can render `L-X1/a (2)` for collapsed groups.
  const pieceGroupCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of allLetters) {
      const k = pieceGroupKey(l);
      if (k !== null) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [allLetters]);
  function letterPickerLabel(l: InspectionLetterView): string {
    const k = pieceGroupKey(l);
    if (k === null) return l.content_id;
    const count = pieceGroupCounts.get(k) ?? 0;
    return count > 1
      ? `${pieceGroupContentId(l)} (${count})`
      : pieceGroupContentId(l);
  }
  // Collapse piece-group siblings to a single option keyed by the lowest-piece
  // member id. Standalone letters pass through untouched.
  const collapsedPickable = useMemo(() => {
    const seenKey = new Set<string>();
    const seenId = new Set<string>();
    const out: InspectionLetterView[] = [];
    // Sort piece members ascending so the first occurrence of a key is the
    // canonical (lowest-piece) sibling.
    const sorted = pickableLetters
      .slice()
      .sort((a, b) => (a.piece ?? 0) - (b.piece ?? 0));
    for (const l of sorted) {
      const k = pieceGroupKey(l);
      if (k !== null) {
        if (seenKey.has(k)) continue;
        seenKey.add(k);
      } else {
        if (seenId.has(l.id)) continue;
        seenId.add(l.id);
      }
      out.push(l);
    }
    // Restore the upstream display order (chronological by day, then by id)
    // by re-sorting against the original pickableLetters index.
    const orderIdx = new Map(pickableLetters.map((l, i) => [l.id, i]));
    out.sort(
      (a, b) =>
        (orderIdx.get(a.id) ?? 0) - (orderIdx.get(b.id) ?? 0)
    );
    return out;
  }, [pickableLetters]);

  // Resolve "which sub-field just got focus" by walking up from `e.target`
  // to the nearest `[data-focus-field]` marker (stamped by FieldHighlight).
  // Falls back to a generic "editing" field so peers still see the action is
  // active even for sub-fields we haven't instrumented (impact tiles, ending
  // selects). On focus leaving the entire action (`relatedTarget` outside
  // the wrapper), clear focus.
  function handleEnterFocus(e: React.FocusEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    const fieldEl = target.closest("[data-focus-field]");
    const field =
      fieldEl?.getAttribute("data-focus-field") || "editing";
    setFocus({ table: "actions", recordId: action.id, field });
  }
  function handleLeaveFocus(e: React.FocusEvent<HTMLDivElement>) {
    const wrapper = e.currentTarget;
    const stayingWithin = wrapper.contains(e.relatedTarget as Node | null);
    if (!stayingWithin) setFocus(null);
  }

  const currentDay = currentLetterDayId
    ? days.find((d) => d.id === currentLetterDayId) ?? null
    : null;
  const nextDay = currentDay
    ? days.find((d) => d.number > currentDay.number) ?? null
    : null;
  const tpl = action.action_template_id
    ? templates.find((t) => t.id === action.action_template_id)
    : undefined;
  const isUnset = !tpl;
  const name = tpl?.name ?? "Unset action type";
  const iconType: IconType = tpl?.icon_type ?? "lucide";
  const iconValue = tpl?.icon_value ?? null;
  const colorHex = tpl?.color_hex ?? "#3f3f46";

  const orderedNations = nations
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter((n) => NATION_IMPACT_KEYS[n.name.toLowerCase()]);

  const nextLetterSummary = currentNextLetter?.summary ?? "";
  const reportSegment = action.report_segment_id
    ? segments.find((s) => s.id === action.report_segment_id) ?? null
    : null;
  const reportSummary = reportSegment?.summary ?? "";

  const nextLetterPill =
    action.next_letter_id && storyline ? (
      currentNextLetter ? (
        <InspectionLetterPill
          storyline={storyline}
          contentId={letterPickerLabel(currentNextLetter)}
        />
      ) : (
        // The FK auto-nulls on target delete, so an unresolvable link is
        // rare — surface it so the user can re-pick or clear it.
        <span
          className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-destructive bg-destructive/15 px-1.5 font-mono text-[11px] font-normal normal-case leading-none tracking-normal text-destructive"
          title="This action's next-letter target no longer exists. Pick a new one or set to (Unset)."
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          </svg>
          <span className="whitespace-nowrap">(missing)</span>
        </span>
      )
    ) : null;

  const nextLetterItems: PillSelectItem[] = [
    ...collapsedPickable.map<PillSelectItem>((l) => {
      // An option is active if the FK matches directly, or if the FK points at
      // any sibling within the same piece group (pre-Phase-1 data or an
      // in-flight optimistic value before the server rewrites to canonical).
      const lKey = pieceGroupKey(l);
      const isActive =
        action.next_letter_id === l.id ||
        (lKey !== null &&
          currentNextLetterKey !== null &&
          lKey === currentNextLetterKey);
      return {
        key: l.id,
        active: isActive,
        label: (
          <>
            <InspectionLetterPill
              storyline={storyline}
              contentId={letterPickerLabel(l)}
            />
            {l.summary ? (
              <span className="truncate text-muted-foreground">
                {l.summary.slice(0, 24)}
              </span>
            ) : null}
          </>
        ),
        onPick: () => onChange({ next_letter_id: l.id }),
      };
    }),
    nextGroup
      ? {
          key: "__new_letter",
          muted: true,
          label: (
            <span className="inline-flex items-center gap-1.5">
              <MailOpen size={13} aria-hidden />
              Add Letter
            </span>
          ),
          onPick: () =>
            startCreateLetter(async () => {
              const { letterId } = await createLetterInNextGroup(groupId);
              onChange({ next_letter_id: letterId });
            }),
        }
      : {
          key: "__new_group_and_letter",
          muted: true,
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Mails size={13} aria-hidden />
              Add Letter Group + Letter
            </span>
          ),
          onPick: () =>
            startCreateLetter(async () => {
              const { letterId } =
                await createNextLetterGroupAndLetter(groupId);
              onChange({ next_letter_id: letterId });
            }),
        },
    {
      key: "__unset",
      divider: true,
      label: (
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <MailXIcon size={13} />
          Clear Next Letter
        </span>
      ),
      active: !action.next_letter_id,
      onPick: () => onChange({ next_letter_id: null }),
    },
  ];

  const reportPill = reportSegment ? (
    <ReportSegmentPill
      storyline={storyline}
      reportId={reportSegment.report_id}
    />
  ) : null;

  const reportItems: PillSelectItem[] = [
    ...segments.map<PillSelectItem>((s) => ({
      key: s.id,
      active: action.report_segment_id === s.id,
      label: (
        <ReportSegmentPill storyline={storyline} reportId={s.report_id} />
      ),
      onPick: () => onChange({ report_segment_id: s.id }),
    })),
    {
      key: "__new_segment",
      muted: true,
      label: (
        <span className="inline-flex items-center gap-1.5">
          <Megaphone size={13} aria-hidden />
          Add Report Segment
        </span>
      ),
      onPick: () =>
        startCreateSegment(async () => {
          if (currentDay && !nextDay) {
            const { segmentId } = await createNextDayAndReportSegment(
              groupId,
              currentDay.number
            );
            onChange({ report_segment_id: segmentId });
          } else {
            const { segmentId } = await createReportSegmentForGroup(
              groupId,
              nextDay?.id ?? null
            );
            onChange({ report_segment_id: segmentId });
          }
        }),
    },
    {
      key: "__unset",
      divider: true,
      label: (
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <SpeakerphoneXIcon size={13} />
          Clear Linked Report
        </span>
      ),
      active: !action.report_segment_id,
      onPick: () => onChange({ report_segment_id: null }),
    },
  ];

  // Selected-action outline uses the current user's avatar color so it
  // matches the highlighted chip / connector line in the graph.
  const highlightColor = selfColor ?? "var(--ring)";
  return (
    <div
      className={cn(
        "@container relative rounded-md border bg-black/20 p-3 transition-colors",
        highlighted ? "" : "border-border"
      )}
      style={
        highlighted
          ? {
              borderColor: highlightColor,
              boxShadow: `0 0 0 1px ${highlightColor}`,
            }
          : undefined
      }
      onFocus={handleEnterFocus}
      onBlur={handleLeaveFocus}
    >
      {/* Header row: icon + name. The kebab is rendered LAST in the card
          (absolutely positioned top-right) so it is the final tab stop
          of the row before Tab moves to the next action. `pr-7` keeps
          the name clear of the absolute kebab. */}
      <div className="mb-2 flex items-center gap-2 pr-7">
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded",
            isUnset && "ring-1 ring-warning/40"
          )}
          style={{ background: colorHex, color: readableOnHex(colorHex) }}
        >
          {isUnset ? (
            <HelpCircle size={16} aria-hidden />
          ) : iconValue ? (
            <IconDisplay type={iconType} value={iconValue} size={16} />
          ) : null}
        </span>
        <span
          className={cn(
            "min-w-0 flex-1 truncate font-semibold",
            isUnset && "text-muted-foreground"
          )}
        >
          {name}
        </span>
        {isUnset ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-warning-foreground ring-1 ring-warning/40"
            title="This action has no type. Pick one via Change type to…"
          >
            <AlertTriangle size={9} aria-hidden />
            type unset
          </span>
        ) : null}
      </div>

      {/* Two-column body: left = Report then Next letter (with summaries),
          right = impacts + variables. Falls back to a single column on
          narrow surfaces (e.g. the graph's forceNarrow embed) via the
          card's @container query. */}
      <div className="grid grid-cols-1 gap-3 @[360px]:grid-cols-[2fr_3fr]">
        {/* LEFT column */}
        <div className="flex min-w-0 flex-col gap-3">
          <LinkField
            label="Report"
            pill={reportPill}
            pillNavigates={!!action.report_segment_id}
            navAriaLabel="Open report segment"
            onPillClick={onOpenSegment}
            pillActive={segmentOpen}
            items={reportItems}
            chevronAriaLabel="Pick report segment"
            summary={reportSummary}
            focusKey={segmentFocus}
            peers={peers}
            creating={creatingSegment}
          />
          <LinkField
            label="Next letter"
            pill={nextLetterPill}
            pillNavigates={!!action.next_letter_id && !!currentNextLetter}
            navAriaLabel="Open next letter"
            onPillClick={onOpenLetter}
            pillActive={letterOpen}
            items={nextLetterItems}
            chevronAriaLabel="Pick next letter"
            summary={nextLetterSummary}
            focusKey={nextLetterFocus}
            peers={peers}
            creating={creatingLetter}
          />
        </div>

        {/* RIGHT column */}
        <div className="flex min-w-0 flex-col gap-3">
          <ImpactBlock
            action={action}
            actionId={action.id}
            orderedNations={orderedNations}
            onChange={onChange}
            peers={peers}
          />
          <EndingAssignmentsSection
            actionId={action.id}
            peers={peers}
            assignments={action.ending_assignments}
            variables={endingVariables}
            values={endingValues}
            onChange={(next) => onChange({ ending_assignments: next })}
          />
        </div>
      </div>

      <LastUpdatedFooter
        at={action.updated_at}
        by={action.updated_by}
        hidden={peers.some((p) => p.focus?.recordId === action.id)}
      />

      {/* Kebab is the card's last DOM child → the last tab stop in the
          row. Positioned to sit visually in the header's top-right.
          "Change type to…" expands into a submenu listing every template
          not already in use on this letter. */}
      <div className="absolute right-3 top-3">
        <OverflowMenu
          items={[
            {
              label: "Change type to…",
              icon: <Replace size={12} aria-hidden />,
              submenu: (() => {
                const exclude = new Set(siblingTemplateIds);
                const eligibleByGroup = new Map<string, ActionTemplate[]>();
                for (const t of templates) {
                  if (exclude.has(t.id)) continue;
                  if (t.id === action.action_template_id) continue;
                  if (!t.group_id) continue;
                  const arr = eligibleByGroup.get(t.group_id) ?? [];
                  arr.push(t);
                  eligibleByGroup.set(t.group_id, arr);
                }
                if (eligibleByGroup.size === 0) {
                  return [
                    {
                      label: "(no other types available)",
                      onClick: () => {},
                    },
                  ];
                }
                // Render in group sort order. Solo-member groups flatten
                // to a single clickable item; multi-member groups expose
                // their actions in a nested submenu.
                return templateGroups
                  .filter((g) => eligibleByGroup.has(g.id))
                  .map((g) => {
                    const members = (
                      eligibleByGroup.get(g.id) ?? []
                    ).slice().sort((a, b) => a.sort_order - b.sort_order);
                    if (members.length === 1) {
                      const m = members[0];
                      return {
                        label: m.name,
                        icon: <CompositeActionChip members={[m]} size={14} />,
                        onClick: () => {
                          onChange({ action_template_id: m.id });
                        },
                      };
                    }
                    const label =
                      g.name?.trim() ||
                      members.map((m) => m.name).join(" + ");
                    return {
                      label,
                      icon: (
                        <CompositeActionChip members={members} size={14} />
                      ),
                      submenu: members.map((m) => ({
                        label: m.name,
                        icon: (
                          <CompositeActionChip members={[m]} size={14} />
                        ),
                        onClick: () => {
                          onChange({ action_template_id: m.id });
                        },
                      })),
                    };
                  });
              })(),
            },
            {
              label: "Duplicate as new (unset)",
              icon: <Copy size={12} aria-hidden />,
              onClick: onDuplicate,
            },
            { separator: true },
            {
              label: "Delete Action",
              intent: "destructive",
              icon: <Trash2 size={12} aria-hidden />,
              onClick: onDelete,
            },
          ]}
        />
      </div>
    </div>
  );
}


/** A "Next letter" / "Report" field row inside ActionRow.
 *
 *  Visually one dropdown control (matching the styling of the delivery-
 *  override <DaySelect>): a bordered shell with a chevron on the right.
 *  Inside the shell are two click regions:
 *    - Pill area (left, flex-1): navigates to the linked record on click.
 *    - Chevron area (right): opens the picker dropdown to change the
 *      selection. Dropdown items are still rendered as pills.
 *  When `creating` is true, the row collapses to the existing
 *  <CreatingPill /> placeholder while a server-action runs. */
function LinkField({
  label,
  pill,
  pillNavigates,
  navAriaLabel,
  onPillClick,
  pillActive,
  items,
  chevronAriaLabel,
  summary,
  focusKey,
  peers,
  creating,
}: {
  label: string;
  pill: React.ReactNode | null;
  pillNavigates: boolean;
  navAriaLabel: string;
  onPillClick: () => void;
  pillActive: boolean;
  items: PillSelectItem[];
  chevronAriaLabel: string;
  summary: string;
  focusKey: PresenceFocus;
  peers: PresencePeer[];
  creating: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Highlighted option index for keyboard navigation. -1 = nothing
  // highlighted (mouse mode). Arrow keys move it; Enter commits it.
  const [activeIndex, setActiveIndex] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  // Keep the highlighted option scrolled into view as arrows move it.
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelectorAll("[role='option']")[
      activeIndex
    ] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  function openMenu() {
    // Highlight the currently-active item (or the first) so Enter has a
    // sensible target the moment the menu opens.
    const activeAt = items.findIndex((it) => it.active);
    setActiveIndex(activeAt >= 0 ? activeAt : 0);
    setOpen(true);
  }
  function commitAt(idx: number) {
    const item = items[idx];
    if (!item) return;
    item.onPick();
    setOpen(false);
  }
  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(items.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (activeIndex >= 0) commitAt(activeIndex);
    }
  }
  return (
    <div className="flex min-w-0 flex-col items-start gap-0.5">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/60">
        {label}
      </span>
      <div className="flex h-8 w-full items-center">
        {creating ? (
          <CreatingPill />
        ) : (
          <FieldHighlight
            peers={peers}
            focusKey={focusKey}
            className="w-full"
          >
            <div ref={ref} className="relative w-full">
              {/* Outer shell: clicking ANYWHERE except the pill opens
                   the dropdown. The pill is a nested button (with
                   stopPropagation) that navigates to the linked record.
                   Implemented as a <div role="button"> so we can have a
                   nested <button> for the pill — HTML disallows nested
                   <button>s. Height + bg match the delivery-override
                   <DaySelect> on the letter detail panel. The shell is
                   the single tab stop; menu options are reached with
                   arrows + Enter, not Tab. */}
              <div
                role="button"
                tabIndex={0}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-label={chevronAriaLabel}
                onClick={() => (open ? setOpen(false) : openMenu())}
                onKeyDown={handleKeyDown}
                className="flex h-8 w-full cursor-pointer items-center overflow-hidden rounded-md bg-black/35 transition-colors hover:bg-black/50 focus:outline-none focus-visible:ring-1 focus-visible:ring-foreground/60"
              >
                <span className="flex min-w-0 flex-1 items-center pl-3 pr-1.5">
                  {pill ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (pillNavigates) onPillClick();
                      }}
                      aria-label={navAriaLabel}
                      title={navAriaLabel}
                      disabled={!pillNavigates}
                      className={cn(
                        "inline-flex min-w-0 items-center rounded-md focus:outline-none",
                        // When the linked record is open in another
                        // panel, ring the pill itself (not the shell).
                        pillActive && "ring-2 ring-foreground/60",
                        pillNavigates && !pillActive
                          ? "cursor-pointer hover:ring-1 hover:ring-foreground/30"
                          : pillNavigates
                            ? "cursor-pointer"
                            : "cursor-default"
                      )}
                    >
                      {pill}
                    </button>
                  ) : (
                    <span className="font-mono text-sm text-muted-foreground/60">
                      —
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "flex shrink-0 items-center justify-center pl-1 pr-2 transition-colors",
                    open
                      ? "text-foreground"
                      : "text-muted-foreground"
                  )}
                  aria-hidden
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </div>
              {open ? (
                <div
                  ref={listRef}
                  role="listbox"
                  className="absolute left-0 top-full z-20 mt-1 min-w-full max-h-64 overflow-auto rounded-md border border-border bg-card shadow-md"
                >
                  {items.map((item, idx) => (
                    <div key={item.key}>
                      {item.divider ? (
                        <div className="my-1 border-t border-border" />
                      ) : null}
                      <button
                        type="button"
                        tabIndex={-1}
                        role="option"
                        aria-selected={!!item.active}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          item.onPick();
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 px-2 py-1.5 text-left font-mono text-xs focus:outline-none",
                          idx === activeIndex && "bg-accent/60",
                          item.active && idx !== activeIndex && "bg-accent/30",
                          item.muted && "text-muted-foreground"
                        )}
                      >
                        {item.label}
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </FieldHighlight>
        )}
      </div>
      <p className="mt-0.5 min-h-[2lh] text-[10px] italic leading-snug text-muted-foreground/60">
        {summary}
      </p>
    </div>
  );
}

/** Impact tiles, regrouped per Figma: top row holds two sub-boxes —
 *  world impacts (demerits + world status) on the left and class
 *  affinities (working + gentry) on the right — and the bottom row is
 *  the five nation tiles full-width. Tile components and the underlying
 *  action columns are unchanged; only the wrappers differ from the
 *  previous layout. */
function ImpactBlock({
  action,
  actionId,
  orderedNations,
  onChange,
  peers,
}: {
  action: ActionState;
  actionId: string;
  orderedNations: Nation[];
  onChange: (patch: Partial<ActionState>) => void;
  peers: PresencePeer[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/60">
        Impact
      </span>
      <div className="grid grid-cols-2 gap-1.5">
        <div className="flex items-start gap-0.5 rounded-md bg-black/20 px-1.5 py-1">
          <HighlightableImpactTile
            peers={peers}
            focusKey={{
              table: "actions",
              recordId: actionId,
              field: "impact_demerits",
            }}
            value={action.impact_demerits}
            onChange={(v) =>
              onChange({ impact_demerits: v } as Partial<ActionState>)
            }
          >
            {(value, handleChange) => (
              <ImpactTile
                label="Demerits"
                icon={
                  <IconCircleMinus
                    size={14}
                    aria-hidden
                    className="text-red-500"
                  />
                }
                value={value}
                onChange={handleChange}
              />
            )}
          </HighlightableImpactTile>
          <HighlightableImpactTile
            peers={peers}
            focusKey={{
              table: "actions",
              recordId: actionId,
              field: "impact_world_status",
            }}
            value={action.impact_world_status}
            onChange={(v) =>
              onChange({ impact_world_status: v } as Partial<ActionState>)
            }
          >
            {(value, handleChange) => (
              <ImpactTile
                label="World Status"
                icon={
                  <IconWorldBolt
                    size={14}
                    aria-hidden
                    className="text-cyan-400"
                  />
                }
                value={value}
                onChange={handleChange}
              />
            )}
          </HighlightableImpactTile>
        </div>
        <div className="flex items-start gap-0.5 rounded-md bg-black/20 px-1.5 py-1">
          {CLASS_AFFINITY.map((c) => (
            <HighlightableImpactTile
              key={c.key}
              peers={peers}
              focusKey={{
                table: "actions",
                recordId: actionId,
                field: c.key,
              }}
              value={action[c.key]}
              onChange={(v) =>
                onChange({ [c.key]: v } as Partial<ActionState>)
              }
            >
              {(value, handleChange) => (
                <ImpactTile
                  label={c.label}
                  icon={c.icon}
                  value={value}
                  onChange={handleChange}
                />
              )}
            </HighlightableImpactTile>
          ))}
        </div>
      </div>
      <div className="flex items-start gap-0.5 rounded-md bg-black/20 px-1.5 py-1">
        {orderedNations.map((n) => {
          const key = NATION_IMPACT_KEYS[n.name.toLowerCase()];
          return (
            <HighlightableImpactTile
              key={n.id}
              peers={peers}
              focusKey={{
                table: "actions",
                recordId: actionId,
                field: key,
              }}
              value={action[key]}
              onChange={(v) =>
                onChange({ [key]: v } as Partial<ActionState>)
              }
            >
              {(value, handleChange) => (
                <NationImpactTile
                  nation={n}
                  value={value}
                  onChange={handleChange}
                />
              )}
            </HighlightableImpactTile>
          );
        })}
      </div>
    </div>
  );
}

function EndingAssignmentsSection({
  actionId,
  peers,
  assignments,
  variables,
  values,
  onChange,
}: {
  actionId: string;
  peers: PresencePeer[];
  assignments: EndingAssignmentState[];
  variables: EndingVariable[];
  values: EndingVariableValue[];
  onChange: (next: EndingAssignmentState[]) => void;
}) {
  // Variable is locked-in at insert time — to switch which variable an
  // action drives, delete the row and add a new one. Removes the entire
  // class of "picker-open with no variable yet" intermediate state, which
  // used to require a separate pending list and led to the dropdown
  // disappearing on reconciliation.
  function setValue(idx: number, valueId: string | null) {
    const next = assignments.slice();
    next[idx] = { ...next[idx], value_id: valueId };
    onChange(next);
  }
  function removeAt(idx: number) {
    const next = assignments.slice();
    next.splice(idx, 1);
    onChange(next);
  }
  function addWithVariable(variableId: string) {
    onChange([
      ...assignments,
      { variable_id: variableId, value_id: null },
    ]);
  }

  const chosenVariableIds = new Set(
    assignments.map((a) => a.variable_id).filter(Boolean)
  );

  const availableVariables = variables.filter(
    (v) => !chosenVariableIds.has(v.id)
  );

  const variableById = new Map(variables.map((v) => [v.id, v]));

  // Width (in monospace `ch`) of the longest assigned variable name —
  // every chip's name segment is set to this so the name|value dividers
  // line up vertically across stacked chips.
  const nameColCh = assignments.reduce((max, a) => {
    const n = variableById.get(a.variable_id)?.name.length ?? 0;
    return Math.max(max, n);
  }, 1);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/60">
        Variables
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        {/* No overflow-hidden here — it would clip the 2px outset
            FieldHighlight ring drawn around a focused chip. Each chip
            already clips its own text via its inner overflow-hidden. */}
        <div className="flex min-w-0 flex-col items-stretch gap-1">
          {assignments.map((a, idx) => {
            const variable = variableById.get(a.variable_id);
            const valuesForVar = values.filter(
              (v) => v.variable_id === a.variable_id
            );
            return (
              <ActionVariableChip
                key={`saved-${idx}`}
                variable={variable}
                valuesForVar={valuesForVar}
                valueId={a.value_id}
                nameColCh={nameColCh}
                onValueChange={(v) => setValue(idx, v)}
                onRemove={() => removeAt(idx)}
                focusKey={{
                  table: "actions",
                  recordId: actionId,
                  field: `ending_val_${idx}`,
                }}
                peers={peers}
              />
            );
          })}
        </div>
        <AddEndingVariableMenu
          variables={availableVariables}
          onPick={addWithVariable}
          disabled={variables.length === 0 || availableVariables.length === 0}
          disabledReason={
            variables.length === 0
              ? "Create an ending variable first"
              : availableVariables.length === 0
                ? "All variables are already assigned"
                : undefined
          }
        />
      </div>
    </div>
  );
}

/** Compact pill that mirrors the endings tab's ChipPill look without
 *  inheriting its operator/multi-kind shape. Left segment: variable name
 *  on the variable's color (locked — variable can't be swapped, only the
 *  row can be deleted). Right segment: value + chevron, with an invisible
 *  native `<select>` overlay that opens on click anywhere in the cell.
 *  Hovering reveals an "×" to remove the entire assignment. */
function ActionVariableChip({
  variable,
  valuesForVar,
  valueId,
  nameColCh,
  onValueChange,
  onRemove,
  focusKey,
  peers,
}: {
  variable: EndingVariable | undefined;
  valuesForVar: EndingVariableValue[];
  valueId: string | null;
  /** Width of the name segment, in monospace `ch`, shared by every chip
   *  in the section so the name|value dividers align vertically. */
  nameColCh: number;
  onValueChange: (id: string | null) => void;
  onRemove: () => void;
  focusKey: PresenceFocus;
  peers: PresencePeer[];
}) {
  if (!variable) {
    // Variable was deleted upstream — render a destructive-tinted
    // placeholder so the row is still removable.
    return (
      <span className="flex h-5 w-full items-center justify-between gap-1 rounded-md border border-destructive bg-destructive/15 px-1.5 font-mono text-[10px] uppercase text-destructive">
        <span className="truncate">unknown variable</span>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Remove ending assignment"
          title="Remove"
          onClick={onRemove}
          className="-mr-0.5 inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-sm hover:bg-destructive/30"
        >
          ×
        </button>
      </span>
    );
  }
  const color = variable.color_hex ?? paletteColor(variable.color_index);
  const valueLabel =
    valuesForVar.find((v) => v.id === valueId)?.value ?? "—";
  return (
    <FieldHighlight peers={peers} focusKey={focusKey}>
      <span
        className="group flex h-5 w-full items-stretch overflow-hidden whitespace-nowrap rounded-md border font-mono text-[10px] uppercase leading-[16px]"
        style={{ borderColor: color }}
        title={`${variable.name} = ${valueLabel}`}
      >
        {/* Left: variable name, on color (locked). Fixed width (shared
            across chips) so the name|value divider aligns vertically;
            the name is right-aligned so it sits against the divider. */}
        <span
          className="flex shrink-0 items-center justify-end gap-1 px-1.5"
          style={{
            backgroundColor: color,
            color: readableOnHex(color),
            width: `calc(${nameColCh}ch + 0.75rem)`,
          }}
        >
          <VariableKindIcon
            kind={variable.kind}
            size={10}
            className="shrink-0 opacity-80"
          />
          <span className="truncate text-right">{variable.name}</span>
        </span>
        {/* Right: value + chevron + invisible overlay select. Fills the
            remaining width and truncates when narrow. */}
        <span className="relative flex min-w-0 flex-1 items-center gap-1 px-1.5 text-white">
          <span aria-hidden className="min-w-0 flex-1 truncate">
            {valueLabel}
          </span>
          <ChevronDown
            size={10}
            aria-hidden
            className="shrink-0 opacity-60"
          />
          <select
            value={valueId ?? ""}
            onChange={(e) => {
              onValueChange(e.target.value || null);
              e.target.blur();
            }}
            aria-label={`${variable.name} value`}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            <option value="">—</option>
            {valuesForVar.map((v) => (
              <option key={v.id} value={v.id}>
                {v.value}
              </option>
            ))}
          </select>
        </span>
        {/* Remove (hover-only, mouse-only — not a tab stop). */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Remove ending assignment"
          title="Remove"
          onClick={onRemove}
          className="hidden shrink-0 items-center px-1 text-muted-foreground transition-colors group-hover:inline-flex hover:text-destructive"
        >
          ×
        </button>
      </span>
    </FieldHighlight>
  );
}

/**
 * "+ Ending variable" picker — a search-filtered autocomplete (mirrors
 * the endings text-block variable-tag popup). Picking a variable inserts
 * an ending assignment row already bound to it; there's no intermediate
 * "row exists but no variable picked yet" state, which the previous flow
 * allowed and which let the realtime patch path silently drop unbound
 * rows.
 *
 * The popup is portaled to <body> + `position: fixed`: the action editor
 * sits inside the 5-panel slide, whose `transform` would otherwise both
 * reparent and clip a fixed child. The anchor is recomputed on
 * scroll/resize since `getBoundingClientRect` coords are viewport-relative.
 */
function AddEndingVariableMenu({
  variables,
  onPick,
  disabled,
  disabledReason,
}: {
  variables: EndingVariable[];
  onPick: (variableId: string) => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Keyboard-highlighted row; the search input owns nav, rows are not
  // tab stops.
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = filterVariables(variables, query);

  // Position via the shared hook: flips up when there isn't room below,
  // clamps to viewport on both axes. `deps: [filtered.length]` re-measures
  // whenever the result list grows/shrinks (search input filter).
  const {
    triggerRef: buttonRef,
    menuRef: popupRef,
    pos,
  } = useMenuPosition({
    open,
    align: "left",
    preferredPlacement: "down",
    deps: [filtered.length],
  });

  // Outside-click closes. The popup is portaled out of `wrapRef`, so the
  // check has to cover both the trigger and the portaled popup.
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if (popupRef.current?.contains(t)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, popupRef]);

  // Focus the search input once the popup is mounted (open + positioned).
  // Re-firing on a scroll-driven `pos` change is a no-op when the input
  // already holds focus.
  useEffect(() => {
    if (open && pos) inputRef.current?.focus();
  }, [open, pos]);

  function openMenu() {
    if (disabled) return;
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }
  function closeMenu(refocus: boolean) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }
  function commit(variableId: string) {
    onPick(variableId);
    closeMenu(true);
  }
  function handleInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const v = filtered[activeIndex];
      if (v) commit(v.id);
    }
  }

  return (
    <div ref={wrapRef} className="relative inline-flex">
      {/* Trigger matches the frameworks "+ block" InsertionZone button. */}
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Add ending variable"
        onClick={() => (open ? closeMenu(false) : openMenu())}
        disabled={disabled}
        title={disabledReason ?? "Add ending variable"}
        className={cn(
          "inline-flex h-5 w-10 items-center justify-center rounded-md border border-dashed text-muted-foreground transition-colors duration-300 ease-out",
          disabled
            ? "border-border/30 text-muted-foreground/40"
            : "border-border hover:border-solid hover:bg-white/10 hover:text-foreground"
        )}
      >
        <Plus size={12} aria-hidden />
      </button>
      {open && pos
        ? createPortal(
            <div
              ref={popupRef}
              style={{ position: "fixed", top: pos.top, left: pos.left }}
              className="z-50 flex w-64 flex-col overflow-hidden rounded-md border border-border bg-popover text-xs text-foreground shadow-lg"
            >
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                // The input is the popup's only focusable element, so
                // any blur (Tab, click-away) means focus left the picker
                // — close it rather than orphan an open menu. Row clicks
                // commit via mousedown+preventDefault, so they don't blur.
                onBlur={() => closeMenu(false)}
                placeholder="Search variables…"
                aria-label="Search ending variables"
                className="border-b border-border bg-transparent px-2 py-1.5 focus:outline-none"
              />
              {filtered.length > 0 ? (
                <VariableOptionList
                  filtered={filtered}
                  activeIndex={activeIndex}
                  onChangeActiveIndex={setActiveIndex}
                  onCommit={(v) => commit(v.id)}
                  ariaLabel="Ending variables"
                  className="w-full"
                />
              ) : (
                <div className="px-2 py-2 text-muted-foreground">
                  No matching variables.
                </div>
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

function BackLink({
  onNavigate,
  label = "Back to inspection letters",
}: {
  onNavigate: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onNavigate}
      aria-label={label}
      title={label}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

/** One entry in the add-action menu. Every entry is a group — even solo
 *  templates live inside one — and the members carry per-row `used` flags
 *  so the UI can grey out already-added options while keeping them visible
 *  for context. `allUsed` indicates the group's primary click is a no-op
 *  (every member already on the letter). */
type ActionPickerEntry = {
  id: string;
  label: string;
  members: Array<{ template: ActionTemplate; used: boolean }>;
  allUsed: boolean;
};

/**
 * Build picker entries from the current templates + groups. Every group is
 * always shown — used templates render greyed-out so the picker stays
 * stable across adds and the user keeps the context of which group an
 * action belongs to.
 */
function pickerEntries(
  templates: ActionTemplate[],
  groups: ActionTemplateGroup[],
  existingTemplateIds: string[]
): ActionPickerEntry[] {
  const used = new Set(existingTemplateIds);
  const entries: ActionPickerEntry[] = [];
  for (const g of groups) {
    const members = templates
      .filter((t) => t.group_id === g.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (members.length === 0) continue;
    const decorated = members.map((m) => ({
      template: m,
      used: used.has(m.id),
    }));
    const label = g.name ?? members.map((m) => m.name).join(" + ");
    entries.push({
      id: g.id,
      label,
      members: decorated,
      allUsed: decorated.every((m) => m.used),
    });
  }
  return entries;
}


/**
 * "+" add-action menu.
 *
 * Always shows every action group so the user keeps a stable mental map of
 * the catalog. Members already on the letter render greyed-out + unclickable
 * (instead of being filtered out), so it's obvious WHICH actions are already
 * here. Clicking a group's primary row inserts every member of that group
 * that isn't already on the letter — the server's `addActionsForGroup`
 * skips conflicts, so this is safe even if the local view is stale. A
 * group whose members are all on the letter renders fully greyed.
 *
 * Multi-member groups expose a hover flyout listing each member so the
 * user can add just one if they want.
 */
function AddActionMenu({
  templates,
  groups,
  existingTemplateIds,
  disabled,
  onAddTemplate,
  onAddGroup,
}: {
  templates: ActionTemplate[];
  groups: ActionTemplateGroup[];
  existingTemplateIds: string[];
  disabled?: boolean;
  onAddTemplate: (templateId: string) => void;
  onAddGroup: (templateGroupId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hoverGroupId, setHoverGroupId] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const { triggerRef, menuRef, pos } = useMenuPosition({
    open,
    align: "right",
    preferredPlacement: "up",
  });
  const entries = useMemo(
    () => pickerEntries(templates, groups, existingTemplateIds),
    [templates, groups, existingTemplateIds]
  );
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      const target = e.target as Node;
      if (ref.current.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
      setHoverGroupId(null);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuRef]);

  function close() {
    setOpen(false);
    setHoverGroupId(null);
  }

  return (
    <div ref={ref} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Add action"
        disabled={disabled || entries.length === 0}
        onClick={() =>
          !disabled && entries.length > 0 && setOpen((o) => !o)
        }
        className={cn(
          "inline-flex h-6 w-12 items-center justify-center rounded-md border border-dashed text-muted-foreground transition-colors duration-300 ease-out",
          disabled || entries.length === 0
            ? "border-border/30 text-muted-foreground/40"
            : "border-border hover:border-solid hover:bg-white/10 hover:text-foreground"
        )}
      >
        <Plus size={14} aria-hidden />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="fixed z-50 w-max overflow-visible rounded-md border border-border bg-popover shadow-md"
              style={{
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                visibility: pos ? "visible" : "hidden",
              }}
            >
              {entries.map((entry) => {
                const memberTemplates = entry.members.map((m) => m.template);
                const hasMultipleMembers = entry.members.length > 1;
                const allUsed = entry.allUsed;
                return (
                  <div
                    key={`grp-${entry.id}`}
                    className="relative"
                    onMouseEnter={() => setHoverGroupId(entry.id)}
                    onMouseLeave={() => setHoverGroupId(null)}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={allUsed}
                      onClick={() => {
                        if (allUsed) return;
                        onAddGroup(entry.id);
                        close();
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs transition-colors",
                        allUsed
                          ? "cursor-not-allowed text-muted-foreground/50"
                          : "text-foreground hover:bg-accent/40"
                      )}
                      title={
                        allUsed
                          ? "Every action in this group is already on this letter"
                          : undefined
                      }
                    >
                      <span className={allUsed ? "opacity-50" : undefined}>
                        <CompositeActionChip
                          members={memberTemplates}
                          size={18}
                        />
                      </span>
                      <span className="min-w-0 max-w-[220px] flex-1 truncate">
                        {entry.label}
                      </span>
                      {hasMultipleMembers ? (
                        <ChevronRight
                          size={12}
                          aria-hidden
                          className="shrink-0 text-muted-foreground"
                        />
                      ) : null}
                    </button>
                    {hasMultipleMembers && hoverGroupId === entry.id ? (
                      <div
                        role="menu"
                        className="absolute bottom-0 left-full z-40 ml-0.5 w-max overflow-hidden rounded-md border border-border bg-popover shadow-md"
                      >
                        {entry.members.map(({ template: t, used }) => (
                          <button
                            key={t.id}
                            type="button"
                            role="menuitem"
                            disabled={used}
                            onClick={() => {
                              if (used) return;
                              onAddTemplate(t.id);
                              close();
                            }}
                            className={cn(
                              "flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs transition-colors",
                              used
                                ? "cursor-not-allowed text-muted-foreground/50"
                                : "text-foreground hover:bg-accent/40"
                            )}
                            title={
                              used ? "Already on this letter" : undefined
                            }
                          >
                            <span className={used ? "opacity-50" : undefined}>
                              <CompositeActionChip members={[t]} size={16} />
                            </span>
                            <span className="max-w-[200px] truncate">
                              {t.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

/**
 * Reorder-mode toggle for a list section header. Inactive: shows the reorder
 * icon (click enters reorder mode). Active: shows the icon highlighted plus a
 * "Reordering"/"Saving…" label and a spinner while a save is in flight. Each
 * drop saves instantly — there is no Save/Cancel; clicking again exits.
 */
function ReorderControls({
  active,
  pending,
  onToggle,
}: {
  active: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  if (!active) {
    return (
      <button
        type="button"
        onClick={onToggle}
        title="Reorder"
        aria-label="Reorder"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ReorderIcon active={false} />
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground/70">
        {pending ? "Saving…" : "Reordering"}
      </span>
      {pending ? <Spinner /> : null}
      <button
        type="button"
        onClick={onToggle}
        aria-label="Done reordering"
        title="Done reordering"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <ReorderIcon active />
      </button>
    </div>
  );
}

function ReorderIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.4 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={active ? "text-foreground" : undefined}
    >
      <path d="M7 4v16" />
      <path d="M4 7l3-3 3 3" />
      <path d="M17 4v16" />
      <path d="M14 17l3 3 3-3" />
    </svg>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden
      className="mr-1 inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}

type PillSelectItem = {
  key: string;
  label: React.ReactNode;
  active?: boolean;
  muted?: boolean;
  /** When true, a divider line is drawn above this item in the menu. */
  divider?: boolean;
  onPick: () => void;
};

/** Muted-outlined delete button used across all entity panels. */
function BreadcrumbLink({
  children,
  onClick,
  active,
  color,
  icon,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  color?: string;
  icon?: React.ReactNode;
}) {
  const base =
    "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors";
  if (!onClick) {
    return (
      <span
        className={cn(
          base,
          active ? "bg-accent/40 text-foreground" : "text-muted-foreground"
        )}
        style={color ? { color } : undefined}
      >
        {icon}
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        base,
        active
          ? "bg-accent/40 text-foreground"
          : "text-muted-foreground hover:bg-accent/30 hover:text-foreground"
      )}
      style={color ? { color } : undefined}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * Thin wrapper that makes a styled pill (LetterGroupPill,
 * InspectionLetterPill, ReportSegmentPill) act as a breadcrumb link.
 * Keeps the pill's intrinsic styling and just adds hover/focus states
 * and a muted ring when `active`.
 */
function BreadcrumbPill({
  children,
  onClick,
  active,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}) {
  const ringClass = active
    ? "ring-2 ring-foreground/30 ring-offset-2 ring-offset-background rounded-md"
    : "";
  if (!onClick) {
    return (
      <span className={cn("inline-flex items-center", ringClass)}>
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center rounded-md transition-opacity hover:opacity-80",
        ringClass
      )}
    >
      {children}
    </button>
  );
}

/** 6px status indicator. Filled circle for most statuses; Sample renders as
 *  a dotted gray outline ring (no fill) to flag legacy/placeholder content. */
function StatusDot({ status, className }: { status: InspectionLetterStatus; className?: string }) {
  if (status === "sample") {
    return (
      <svg
        aria-hidden
        viewBox="0 0 8 8"
        className={cn("inline-block size-2 shrink-0", className)}
      >
        <circle
          cx="4"
          cy="4"
          r="3"
          fill="none"
          stroke="var(--muted-foreground)"
          strokeWidth="1"
          strokeDasharray="0.9 0.9"
        />
      </svg>
    );
  }
  return (
    <span
      aria-hidden
      className={cn("inline-block size-1.5 rounded-full shrink-0", className)}
      style={{ backgroundColor: INSPECTION_LETTER_STATUS_COLORS[status] }}
    />
  );
}

const INSPECTION_LETTER_STATUS_ICONS: Record<
  InspectionLetterStatus,
  React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>
> = {
  draft: NotepadTextDashed,
  review_ready: Glasses,
  approved: ThumbsUp,
  needs_edits: PencilRuler,
  sample: SwatchBook,
};

// Shared status field, lifted above the two panels so a pick in either
// picker updates BOTH triggers instantly (no realtime round-trip).
const LetterStatusContext = createContext<{
  value: InspectionLetterStatus;
  set: (next: InspectionLetterStatus) => void;
} | null>(null);

function LetterStatusProvider({
  letterId,
  value,
  children,
}: {
  letterId: string | null;
  value: InspectionLetterStatus | null;
  children: React.ReactNode;
}) {
  if (letterId === null || value === null) return <>{children}</>;
  return (
    <LetterStatusProviderActive key={letterId} letterId={letterId} value={value}>
      {children}
    </LetterStatusProviderActive>
  );
}

function LetterStatusProviderActive({
  letterId,
  value,
  children,
}: {
  letterId: string;
  value: InspectionLetterStatus;
  children: React.ReactNode;
}) {
  const field = useInstantField<InspectionLetterStatus>({
    value,
    debounceMs: 0,
    onCommit: async (next) => {
      await patchInspectionLetter(letterId, { status: next });
    },
  });
  const ctx = useMemo(
    () => ({ value: field.value, set: field.set }),
    [field.value, field.set]
  );
  return (
    <LetterStatusContext.Provider value={ctx}>
      {children}
    </LetterStatusContext.Provider>
  );
}

/**
 * Borderless button that shows the current status (dot + label) and opens a
 * flat popover menu to pick one of the 5 statuses. Reads/writes the shared
 * status field from LetterStatusContext, so the two header pickers stay in
 * lockstep without waiting for realtime fan-out.
 */
function LetterStatusPicker() {
  const ctx = useContext(LetterStatusContext);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { triggerRef, menuRef, pos } = useMenuPosition<HTMLButtonElement>({
    open,
    align: "left",
    preferredPlacement: "down",
  });

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!containerRef.current) return;
      const target = e.target as Node;
      if (containerRef.current.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuRef]);

  if (!ctx) return null;
  const value = ctx.value;
  const onChange = ctx.set;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground/70"
      >
        <StatusDot status={value} />
        <span>{INSPECTION_LETTER_STATUS_LABELS[value]}</span>
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="fixed z-50 w-max overflow-hidden rounded-md border border-border bg-popover shadow-md"
              style={{
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                visibility: pos ? "visible" : "hidden",
              }}
            >
              {INSPECTION_LETTER_STATUSES.map((s) => {
                const Icon = INSPECTION_LETTER_STATUS_ICONS[s];
                return (
                  <button
                    key={s}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onChange(s);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-[10px] uppercase tracking-widest transition-colors hover:bg-accent/40",
                      s === value ? "bg-white/[0.06] text-foreground" : "text-muted-foreground"
                    )}
                  >
                    <StatusDot status={s} />
                    <Icon size={12} aria-hidden className="shrink-0 text-muted-foreground" />
                    <span className="flex-1">{INSPECTION_LETTER_STATUS_LABELS[s]}</span>
                    {s === value ? (
                      <Check size={10} aria-hidden className="shrink-0 text-muted-foreground" />
                    ) : null}
                  </button>
                );
              })}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

/**
 * Section header bar at the top of a panel card. Matches the style of
 * the inline list headers (e.g. "Letters (N)"). Uppercase mono label on
 * a full-width border-b row.
 */
function PanelHeader({
  title,
  icon,
  dirty,
  showSaved,
  statusPicker,
  saveRevert,
  menu,
}: {
  title: string;
  icon?: ReactNode;
  dirty?: boolean;
  showSaved?: boolean;
  /** Optional status picker rendered after the dirty/saved indicator. */
  statusPicker?: React.ReactNode;
  /** Optional Save / Revert pair; renders between the dirty indicator
   *  and the overflow menu. Hidden when no SaveRevert is supplied. */
  saveRevert?: React.ReactNode;
  menu?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-2 rounded-t-md border-b border-border bg-white/[0.04] px-3 py-1.5">
      <span className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {icon}
        {title}
      </span>
      <div className="flex items-center gap-2">
        {dirty ? (
          <span className="font-mono text-[10px] uppercase tracking-widest text-warning">
            • Unsaved
          </span>
        ) : showSaved ? (
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground/70">
            Saved
          </span>
        ) : null}
        {statusPicker && (
          <>
            <span aria-hidden className="text-muted-foreground/40">|</span>
            {statusPicker}
          </>
        )}
        {saveRevert}
        {menu}
      </div>
    </div>
  );
}

type OverflowMenuItem = {
  label?: string;
  onClick?: () => void;
  intent?: "default" | "destructive";
  icon?: React.ReactNode;
  /** When provided, the item opens a nested submenu instead of firing
   * onClick. The submenu replaces the current items with a Back row at
   * the top. */
  submenu?: OverflowMenuItem[];
  /** Renders a thin divider line instead of a clickable row. */
  separator?: boolean;
};

function OverflowMenu({ items }: { items: OverflowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState<number[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const { triggerRef, menuRef, pos } = useMenuPosition({
    open,
    align: "right",
    preferredPlacement: "down",
    deps: [items.length],
  });

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      const target = e.target as Node;
      if (ref.current.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
      setPath([]);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuRef]);

  const currentItems = useMemo(() => {
    let cur: OverflowMenuItem[] = items;
    for (const idx of path) {
      const next = cur[idx]?.submenu;
      if (!next) break;
      cur = next;
    }
    return cur;
  }, [items, path]);
  const inSubmenu = path.length > 0;

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setPath([]);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <MoreVertical size={14} aria-hidden />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="fixed z-50 w-max max-w-[280px] overflow-hidden rounded-md border border-border bg-popover shadow-md"
              style={{
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                visibility: pos ? "visible" : "hidden",
              }}
            >
              {inSubmenu ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setPath((p) => p.slice(0, -1))}
                  className="flex w-full items-center gap-2 whitespace-nowrap border-b border-border px-3 py-1 text-left font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground"
                >
                  <ChevronLeft size={11} aria-hidden />
                  Back
                </button>
              ) : null}
              {currentItems.map((item, i) =>
                item.separator ? (
                  <div
                    key={i}
                    role="separator"
                    className="my-1 border-t border-border"
                  />
                ) : (
                  <button
                    key={i}
                    type="button"
                    role="menuitem"
                    // Hover a parent item with a submenu → push into it
                    // without requiring a click. Click on a submenu parent
                    // is a no-op so the user can travel into the flyout
                    // without re-anchoring the menu.
                    onMouseEnter={() => {
                      if (item.submenu) {
                        setPath((p) => [...p.slice(0, path.length), i]);
                      }
                    }}
                    onClick={() => {
                      if (item.submenu) return;
                      item.onClick?.();
                      setOpen(false);
                      setPath([]);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-1 text-left font-mono text-[10px] transition-colors",
                      item.intent === "destructive"
                        ? "text-destructive hover:bg-destructive hover:text-destructive-foreground"
                        : "text-foreground hover:bg-accent/40"
                    )}
                  >
                    {item.icon}
                    <span className="min-w-0 flex-1 truncate">
                      {item.label}
                    </span>
                    {item.submenu ? (
                      <ChevronRight
                        size={11}
                        aria-hidden
                        className="shrink-0 text-muted-foreground"
                      />
                    ) : null}
                  </button>
                )
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

/**
 * Footer showing when and by whom a record was last updated. Always renders a
 * fixed-height slot so the panel bottom stays put when the line appears,
 * disappears (a peer took the record), or its text changes. `by` (an email)
 * is resolved to the updater's display name via presence, falling back to the
 * raw email when no display name is known.
 */
function LastUpdatedFooter({
  at,
  by,
  hidden,
}: {
  at: string | null | undefined;
  by: string | null | undefined;
  /** Suppress the line without collapsing the reserved space — e.g. a peer
   *  currently has this record focused. */
  hidden?: boolean;
}) {
  const { peers, selfPeer } = usePresenceContext();
  const date = at ? new Date(at) : null;
  const valid = date != null && !Number.isNaN(date.getTime());

  // Resolve the updater's email to a display name — self and present peers
  // carry one; fall back to the email for anyone not currently online.
  const everyone = selfPeer ? [selfPeer, ...peers] : peers;
  const name = by
    ? everyone.find((p) => p.email === by)?.profile?.displayName?.trim() || by
    : null;

  // Fixed-height slot — keeps the panel bottom stable whether or not the line
  // shows. `truncate` stops a long name/email from wrapping to a second row.
  return (
    <div className="mt-3 h-[16px]">
      {valid && !hidden ? (
        <p
          title={date!.toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
          className="truncate text-center text-[10px] leading-[16px] text-muted-foreground/70"
        >
          Last updated {formatDistanceToNow(date!, { addSuffix: true })}
          {name ? <> by {name}</> : null}
        </p>
      ) : null}
    </div>
  );
}

function CreatingPill() {
  return (
    <span
      role="status"
      aria-label="Creating"
      className="inline-flex h-7 w-28 items-center justify-center gap-1 rounded-md border border-border bg-muted px-1 text-[11px] text-muted-foreground"
    >
      <Spinner />
      Creating…
    </span>
  );
}

/**
 * Inline storyline editor that occupies slot 1 in place of the group panel.
 * Uses instant-save (useInstantField) — no dirty flag or SaveRevert button.
 */
function StorylineInspector({
  storyline,
  groups,
  allLetters,
  days,
  selectedGroupId,
  onBack,
  onSelectGroup,
  onCreateGroup,
  onDeselectGroup,
  onConfirmDialog,
}: {
  storyline: Storyline;
  groups: LetterGroup[];
  allLetters: InspectionLetterView[];
  days: Day[];
  selectedGroupId: string | null;
  onBack: () => void;
  onSelectGroup: (id: string) => void;
  /** Called after the inspector creates a new letter group. Receives the
   * full row so the parent can seed its local mirror before navigating —
   * prevents slot 2 from going blank while the RSC refetch is in flight. */
  onCreateGroup: (group: LetterGroup) => void;
  /** Called when the user clicks the currently-selected group row to toggle
   * it off. Should return the UI to storyline-only mode (inspector visible,
   * no group selected). */
  onDeselectGroup: () => void;
  onConfirmDialog: (options: {
    title: string;
    message?: string;
    confirmLabel?: string;
    intent?: "destructive" | "default";
  }) => Promise<boolean>;
}) {
  // Local mirror for display — kept so icon/color picker can update all
  // three fields simultaneously before the instant-save hooks see them.
  const [state, setState] = useState(() => ({
    name: storyline.name,
    abbreviation: storyline.abbreviation,
    notes: storyline.notes,
    icon_type: storyline.icon_type,
    icon_value: storyline.icon_value,
    color_hex: storyline.color_hex,
  }));
  const [, startRowAction] = useTransition();
  const [pickerOpen, setPickerOpen] = useState(false);

  // Optimistic create: appends a ghost LetterGroup row immediately when
  // the user clicks "Add". The ghost disappears on the next render that
  // includes the real row (after revalidation).
  type InspectorOptGroup = LetterGroup & { __optimistic?: true };
  const [optimisticInspectorGroups, addOptimisticInspectorGroup] =
    useOptimistic(
      groups as InspectorOptGroup[],
      (prev: InspectorOptGroup[], ghost: InspectorOptGroup) => [
        ...prev,
        ghost,
      ]
    );

  // Resync the local mirror when a different storyline is selected.
  // Instant-save hooks are remounted via key={storyline.id} at the call site,
  // so their debounce timers reset automatically. Uses "adjust state in render".
  const [prevStorylineId, setPrevStorylineId] = useState(storyline.id);
  if (storyline.id !== prevStorylineId) {
    setPrevStorylineId(storyline.id);
    setState({
      name: storyline.name,
      abbreviation: storyline.abbreviation,
      notes: storyline.notes,
      icon_type: storyline.icon_type,
      icon_value: storyline.icon_value,
      color_hex: storyline.color_hex,
    });
    setPickerOpen(false);
  }

  // Presence context — the parent WorkspacePresenceProvider is already wired.
  const { setFocus, peers, pingActivity } = usePresenceContext();

  // ----- Instant-save fields -----
  // value= uses the canonical server row (storyline.X), NOT state.X, to avoid
  // the B3 no-save bug (local mirror identical to valueRef → commit short-circuits).
  const nameField = useInstantField<string>({
    value: storyline.name,
    onCommit: async (next) => {
      await patchStoryline(storyline.id, { name: next });
    },
    onFocusChange: (focused) =>
      setFocus(
        focused
          ? { table: "storylines", recordId: storyline.id, field: "name" }
          : null
      ),
    onActivity: pingActivity,
  });
  const abbrField = useInstantField<string>({
    value: storyline.abbreviation,
    onCommit: async (next) => {
      await patchStoryline(storyline.id, { abbreviation: next });
    },
    onFocusChange: (focused) =>
      setFocus(
        focused
          ? {
              table: "storylines",
              recordId: storyline.id,
              field: "abbreviation",
            }
          : null
      ),
    onActivity: pingActivity,
  });
  const storylineNotesField = useInstantField<string | null>({
    value: storyline.notes,
    onCommit: async (next) => {
      await patchStoryline(storyline.id, { notes: next });
    },
    onFocusChange: (focused) =>
      setFocus(
        focused
          ? {
              table: "storylines",
              recordId: storyline.id,
              field: "notes",
            }
          : null
      ),
    onActivity: pingActivity,
  });
  // Icon + color are patched together (the picker emits all three at once).
  // We commit via a single patchStoryline call that carries all three fields.
  const iconColorField = useInstantField<{
    icon_type: string;
    icon_value: string | null;
    color_hex: string;
  }>({
    value: {
      icon_type: storyline.icon_type,
      icon_value: storyline.icon_value,
      color_hex: storyline.color_hex,
    },
    equals: (a, b) =>
      a.icon_type === b.icon_type &&
      a.icon_value === b.icon_value &&
      a.color_hex === b.color_hex,
    onCommit: async (next) => {
      await patchStoryline(storyline.id, {
        icon_type: next.icon_type as import("@/lib/db/enums").IconType,
        icon_value: next.icon_value,
        color_hex: next.color_hex,
      });
    },
    onFocusChange: (focused) =>
      setFocus(
        focused
          ? {
              table: "storylines",
              recordId: storyline.id,
              field: "icon_color",
            }
          : null
      ),
    onActivity: pingActivity,
  });

  // Focus-key descriptors for FieldHighlight wrappers.
  const nameFocus: PresenceFocus = {
    table: "storylines",
    recordId: storyline.id,
    field: "name",
  };
  const abbrFocus: PresenceFocus = {
    table: "storylines",
    recordId: storyline.id,
    field: "abbreviation",
  };
  const storylineNotesFocus: PresenceFocus = {
    table: "storylines",
    recordId: storyline.id,
    field: "notes",
  };
  const iconColorFocus: PresenceFocus = {
    table: "storylines",
    recordId: storyline.id,
    field: "icon_color",
  };

  function handleAddGroup() {
    const tmpId = `tmp-${crypto.randomUUID()}`;
    startRowAction(async () => {
      addOptimisticInspectorGroup({
        __optimistic: true,
        id: tmpId,
        storyline_id: storyline.id,
        name: "",
        notes: null,
        sequence: 9999,
        sort_order: 9999,
        delivery_day_id: null,
        updated_at: new Date().toISOString(),
        updated_by: null,
      });
      const { group } = await createLetterGroupInStoryline(storyline.id);
      onCreateGroup(group);
    });
  }

  async function handleDeleteStoryline() {
    const ok = await onConfirmDialog({
      title: "Delete storyline?",
      message: `${storyline.name} will be permanently removed.`,
      confirmLabel: "Delete",
      intent: "destructive",
    });
    if (!ok) return;
    startRowAction(async () => {
      const fd = new FormData();
      fd.set("id", storyline.id);
      await deleteStoryline(fd);
      onBack();
    });
  }

  async function handleRenumberGroups() {
    const ok = await onConfirmDialog({
      title: "Renumber groups sequentially?",
      message:
        "Every letter group's ID in this storyline will be rewritten to 1, 2, 3… in their current order. Letter and report IDs update to match.",
      confirmLabel: "Renumber",
      intent: "destructive",
    });
    if (!ok) return;
    startRowAction(async () => {
      await renumberLetterGroupsSequentially(storyline.id);
    });
  }

  function handleSortGroupsChronologically() {
    startRowAction(async () => {
      await sortLetterGroupsChronologically(storyline.id);
    });
  }

  function handleSortGroupsById() {
    startRowAction(async () => {
      await sortLetterGroupsById(storyline.id);
    });
  }

  const letterCountByGroup = useMemo(() => {
    // Slot-based: piece-group siblings count once (per (group, variant)),
    // standalones count individually. Matches what the user sees in the
    // group panel where pieces collapse under a single header row.
    const byGroup = new Map<
      string,
      Array<{
        letter_group_id: string;
        variant: string | null;
        piece: number | null;
      }>
    >();
    for (const l of allLetters) {
      const arr = byGroup.get(l.letter_group_id) ?? [];
      arr.push(l);
      byGroup.set(l.letter_group_id, arr);
    }
    const m = new Map<string, number>();
    for (const [gid, list] of byGroup) {
      m.set(gid, countLetterSlots(list));
    }
    return m;
  }, [allLetters]);
  const dayById = useMemo(() => new Map(days.map((d) => [d.id, d])), [days]);

  const sortedGroups = useMemo(
    () =>
      optimisticInspectorGroups
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order),
    [optimisticInspectorGroups]
  );

  // --- Instant-save reorder for the letter-groups list ---
  const [reorderMode, setReorderMode] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const [reorderPending, startReorder] = useTransition();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  // Pending rAF handle for the deferred row-blank, cancelled on drag end.
  const dragRafRef = useRef<number | null>(null);

  const viewOrderedGroups = useMemo(() => {
    if (!pendingOrder) return sortedGroups;
    const byId = new Map(sortedGroups.map((g) => [g.id, g]));
    return pendingOrder
      .map((id) => byId.get(id))
      .filter((g): g is LetterGroup => !!g);
  }, [pendingOrder, sortedGroups]);

  // Once the revalidated server order matches the optimistic override, drop it
  // (adjust-state-during-render — no effect needed).
  if (
    pendingOrder &&
    pendingOrder.length === sortedGroups.length &&
    pendingOrder.every((id, i) => id === sortedGroups[i]?.id)
  ) {
    setPendingOrder(null);
  }

  /**
   * Returns the set of group ids whose delivery day is out of monotonic
   * order (earlier than the prior group's day) under the current view
   * order. Used to paint those rows red while reordering.
   */
  const dayOrderViolations = useMemo(() => {
    const v = new Set<string>();
    let prev = -Infinity;
    for (const g of viewOrderedGroups) {
      const day = g.delivery_day_id ? dayById.get(g.delivery_day_id) : null;
      if (day && day.number < prev) v.add(g.id);
      if (day) prev = day.number;
    }
    return v;
  }, [viewOrderedGroups, dayById]);

  return (
    <div className="rounded-md border border-border bg-card">
      <PanelHeader
        title="Storyline"
        icon={<BookOpen size={14} aria-hidden className="text-muted-foreground/70" />}
        dirty={false}
        showSaved
        menu={
          groups.length === 0 ? (
            <OverflowMenu
              items={[
                {
                  label: "Delete Storyline",
                  intent: "destructive",
                  icon: <Trash2 size={12} aria-hidden />,
                  onClick: handleDeleteStoryline,
                },
              ]}
            />
          ) : (
            <span
              aria-hidden
              className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground/30"
              title="Delete unavailable: storyline has letter groups"
            >
              <MoreVertical size={14} />
            </span>
          )
        }
      />
      <div className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <BackLink onNavigate={onBack} />
        <FieldHighlight peers={peers} focusKey={iconColorFocus}>
          <div onFocus={iconColorField.onFocus} onBlur={iconColorField.onBlur}>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              aria-expanded={pickerOpen}
              aria-label="Edit icon and color"
              title="Edit icon and color"
              className={cn(
                "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors",
                pickerOpen ? "border-foreground/60" : "border-border"
              )}
              style={{
                background: state.color_hex,
                color: readableOnHex(state.color_hex),
              }}
            >
              {state.icon_value ? (
                <IconDisplay
                  type={state.icon_type}
                  value={state.icon_value}
                  size={14}
                />
              ) : (
                <span className="font-mono text-[9px] opacity-70">ic</span>
              )}
            </button>
          </div>
        </FieldHighlight>
        <FieldHighlight peers={peers} focusKey={nameFocus} className="flex-1">
          <Input
            value={nameField.value}
            onChange={(e) => {
              setState((s) => ({ ...s, name: e.target.value }));
              nameField.set(e.target.value);
            }}
            onFocus={nameField.onFocus}
            onBlur={nameField.onBlur}
            placeholder="Storyline name"
            className={cn(
              "h-7 w-full px-1 text-base font-semibold text-foreground",
              GHOST_FIELD
            )}
          />
        </FieldHighlight>
        <Label
          htmlFor="storyline-abbr"
          className="shrink-0 self-center"
        >
          Abbr
        </Label>
        <FieldHighlight peers={peers} focusKey={abbrFocus}>
          <Input
            id="storyline-abbr"
            value={abbrField.value}
            onChange={(e) => {
              const next = e.target.value.toUpperCase().slice(0, 1);
              setState((s) => ({ ...s, abbreviation: next }));
              abbrField.set(next);
            }}
            onFocus={abbrField.onFocus}
            onBlur={abbrField.onBlur}
            maxLength={1}
            className={cn(
              "h-7 w-7 shrink-0 px-0 text-center font-mono text-xs uppercase",
              GHOST_FIELD
            )}
          />
        </FieldHighlight>
      </div>

      <div className="grid grid-cols-6 gap-3">
        <div className="col-span-6 flex flex-col gap-1">
          <Label>Notes</Label>
          <FieldHighlight peers={peers} focusKey={storylineNotesFocus}>
            <AutoTextarea
              value={storylineNotesField.value ?? ""}
              onChange={(e) => {
                const next = e.target.value || null;
                setState((s) => ({ ...s, notes: next }));
                storylineNotesField.set(next);
              }}
              onFocus={storylineNotesField.onFocus}
              onBlur={storylineNotesField.onBlur}
              minRows={2}
              className={GHOST_FIELD}
            />
          </FieldHighlight>
        </div>
      </div>

      {pickerOpen && (
        <IconPickerDialog
          title="Edit icon"
          initialType={state.icon_type}
          initialValue={state.icon_value}
          initialColor={state.color_hex}
          onSave={(p) => {
            const updated = {
              icon_type: p.type,
              icon_value: p.value || null,
              color_hex: p.color,
            };
            setState((s) => ({ ...s, ...updated }));
            iconColorField.set(updated);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      <div className="mt-4 rounded-md border border-border">
        <div className="flex h-10 items-center gap-2 rounded-t-md border-b border-border bg-white/[0.04] px-3">
          <Mails
            size={14}
            aria-hidden
            className="text-muted-foreground/70"
          />
          <span className="font-mono text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Letter Groups
          </span>
          <div className="ml-auto flex items-center gap-2">
            <ReorderControls
              active={reorderMode}
              pending={reorderPending}
              onToggle={() => {
                if (reorderMode) {
                  setReorderMode(false);
                  setPendingOrder(null);
                  setDragIndex(null);
                } else {
                  setReorderMode(true);
                }
              }}
            />
            <OverflowMenu
              items={[
                {
                  label: "Letter Group",
                  icon: (
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden>+</span>
                      <Mails size={11} aria-hidden />
                    </span>
                  ),
                  onClick: handleAddGroup,
                },
                { separator: true },
                {
                  label: "Sort by Day",
                  icon: <Calendar size={12} aria-hidden />,
                  onClick: handleSortGroupsChronologically,
                },
                {
                  label: "Sort by ID",
                  icon: <Hash size={12} aria-hidden />,
                  onClick: handleSortGroupsById,
                },
                { separator: true },
                {
                  label: "Renumber Groups",
                  icon: <ArrowDownWideNarrow size={12} aria-hidden />,
                  onClick: handleRenumberGroups,
                },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-col overflow-hidden rounded-b-md">
          {viewOrderedGroups.map((g, i) => {
            // Ghost rows (optimistic creates) render as a simple
            // non-interactive placeholder.
            if ((g as InspectorOptGroup).__optimistic) {
              return (
                <div
                  key={g.id}
                  className="flex items-center gap-2 border-t border-border px-3 py-1.5 text-left text-sm first:border-t-0 opacity-60 italic pointer-events-none"
                >
                  <CreatingPill />
                </div>
              );
            }
            const count = letterCountByGroup.get(g.id) ?? 0;
            const day = g.delivery_day_id
              ? dayById.get(g.delivery_day_id)
              : null;
            const active = !reorderMode && g.id === selectedGroupId;
            const violates = reorderMode && dayOrderViolations.has(g.id);
            const rowContent = (
              <>
                {reorderMode ? (
                  <span
                    aria-hidden
                    className="shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
                    title="Drag to reorder"
                  >
                    ⋮⋮
                  </span>
                ) : null}
                <LetterGroupPill storyline={storyline} sequence={g.sequence} />
                <span className="truncate">{g.name}</span>
                <span className="ml-auto flex shrink-0 items-center gap-0.5 font-mono text-[10px] text-muted-foreground">
                  <MailOpen size={11} aria-hidden />
                  {count}
                </span>
                {day ? (
                  <DayPill
                    className={cn(
                      "ml-1",
                      violates && "!bg-destructive/25 !text-destructive"
                    )}
                    left={<Pin size={9} aria-hidden fill="currentColor" />}
                    right={day.identifier}
                  />
                ) : null}
              </>
            );
            if (reorderMode) {
              return (
                <div
                  key={g.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    // Defer blanking the in-list row by a frame so the
                    // browser captures the drag image (which travels with
                    // the cursor) while the row still has its content.
                    dragRafRef.current = requestAnimationFrame(() => {
                      dragRafRef.current = null;
                      setDragIndex(i);
                    });
                  }}
                  onDragOver={(e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragIndex === i) return;
                    const current =
                      pendingOrder ?? sortedGroups.map((x) => x.id);
                    const next = current.slice();
                    const [moved] = next.splice(dragIndex, 1);
                    next.splice(i, 0, moved);
                    setPendingOrder(next);
                    setDragIndex(i);
                  }}
                  onDrop={(e) => e.preventDefault()}
                  onDragEnd={() => {
                    if (dragRafRef.current !== null) {
                      cancelAnimationFrame(dragRafRef.current);
                      dragRafRef.current = null;
                    }
                    setDragIndex(null);
                    if (!pendingOrder) return;
                    const serverIds = sortedGroups.map((x) => x.id);
                    const unchanged =
                      serverIds.length === pendingOrder.length &&
                      serverIds.every((id, idx) => id === pendingOrder[idx]);
                    if (unchanged) return;
                    const final = pendingOrder;
                    startReorder(async () => {
                      await reorderLetterGroups(storyline.id, final);
                    });
                  }}
                  className={cn(
                    "flex items-center gap-2 border-t border-border px-3 py-1.5 text-left text-sm first:border-t-0",
                    dragIndex !== i && violates && "bg-destructive/5"
                  )}
                >
                  {dragIndex === i ? (
                    <div
                      aria-hidden
                      className="h-5 flex-1 rounded-sm bg-accent/10"
                    />
                  ) : (
                    rowContent
                  )}
                </div>
              );
            }
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  if (g.id === selectedGroupId) {
                    // Toggle off — return to storyline-only mode so the
                    // inspector stays visible without any group open.
                    onDeselectGroup();
                  } else {
                    onSelectGroup(g.id);
                  }
                }}
                className={cn(
                  "flex items-center gap-2 border-t border-border px-3 py-1.5 text-left text-sm first:border-t-0",
                  active ? "bg-accent/40" : "hover:bg-accent/30"
                )}
              >
                {rowContent}
              </button>
            );
          })}
          {sortedGroups.length === 0 ? (
            <p className="px-4 py-4 text-center text-sm text-muted-foreground">
              No letter groups yet.
            </p>
          ) : null}
        </div>
      </div>

      <LastUpdatedFooter
        at={storyline.updated_at}
        by={storyline.updated_by}
        hidden={peers.some((p) => p.focus?.recordId === storyline.id)}
      />
      </div>
    </div>
  );
}

function StorylinesListPanel({
  storylines,
  groups,
  letters,
  days,
  selectedGroupId,
  selectedLetterId,
  selectedStorylineId,
  onSelectGroup,
  onSelectLetter,
  onOpenStoryline,
}: {
  storylines: Storyline[];
  groups: LetterGroup[];
  letters: InspectionLetterView[];
  days: Day[];
  selectedGroupId: string | null;
  selectedLetterId: string | null;
  selectedStorylineId: string | null;
  onSelectGroup: (id: string) => void;
  onSelectLetter: (id: string) => void;
  onOpenStoryline: (id: string | null) => void;
}) {
  const [groupMode, setGroupMode] = useState<"storyline" | "day">("storyline");
  // Default to all rows collapsed.
  const [openBuckets, setOpenBuckets] = useState<Set<string>>(
    () => new Set()
  );
  // Presence: peer/self focus on a letter or group lights up a ring on the
  // matching row so collaborators can see what each other is editing. Mirrors
  // FieldHighlight's color selection (self wins over peer when both match).
  const {
    peers: presencePeers,
    focus: localFocus,
    selfColor,
  } = usePresenceContext();
  function rowFocusColor(
    table: "inspection_letters" | "letter_groups",
    recordId: string
  ): string | undefined {
    if (
      localFocus &&
      localFocus.table === table &&
      localFocus.recordId === recordId &&
      selfColor
    ) {
      return selfColor;
    }
    const peer = presencePeers.find(
      (p) =>
        p.focus &&
        p.focus.table === table &&
        p.focus.recordId === recordId
    );
    return peer?.profile?.avatarColorHex ?? peer?.color;
  }
  const storylineById = useMemo(
    () => new Map(storylines.map((s) => [s.id, s])),
    [storylines]
  );

  const groupsByStoryline = useMemo(() => {
    const m = new Map<string, LetterGroup[]>();
    for (const g of groups) {
      const arr = m.get(g.storyline_id) ?? [];
      arr.push(g);
      m.set(g.storyline_id, arr);
    }
    for (const arr of m.values())
      arr.sort((a, b) => a.sort_order - b.sort_order);
    return m;
  }, [groups]);

  const letterCountByGroup = useMemo(() => {
    const byGroup = new Map<
      string,
      Array<{
        letter_group_id: string;
        variant: string | null;
        piece: number | null;
      }>
    >();
    for (const l of letters) {
      const arr = byGroup.get(l.letter_group_id) ?? [];
      arr.push(l);
      byGroup.set(l.letter_group_id, arr);
    }
    const m = new Map<string, number>();
    for (const [gid, list] of byGroup) {
      m.set(gid, countLetterSlots(list));
    }
    return m;
  }, [letters]);

  const dayById = useMemo(() => new Map(days.map((d) => [d.id, d])), [days]);

  const dayBuckets = useMemo(() => {
    const m = new Map<string | "unscheduled", LetterGroup[]>();
    for (const g of groups) {
      const key = g.delivery_day_id ?? "unscheduled";
      const arr = m.get(key) ?? [];
      arr.push(g);
      m.set(key, arr);
    }
    // Sort groups within each day by storyline abbreviation then sort order.
    for (const arr of m.values()) {
      arr.sort((a, b) => {
        const sa = storylineById.get(a.storyline_id)?.abbreviation ?? "";
        const sb = storylineById.get(b.storyline_id)?.abbreviation ?? "";
        if (sa !== sb) return sa.localeCompare(sb);
        return a.sort_order - b.sort_order;
      });
    }
    // Return ordered list of [bucketKey, day|null, groups].
    const entries: Array<{ key: string; day: Day | null; groups: LetterGroup[] }> = [];
    for (const [key, arr] of m) {
      if (key === "unscheduled") {
        entries.push({ key: "unscheduled", day: null, groups: arr });
      } else {
        const day = dayById.get(key) ?? null;
        entries.push({ key, day, groups: arr });
      }
    }
    entries.sort((a, b) => {
      if (a.key === "unscheduled") return 1;
      if (b.key === "unscheduled") return -1;
      return (a.day?.number ?? 0) - (b.day?.number ?? 0);
    });
    return entries;
  }, [groups, storylineById, dayById]);

  function toggle(id: string) {
    setOpenBuckets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const ModeToggle = (
    <div className="flex h-6 items-center gap-1 rounded-md border border-border bg-card p-0.5 text-[10px] font-mono uppercase tracking-wider">
      {(["storyline", "day"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => setGroupMode(m)}
          aria-pressed={groupMode === m}
          className={cn(
            "inline-flex h-full items-center rounded px-2 transition-colors",
            groupMode === m
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {m === "storyline" ? "Storylines" : "Days"}
        </button>
      ))}
    </div>
  );

  function renderGroupRow(g: LetterGroup, opts: { showStoryline: boolean; showDay: boolean }) {
    const s = storylineById.get(g.storyline_id);
    const active = g.id === selectedGroupId;
    const count = letterCountByGroup.get(g.id) ?? 0;
    const day = g.delivery_day_id ? dayById.get(g.delivery_day_id) : null;
    const groupKey = `group:${g.id}`;
    const groupOpen = openBuckets.has(groupKey);
    const groupLetters = letters
      .filter((l) => l.letter_group_id === g.id)
      .slice()
      .sort((a, b) => {
        const va = a.variant ?? "";
        const vb = b.variant ?? "";
        if (va !== vb) return va.localeCompare(vb);
        return (a.piece ?? 0) - (b.piece ?? 0);
      });
    const groupRingColor = rowFocusColor("letter_groups", g.id);
    return (
      <div
        key={g.id}
        className={cn(
          "relative border-t border-border first:border-t-0",
          active && "bg-accent/40"
        )}
      >
        <div
          className="flex items-stretch"
          style={
            groupRingColor
              ? { boxShadow: `inset 0 0 0 2px ${groupRingColor}` }
              : undefined
          }
        >
          <button
            type="button"
            onClick={() => onSelectGroup(g.id)}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 pl-3 pr-1 py-1.5 text-left text-sm",
              !active && "hover:bg-accent/30"
            )}
          >
            {/* Day slot: fixed-width so the LetterGroupPill / InspectionLetterPill
                X position stays consistent across rows whether or not the
                row carries a day badge. */}
            <span className="inline-flex w-12 shrink-0 justify-start">
              {opts.showDay && day ? (
                <DayPill
                  left={<Pin size={9} aria-hidden fill="currentColor" />}
                  right={day.identifier}
                />
              ) : null}
            </span>
            <LetterGroupPill storyline={s} sequence={g.sequence} />
            <span className="min-w-0 flex-1 truncate">
              {opts.showStoryline && s ? (
                <>
                  <span className="text-muted-foreground/80">{s.name}: </span>
                  {g.name}
                </>
              ) : (
                g.name
              )}
            </span>
            <span className="flex w-10 shrink-0 items-center justify-end gap-0.5 font-mono text-[10px] text-muted-foreground">
              <MailOpen size={11} aria-hidden />
              {count}
            </span>
          </button>
          <button
            type="button"
            onClick={() => toggle(groupKey)}
            aria-expanded={groupOpen}
            aria-label={groupOpen ? "Hide letters" : "Show letters"}
            className="inline-flex w-8 shrink-0 items-center justify-center text-muted-foreground hover:bg-accent/30 hover:text-foreground"
          >
            <ChevronLeft
              size={12}
              aria-hidden
              className={cn(
                "transition-transform",
                groupOpen && "-rotate-90"
              )}
            />
          </button>
        </div>
        {groupOpen ? (
          <div className="flex flex-col border-t border-border bg-black/20">
            {groupLetters.map((l) => {
              const letterActive = l.id === selectedLetterId;
              const hasOverride =
                l.delivery_day_override_id != null ||
                l.delivery_day_offset != null;
              const overrideDay = hasOverride
                ? dayById.get(l.effective_day_id ?? "")
                : null;
              const ringColor = rowFocusColor("inspection_letters", l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onSelectLetter(l.id)}
                  className={cn(
                    "relative flex items-center gap-2 px-6 py-1 text-left text-xs",
                    letterActive ? "bg-accent/40" : "hover:bg-accent/30"
                  )}
                  style={
                    ringColor
                      ? { boxShadow: `inset 0 0 0 2px ${ringColor}` }
                      : undefined
                  }
                >
                  {/* Same fixed-width day slot as the group row above so the
                      LetterPill aligns horizontally with the LetterGroupPill
                      icon column across rows (with the px-6 indent
                      providing the nesting cue). */}
                  <span className="inline-flex w-12 shrink-0 justify-start">
                    {overrideDay ? (
                      <DayPill
                        left={
                          l.delivery_day_override_id ? (
                            <Pin size={9} aria-hidden fill="currentColor" />
                          ) : l.delivery_day_offset != null ? (
                            l.delivery_day_offset >= 0
                              ? `+${l.delivery_day_offset}`
                              : `${l.delivery_day_offset}`
                          ) : undefined
                        }
                        right={overrideDay.identifier}
                      />
                    ) : null}
                  </span>
                  <InspectionLetterPill
                    storyline={s}
                    contentId={l.content_id}
                  />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {l.summary || (
                      <span className="italic text-muted-foreground/60">
                        (no summary)
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            {groupLetters.length === 0 ? (
              <p className="px-6 py-2 text-xs text-muted-foreground/60">
                No letters
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card">
      <PanelHeader
        title="All Letters"
        icon={<MailOpen size={14} aria-hidden className="text-muted-foreground/70" />}
        menu={ModeToggle}
      />
      <div className="flex flex-col gap-3 p-4">

      <div className={groupMode === "storyline" ? "flex flex-col gap-3" : "hidden"}>
        {storylines.map((s) => {
          const bucket = groupsByStoryline.get(s.id) ?? [];
          const open = openBuckets.has(s.id);
          const headerActive = s.id === selectedStorylineId;
          const totalLetters = bucket.reduce(
            (sum, g) => sum + (letterCountByGroup.get(g.id) ?? 0),
            0
          );
          return (
            <div
              key={s.id}
              className={cn(
                "overflow-hidden rounded-md border border-border bg-card",
                headerActive && "border-foreground/40"
              )}
            >
              <div
                className={cn(
                  "flex items-center text-left",
                  headerActive ? "bg-accent/40" : "hover:bg-accent/20"
                )}
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenStoryline(headerActive ? null : s.id)
                  }
                  className="flex h-8 min-w-0 flex-1 items-center gap-2 pl-2 pr-1 text-left"
                  title={headerActive ? `Close ${s.name}` : `Open ${s.name}`}
                >
                  <StorylinePill storyline={s} className="min-w-0 flex-1" />
                  <span className="flex shrink-0 items-center gap-0.5 font-mono text-[10px] text-muted-foreground">
                    <Mails size={11} aria-hidden />
                    {bucket.length}
                  </span>
                  <span className="flex w-10 shrink-0 items-center justify-end gap-0.5 font-mono text-[10px] text-muted-foreground">
                    <MailOpen size={11} aria-hidden />
                    {totalLetters}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggle(s.id)}
                  aria-expanded={open}
                  aria-label={open ? "Collapse" : "Expand"}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <ChevronLeft
                    size={12}
                    aria-hidden
                    className={cn(
                      "transition-transform",
                      open && "-rotate-90"
                    )}
                  />
                </button>
              </div>
              {open ? (
                <div className="flex flex-col border-t border-border">
                  {bucket.map((g) =>
                    renderGroupRow(g, { showStoryline: false, showDay: true })
                  )}
                  {bucket.length === 0 ? (
                    <p className="border-t border-border px-3 py-3 text-xs text-muted-foreground">
                      No groups yet.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className={groupMode === "day" ? "flex flex-col gap-3" : "hidden"}>
        {dayBuckets.map(({ key, day, groups: bucket }) => {
          const open = openBuckets.has(`day:${key}`);
          const totalLetters = bucket.reduce(
            (sum, g) => sum + (letterCountByGroup.get(g.id) ?? 0),
            0
          );
          return (
            <div
              key={key}
              className="overflow-hidden rounded-md border border-border bg-card"
            >
              <div className="flex items-center text-left hover:bg-accent/20">
                <button
                  type="button"
                  onClick={() => toggle(`day:${key}`)}
                  aria-expanded={open}
                  className="flex h-8 min-w-0 flex-1 items-center gap-2 pl-2 pr-1 text-left"
                >
                  {day ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-foreground/25 px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                      {day.identifier}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {day
                      ? `${day.until_qup != null ? day.until_qup : "—"} Days until QUP`
                      : "Unscheduled"}
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5 font-mono text-[10px] text-muted-foreground">
                    <Mails size={11} aria-hidden />
                    {bucket.length}
                  </span>
                  <span className="flex w-10 shrink-0 items-center justify-end gap-0.5 font-mono text-[10px] text-muted-foreground">
                    <MailOpen size={11} aria-hidden />
                    {totalLetters}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggle(`day:${key}`)}
                  aria-label={open ? "Collapse" : "Expand"}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
                >
                  <ChevronLeft
                    size={12}
                    aria-hidden
                    className={cn("transition-transform", open && "-rotate-90")}
                  />
                </button>
              </div>
              {open ? (
                <div className="flex flex-col border-t border-border">
                  {bucket.map((g) =>
                    renderGroupRow(g, { showStoryline: true, showDay: false })
                  )}
                  {bucket.length === 0 ? (
                    <p className="border-t border-border px-3 py-3 text-xs text-muted-foreground">
                      No groups.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}
