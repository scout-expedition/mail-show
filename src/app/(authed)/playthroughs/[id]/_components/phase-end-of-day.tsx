"use client";

// C4 — End-of-Day phase content.
//
// Untimed transition: renders a short summary of the day's outcomes and a
// "Next" button that advances to the next day's top-of-day phase.
//
// The "Next" button dispatches a stub action for now — Track C5 will wire the
// advancePhase RPC once it lands.

import { useTransition } from "react";
import { ArrowRight, Flag } from "lucide-react";
import type { ActionRow, Day, Nation, PlaythroughVariables } from "@/lib/db/types";
import { IMPACT_TILE_PRESETS } from "@/components/impact-tile";
import { IconDisplay } from "@/components/icon-display";
import { deltaForDay, VARIABLE_LABELS } from "@/lib/playthrough/variables";
import { advancePhase, endPlaythrough } from "../_actions/play-actions";

const VARIABLE_KEYS = [
  "world_status",
  "demerits",
  "proletariat",
  "gentry",
  "epicenter",
  "folos",
  "emberlyn",
  "spokgrad",
  "pelico",
  "combined_national",
] as const;

/** Canonical icon for a variable column: the shared `IMPACT_TILE_PRESETS`
 *  for the four non-nation columns, or the nation's own icon/color for the
 *  five nation-affinity columns (matched by `nation.name.toLowerCase()`,
 *  which is exactly how those columns are keyed). `combined_national` has
 *  no single icon — it's an aggregate — and renders label-only. Exported so
 *  `FinalLog` and `PhaseEnding` render the same icon for the same key. */
export function VariableIcon({
  variableKey,
  nations,
}: {
  variableKey: string;
  nations?: Nation[];
}) {
  const preset = IMPACT_TILE_PRESETS[variableKey];
  if (preset) return <>{preset.icon}</>;
  const nation = nations?.find((n) => n.name.toLowerCase() === variableKey);
  if (!nation) return null;
  return (
    <span
      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center"
      style={{ color: nation.color_hex }}
      title={nation.name}
    >
      {nation.icon_value ? (
        <IconDisplay type={nation.icon_type} value={nation.icon_value} size={12} />
      ) : (
        <span className="font-mono text-[9px]">
          {nation.abbreviation ?? nation.name.slice(0, 1)}
        </span>
      )}
    </span>
  );
}

function fmtSigned(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

function signColorClass(n: number): string {
  if (n > 0) return "text-green-400";
  if (n < 0) return "text-red-400";
  return "text-muted-foreground";
}

// ── Phase wrapper ─────────────────────────────────────────────────────────────

/**
 * C4 — End-of-Day phase. Client component (needs button transition state).
 *
 * @param vars       Current cumulative variable tallies for the playthrough.
 *                    Null when the view hasn't been calculated yet (e.g. no
 *                    choices).
 * @param dayActions  Actions chosen during THIS day's inspection round. When
 *                    provided, each tile shows the day's delta alongside the
 *                    cumulative total ("+2 → 5"); when absent, only the
 *                    total renders (safe fallback until the caller threads
 *                    day-scoped actions).
 * @param nations     Nation rows, used to render nation-affinity columns
 *                    (epicenter/folos/emberlyn/spokgrad/pelico) with the
 *                    nation's own icon + color. Optional — falls back to a
 *                    label-only tile when absent.
 */
export function PhaseEndOfDay({
  playthroughId,
  day,
  vars,
  dayActions,
  nations,
  sortingAccuracy,
  hideAdvance = false,
  isFinalDay = false,
}: {
  playthroughId: string;
  day: Day;
  vars: PlaythroughVariables | null;
  dayActions?: ActionRow[];
  nations?: Nation[];
  /** This day's sorting round result. Null when the day had no letters. */
  sortingAccuracy?: {
    correct: number;
    scorable: number;
    misses: { contentId: string; expected: string; actual: string }[];
  } | null;
  hideAdvance?: boolean;
  isFinalDay?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const dayDelta = dayActions ? deltaForDay(dayActions) : null;

  function handleNext() {
    startTransition(async () => {
      await advancePhase(playthroughId, "end_of_day");
    });
  }

  function handleEnd() {
    startTransition(async () => {
      await endPlaythrough(playthroughId);
    });
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Phase header */}
      <div className="flex flex-col gap-1">
        <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          End of Day — {day.identifier}
          {day.name ? ` — ${day.name}` : ""}
        </div>
        <p className="text-xs text-muted-foreground/70">
          The day is complete. Review the day&apos;s outcomes below, then
          advance to the next day.
        </p>
      </div>

      {/* Sign-off text (if set on the day) */}
      {day.end_of_day_sign_off ? (
        <div className="rounded-md border border-border bg-card p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground mb-2">
            Sign-off
          </p>
          <p className="text-sm text-foreground/80 whitespace-pre-wrap">
            {day.end_of_day_sign_off}
          </p>
        </div>
      ) : null}

      {/* Sorting round result — revealed here, never during the round. */}
      {sortingAccuracy && sortingAccuracy.scorable > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Sorting Accuracy
          </p>
          <div className="rounded-md border border-border bg-card p-4">
            <p className="font-mono text-sm">
              <span
                className={
                  sortingAccuracy.correct === sortingAccuracy.scorable
                    ? "font-semibold text-success"
                    : "font-semibold text-foreground"
                }
              >
                {sortingAccuracy.correct}/{sortingAccuracy.scorable}
              </span>{" "}
              <span className="text-muted-foreground">letters sorted correctly</span>
            </p>
            {sortingAccuracy.misses.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-2">
                {sortingAccuracy.misses.map((m) => (
                  <li key={m.contentId} className="font-mono text-xs text-muted-foreground">
                    <span className="text-foreground/80">{m.contentId}</span>
                    {" — filed "}
                    <span className="text-destructive">{m.actual}</span>
                    {", belonged in "}
                    <span className="text-success">{m.expected}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Variable summary: delta for the day + running total, when day-scoped
          actions were threaded in; total only otherwise. */}
      {vars ? (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            {dayDelta ? "Today's Impact" : "Cumulative Impact"}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {VARIABLE_KEYS.map((key) => {
              const value = vars[key];
              const label = VARIABLE_LABELS[key];
              const delta = dayDelta ? dayDelta[key] : null;
              return (
                <div
                  key={key}
                  className="flex flex-col gap-1 rounded-md border border-border bg-card px-3 py-2"
                >
                  <span className="flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground truncate">
                    <VariableIcon variableKey={key} nations={nations} />
                    {label}
                  </span>
                  <span className="font-mono text-sm font-semibold">
                    {delta !== null ? (
                      <>
                        <span className={signColorClass(delta)}>
                          {fmtSigned(delta)}
                        </span>
                        <span className="mx-1 text-muted-foreground/50">
                          →
                        </span>
                      </>
                    ) : null}
                    <span className={signColorClass(value)}>
                      {fmtSigned(value)}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs italic text-muted-foreground/60">
          No impact data — no actions chosen this run.
        </p>
      )}

      {/* Next / End button (hidden when viewing a past phase via back-nav) */}
      {!hideAdvance ? (
        <div className="flex justify-end gap-2">
          {isFinalDay ? (
            <button
              type="button"
              onClick={handleEnd}
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-md bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground shadow transition-colors hover:bg-destructive/90 disabled:opacity-50"
            >
              {isPending ? (
                "Ending…"
              ) : (
                <>
                  End playthrough
                  <Flag size={16} aria-hidden />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? (
                "Advancing…"
              ) : (
                <>
                  Next day
                  <ArrowRight size={16} aria-hidden />
                </>
              )}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
