"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { PHASES, PHASE_LABELS, type Phase } from "@/lib/db/enums";
import { cn } from "@/lib/utils";
import type { Day, Playthrough, PlaythroughPhaseLog } from "@/lib/db/types";
import { goToPhase } from "../_actions/play-actions";
import { PhaseTimer } from "./phase-timer";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function phaseIndex(phase: Phase): number {
  return PHASES.indexOf(phase);
}

/** Compare (dayNumber, phase) tuples. Returns -1 / 0 / 1. */
function compareDayPhase(
  aDayNum: number,
  aPhase: Phase,
  bDayNum: number,
  bPhase: Phase
): number {
  if (aDayNum !== bDayNum) return aDayNum < bDayNum ? -1 : 1;
  const ai = phaseIndex(aPhase);
  const bi = phaseIndex(bPhase);
  if (ai !== bi) return ai < bi ? -1 : 1;
  return 0;
}

/** True when (dayNumber, phase) is strictly beyond the furthest point the
 *  playthrough has reached — i.e. it should render disabled in the day/phase
 *  dropdowns. Mirrors `compareDayPhase` rather than a second comparator. */
function isUnreached(
  dayNumber: number,
  phase: Phase,
  furthestDayNumber: number | undefined,
  furthestPhase: Phase | null
): boolean {
  if (furthestDayNumber === undefined || !furthestPhase) return true;
  return compareDayPhase(dayNumber, phase, furthestDayNumber, furthestPhase) > 0;
}

function prevDayPhase(
  currentDay: Day,
  currentPhase: Phase,
  days: Day[]
): { dayId: string; phase: Phase } | null {
  const pi = phaseIndex(currentPhase);
  if (pi > 0) {
    return { dayId: currentDay.id, phase: PHASES[pi - 1] };
  }
  const prevDay = days.find((d) => d.number === currentDay.number - 1);
  if (!prevDay) return null;
  return { dayId: prevDay.id, phase: "end_of_day" };
}

function nextDayPhase(
  currentDay: Day,
  currentPhase: Phase,
  days: Day[]
): { dayId: string; phase: Phase } | null {
  const pi = phaseIndex(currentPhase);
  if (pi < PHASES.length - 1) {
    return { dayId: currentDay.id, phase: PHASES[pi + 1] };
  }
  const nd = days.find((d) => d.number === currentDay.number + 1);
  if (!nd) return null;
  return { dayId: nd.id, phase: "top_of_day" };
}

