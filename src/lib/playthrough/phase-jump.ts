import { PHASES, type Phase } from "@/lib/db/enums";

export interface PhasePoint {
  dayNumber: number;
  phase: Phase;
}

/**
 * Whether the shared cursor may jump to `target`: the run is in progress and
 * the target is at or before the furthest point reached. Until a furthest
 * point exists, only the cursor's own position qualifies.
 */
export function canJumpToPhase({
  started,
  ended,
  target,
  current,
  furthest,
}: {
  started: boolean;
  ended: boolean;
  target: PhasePoint;
  current: PhasePoint | null;
  furthest: PhasePoint | null;
}): boolean {
  if (!started || ended) return false;
  if (!furthest) {
    return (
      current !== null &&
      target.dayNumber === current.dayNumber &&
      target.phase === current.phase
    );
  }
  if (target.dayNumber !== furthest.dayNumber) {
    return target.dayNumber < furthest.dayNumber;
  }
  return PHASES.indexOf(target.phase) <= PHASES.indexOf(furthest.phase);
}
