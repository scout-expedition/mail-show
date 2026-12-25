"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { IconHourglass } from "@tabler/icons-react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useServerClock } from "@/lib/playthrough/use-server-clock";
import {
  phaseElapsedMs,
  phaseRemainingAtFirstRender,
  phaseRemainingMs,
} from "@/lib/playthrough/timer";
import {
  pauseGame,
  resumeGame,
  adjustPhaseAllotment,
  restartPhaseTimer,
} from "../_actions/play-actions";
import type { Day, Playthrough } from "@/lib/db/types";

const TICK_MS = 500;

const DELTA_BUTTONS: { label: string; deltaMs: number }[] = [
  { label: "+5s", deltaMs: 5_000 },
  { label: "+15s", deltaMs: 15_000 },
  { label: "+30s", deltaMs: 30_000 },
  { label: "−5s", deltaMs: -5_000 },
  { label: "−15s", deltaMs: -15_000 },
  { label: "−30s", deltaMs: -30_000 },
];

/** Format a signed millisecond value as `[-]MM:SS`. Overtime (ms < 0) gets a
 *  leading "-" baked into the same string rather than a separate "OT" badge,
 *  so the readout never grows a new element (and reflows a neighbour) the
 *  moment a phase goes over. */
function formatCountdown(ms: number): { display: string; overtime: boolean } {
  const overtime = ms < 0;
  const abs = Math.abs(ms);
  const totalSeconds = Math.floor(abs / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  const base = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return { display: overtime ? `-${base}` : base, overtime };
}

/**
 * Phase countdown clock, lives in the navbar's centered cluster during
 * `sorting` and `inspection`.
 *
 * Clicking the clock opens a popover with pause/resume, restart, and
 * ±5/15/30s adjustment buttons (mirrors `<GameTimer>`'s click-to-open
 * pattern). When `disabled` (viewing a past phase via back-nav) the clock
 * collapses to a static, non-interactive readout — no popover, no click
 * target — matching the previous "controls hidden at a past phase" behavior.
 *
 * Only renders for `sorting` and `inspection` — returns null itself for
 * untimed phases (`phaseRemainingMs` returns null for those).
 */
export function PhaseTimer({
  playthrough,
  currentDay,
  disabled = false,
}: {
  playthrough: Playthrough;
  currentDay: Day;
  disabled?: boolean;
}) {
  const nowMs = useServerClock();

  // null = untimed phase; undefined = running, not yet read from the clock.
  const [remaining, setRemaining] = useState<number | null | undefined>(() =>
    phaseRemainingAtFirstRender(playthrough, currentDay)
  );
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  // Keep a ref to the latest props so the interval closure stays fresh.
  const playthroughRef = useRef(playthrough);
  useLayoutEffect(() => {
    playthroughRef.current = playthrough;
  }, [playthrough]);
  const dayRef = useRef(currentDay);
  useLayoutEffect(() => {
    dayRef.current = currentDay;
  }, [currentDay]);

  useEffect(() => {
    function tick() {
      setRemaining(phaseRemainingMs(playthroughRef.current, dayRef.current, nowMs()));
    }
    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [nowMs]);

  // Click-outside + Escape to close the popover (matches play-menu.tsx /
  // reference-panel.tsx convention).
  useEffect(() => {
    if (!open) return;
    function onOutside(e: PointerEvent) {
      const t = e.target as Node | null;
      if (popRef.current?.contains(t)) return;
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

  const isPaused = playthrough.paused_at !== null;

  // Compute the current allotted ms to pass to adjustPhaseAllotment.
  function currentAllottedMs(): number {
    if (playthrough.phase_allotted_override_ms !== null) {
      return playthrough.phase_allotted_override_ms;
    }
    if (playthrough.current_phase === "sorting") {
      return (currentDay.sort_phase_length_seconds ?? 0) * 1000;
    }
    if (playthrough.current_phase === "inspection") {
      return (currentDay.inspection_phase_length_seconds ?? 0) * 1000;
    }
    return 0;
  }

  function onTogglePause() {
    startTransition(async () => {
      if (isPaused) {
        await resumeGame(playthrough.id);
      } else {
        await pauseGame(playthrough.id);
      }
    });
  }

  function onAdjust(deltaMs: number) {
    startTransition(async () => {
      await adjustPhaseAllotment(playthrough.id, deltaMs, currentAllottedMs());
    });
  }

  function onRestart() {
    const elapsed = phaseElapsedMs(playthrough, nowMs());
    startTransition(async () => {
      await restartPhaseTimer(playthrough.id, elapsed);
    });
  }

  if (remaining === null) return null;

  const { display, overtime } =
    remaining === undefined
      ? { display: "--:--", overtime: false }
      : formatCountdown(remaining);

  const readout = (
    <>
      <IconHourglass
        size={14}
        aria-hidden
        className={overtime ? "text-destructive" : "text-muted-foreground"}
      />
      <span
        className={`min-w-[6ch] text-right font-mono text-sm tabular-nums ${
          overtime ? "text-destructive" : "text-foreground"
        }`}
        aria-label={overtime ? "Phase overtime" : "Phase time remaining"}
      >
        {display}
      </span>
    </>
  );

  if (disabled) {
    return (
      <div className="flex items-center gap-1.5 opacity-60" aria-disabled>
        {readout}
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open phase timer controls"
        aria-expanded={open}
        className={`flex items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 transition-colors hover:border-border hover:bg-accent ${
          open ? "border-border bg-accent" : ""
        }`}
      >
        {readout}
      </button>
      {open ? (
        <div
          ref={popRef}
          role="menu"
          aria-label="Phase timer controls"
          className="absolute left-1/2 top-full z-40 mt-1 w-56 -translate-x-1/2 rounded-md border border-border bg-popover p-2 shadow-xl"
        >
          <div className="flex items-center justify-center gap-1.5 pb-2">
            <button
              type="button"
              onClick={onTogglePause}
              disabled={pending}
              aria-label={isPaused ? "Resume phase timer" : "Pause phase timer"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card/80 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            >
              {isPaused ? (
                <Play size={13} aria-hidden />
              ) : (
                <Pause size={13} aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={onRestart}
              disabled={pending}
              aria-label="Restart phase timer"
              title="Restart phase timer (rewinds game clock by elapsed phase time)"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card/80 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            >
              <RotateCcw size={13} aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {DELTA_BUTTONS.map(({ label, deltaMs }) => (
              <button
                key={label}
                type="button"
                onClick={() => onAdjust(deltaMs)}
                disabled={pending}
                aria-label={`Adjust phase timer by ${label}`}
                className="inline-flex items-center justify-center rounded-sm border border-border bg-card/80 py-1 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
