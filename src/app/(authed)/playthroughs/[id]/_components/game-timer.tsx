"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { IconStopwatch } from "@tabler/icons-react";
import { Pause, Play } from "lucide-react";
import { usePresenceContext } from "@/lib/realtime/presence-context";
import { useServerClock } from "@/lib/playthrough/use-server-clock";
import {
  gameElapsedAtFirstRender,
  gameElapsedMs,
} from "@/lib/playthrough/timer";
import { pauseGame, resumeGame } from "../_actions/play-actions";
import type { Playthrough } from "@/lib/db/types";

const TICK_MS = 500;

/** Format milliseconds as `HH:MM:SS`. */
function formatMs(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

/**
 * Top-bar game timer.
 *
 * Displays the total game elapsed time (HH:MM:SS). Clicking it opens a
 * popover with the pause/resume control (mirrors `<PhaseTimer>`'s
 * click-to-open pattern — the inline button next to the clock is gone).
 * When the local client is the last presence peer and another peer leaves,
 * it automatically calls `pauseGame` (best-effort auto-pause on zero
 * presence).
 */
export function GameTimer({ playthrough }: { playthrough: Playthrough }) {
  const nowMs = useServerClock();
  const [display, setDisplay] = useState(() => {
    const elapsed = gameElapsedAtFirstRender(playthrough);
    return elapsed === null ? "--:--:--" : formatMs(elapsed);
  });
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  // Mirror props into a ref via useLayoutEffect so the interval closure
  // always reads the latest value without re-registering the timer.
  const playthroughRef = useRef(playthrough);
  useLayoutEffect(() => {
    playthroughRef.current = playthrough;
  }, [playthrough]);

  useEffect(() => {
    function tick() {
      setDisplay(formatMs(gameElapsedMs(playthroughRef.current, nowMs())));
    }
    tick(); // immediate first render
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [nowMs]);

  // Click-outside + Escape to close the popover.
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
  const isStarted = playthrough.started;

  // Auto-pause on zero presence: subscribe to presence-leave events.
  const { onPresenceLeave, peers } = usePresenceContext();
  const peersRef = useRef(peers);
  useLayoutEffect(() => {
    peersRef.current = peers;
  }, [peers]);
  const playthroughIdRef = useRef(playthrough.id);
  useLayoutEffect(() => {
    playthroughIdRef.current = playthrough.id;
  }, [playthrough.id]);

  const handlePresenceLeave = useCallback(() => {
    // Fire only when we're running and the post-leave peer list is empty.
    if (peersRef.current.length === 0 && !playthroughRef.current.paused_at) {
      startTransition(async () => {
        await pauseGame(playthroughIdRef.current);
      });
    }
  }, []);

  useEffect(() => {
    return onPresenceLeave(handlePresenceLeave);
  }, [onPresenceLeave, handlePresenceLeave]);

  if (!isStarted) return null;

  function onTogglePause() {
    startTransition(async () => {
      if (isPaused) {
        await resumeGame(playthrough.id);
      } else {
        await pauseGame(playthrough.id);
      }
    });
  }

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open game timer controls"
        aria-expanded={open}
        className={`flex items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 transition-colors hover:border-border hover:bg-accent ${
          open ? "border-border bg-accent" : ""
        }`}
      >
        <IconStopwatch size={14} aria-hidden className="text-muted-foreground" />
        <span
          className="min-w-[8ch] text-right font-mono text-sm tabular-nums text-foreground"
          aria-label="Game elapsed time"
        >
          {display}
        </span>
      </button>
      {open ? (
        <div
          ref={popRef}
          role="menu"
          aria-label="Game timer controls"
          className="absolute left-1/2 top-full z-40 mt-1 -translate-x-1/2 rounded-md border border-border bg-popover p-2 shadow-xl"
        >
          <button
            type="button"
            onClick={onTogglePause}
            disabled={pending}
            aria-label={isPaused ? "Resume game timer" : "Pause game timer"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card/80 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            {isPaused ? (
              <Play size={13} aria-hidden />
            ) : (
              <Pause size={13} aria-hidden />
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