function hasVisited(
  dayId: string,
  phase: Phase,
  phaseLogs: PlaythroughPhaseLog[]
): boolean {
  return phaseLogs.some((log) => log.day_id === dayId && log.phase === phase);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/** Centered navbar cluster: back arrow, day dropdown (→ 4-phase submenu),
 *  phase dropdown (current day's 4 phases), forward arrow, and the phase
 *  clock. Both dropdowns disable (day, phase) targets beyond
 *  `furthest_day_id`/`furthest_phase`; picking an enabled one calls the
 *  existing `goToPhase` action. */
export function PhaseNav({
  playthrough,
  currentDay,
  days,
  phaseLogs,
}: {
  playthrough: Playthrough;
  currentDay: Day;
  days: Day[];
  phaseLogs: PlaythroughPhaseLog[];
}) {
  const [pending, startTransition] = useTransition();

  const furthestDay = days.find((d) => d.id === playthrough.furthest_day_id);
  const atFurthest =
    !furthestDay ||
    !playthrough.furthest_phase ||
    compareDayPhase(
      currentDay.number,
      playthrough.current_phase,
      furthestDay.number,
      playthrough.furthest_phase
    ) >= 0;

  // --- Back ---
  const prev = prevDayPhase(currentDay, playthrough.current_phase, days);
  const canGoBack = !!prev && hasVisited(prev.dayId, prev.phase, phaseLogs);

  // --- Forward (only when current < furthest) ---
  const next = !atFurthest
    ? nextDayPhase(currentDay, playthrough.current_phase, days)
    : null;
  const canGoForward = !!next && !atFurthest;

  function navigate(dayId: string, phase: Phase) {
    startTransition(async () => {
      await goToPhase(playthrough.id, dayId, phase);
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => prev && navigate(prev.dayId, prev.phase)}
        disabled={!canGoBack || pending}
        aria-label="Go back"
        className={cn(
          "inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors",
          !canGoBack || pending
            ? "cursor-not-allowed opacity-30"
            : "hover:bg-accent hover:text-foreground"
        )}
      >
        <ChevronLeft size={14} aria-hidden />
      </button>

      <DayDropdown
        days={days}
        currentDay={currentDay}
        currentPhase={playthrough.current_phase}
        furthestDayNumber={furthestDay?.number}
        furthestPhase={playthrough.furthest_phase}
        onJump={navigate}
        pending={pending}
      />

      <PhaseDropdown
        currentDay={currentDay}
        currentPhase={playthrough.current_phase}
        furthestDayNumber={furthestDay?.number}
        furthestPhase={playthrough.furthest_phase}
        onJump={navigate}
        pending={pending}
      />

      <button
        type="button"
        onClick={() => next && navigate(next.dayId, next.phase)}
        disabled={!canGoForward || pending}
        aria-label="Go forward"
        className={cn(
          "inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors",
          !canGoForward || pending
            ? "cursor-not-allowed opacity-30"
            : "hover:bg-accent hover:text-foreground"
        )}
      >
        <ChevronRight size={14} aria-hidden />
      </button>

      <PhaseTimer
        playthrough={playthrough}
        currentDay={currentDay}
        disabled={!atFurthest}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Day dropdown — lists all days; hovering (or tapping) a day reveals its
// 4-phase submenu.
// ---------------------------------------------------------------------------

function DayDropdown({
  days,
  currentDay,
  currentPhase,
  furthestDayNumber,
  furthestPhase,
  onJump,
  pending,
}: {
  days: Day[];
  currentDay: Day;
  currentPhase: Phase;
  furthestDayNumber: number | undefined;
  furthestPhase: Phase | null;
  onJump: (dayId: string, phase: Phase) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [hoveredDayId, setHoveredDayId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: PointerEvent) {
      const t = e.target as Node | null;
      if (menuRef.current?.contains(t)) return;
      if (btnRef.current?.contains(t)) return;
      setOpen(false);
      setHoveredDayId(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setHoveredDayId(null);
      }
    }
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const sortedDays = [...days].sort((a, b) => a.number - b.number);

  function pick(dayId: string, phase: Phase) {
    onJump(dayId, phase);
    setOpen(false);
    setHoveredDayId(null);
  }

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Jump to day"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs text-foreground transition-colors hover:bg-accent",
          open ? "bg-accent" : null
        )}
      >
        {currentDay.identifier}
        <ChevronDown size={11} aria-hidden />
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          className="absolute left-0 top-full z-40 mt-1 w-32 rounded-md border border-border bg-popover py-1 shadow-xl"
        >
          {sortedDays.map((day) => {
            const isCurrentDay = day.id === currentDay.id;
            const isOpen = hoveredDayId === day.id;
            return (
              <div
                key={day.id}
                className="relative"
                onMouseEnter={() => setHoveredDayId(day.id)}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    setHoveredDayId((v) => (v === day.id ? null : day.id))
                  }
                  className={cn(
                    "flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left font-mono text-xs transition-colors",
                    isCurrentDay
                      ? "bg-accent/50 font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  {day.identifier}
                  <ChevronRight size={11} aria-hidden />
                </button>
                {isOpen ? (
                  <div
                    role="menu"
                    className="absolute left-full top-0 z-40 ml-1 w-36 rounded-md border border-border bg-popover py-1 shadow-xl"
                  >
                    {PHASES.map((phase) => {
                      const unreached = isUnreached(
                        day.number,
                        phase,
                        furthestDayNumber,
                        furthestPhase
                      );
                      const isActive = isCurrentDay && phase === currentPhase;
                      return (
                        <button
                          key={phase}
                          type="button"
                          role="menuitem"
                          disabled={unreached || pending}
                          onClick={() => pick(day.id, phase)}
                          className={cn(
                            "flex w-full items-center px-3 py-1.5 text-left text-xs transition-colors",
                            unreached
                              ? "cursor-not-allowed text-muted-foreground/40"
                              : isActive
                                ? "bg-accent/50 font-medium text-foreground"
                                : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          {PHASE_LABELS[phase]}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phase dropdown — lists the current day's 4 phases.
// ---------------------------------------------------------------------------

function PhaseDropdown({
  currentDay,
  currentPhase,
  furthestDayNumber,
  furthestPhase,
  onJump,
  pending,
}: {
  currentDay: Day;
  currentPhase: Phase;
  furthestDayNumber: number | undefined;
  furthestPhase: Phase | null;
  onJump: (dayId: string, phase: Phase) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: PointerEvent) {
      const t = e.target as Node | null;
      if (menuRef.current?.contains(t)) return;
      if (btnRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Jump to phase"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          open ? "bg-accent text-foreground" : null
        )}
      >
        {PHASE_LABELS[currentPhase]}
        <ChevronDown size={11} aria-hidden />
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          className="absolute left-1/2 top-full z-40 mt-1 w-36 -translate-x-1/2 rounded-md border border-border bg-popover py-1 shadow-xl"
        >
          {PHASES.map((phase) => {
            const unreached = isUnreached(
              currentDay.number,
              phase,
              furthestDayNumber,
              furthestPhase
            );
            const isActive = phase === currentPhase;
            return (
              <button
                key={phase}
                type="button"
                role="menuitem"
                disabled={unreached || pending}
                onClick={() => {
                  onJump(currentDay.id, phase);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center px-3 py-1.5 text-left text-xs transition-colors",
                  unreached
                    ? "cursor-not-allowed text-muted-foreground/40"
                    : isActive
                      ? "bg-accent/50 font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {PHASE_LABELS[phase]}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
