// C2 — Mail slot targets: 8 delivery slots (4x2) plus a Reporting target set
// apart to the side. Purely presentational + click dispatch — grading never
// happens here, `onFile` just reports what the player chose.
//
// Two ways to file, both landing on the same `onFile`: click a slot, or drag
// the top letter onto one. Drag uses native HTML5 DnD (no library) and only
// the top letter is draggable, so a drop needs no payload — the target already
// knows which letter is in play. Touch has no HTML5 drag; click covers it.
"use client";

import { useState } from "react";
import { Archive } from "lucide-react";
import { cn } from "@/lib/utils";

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Which target the pointer is currently over mid-drag. */
type DragTarget = number | "reporting" | null;

export function MailSlotGrid({
  onFile,
  disabled = false,
  filedCount,
  total,
  className,
}: {
  onFile: (slot: number | null, reporting: boolean) => void;
  disabled?: boolean;
  filedCount?: number;
  total?: number;
  className?: string;
}) {
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);

  /** Shared drop-target wiring for a slot or the Reporting bin. */
  function dropProps(target: Exclude<DragTarget, null>) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (disabled) return;
        // Without preventDefault the browser refuses the drop entirely.
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDragTarget(target);
      },
      onDragLeave: () =>
        setDragTarget((current) => (current === target ? null : current)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDragTarget(null);
        if (disabled) return;
        if (target === "reporting") onFile(null, true);
        else onFile(target, false);
      },
    };
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-start gap-4">
        {/* Slots 1-8, 4 across x 2 rows */}
        <div className="grid grid-cols-4 grid-rows-2 gap-2">
          {SLOTS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={disabled}
              onClick={() => onFile(n, false)}
              aria-label={`File to slot ${n}`}
              {...dropProps(n)}
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-md border border-border bg-card font-mono text-sm font-semibold text-foreground transition-colors",
                "hover:border-primary hover:bg-accent active:scale-95",
                "disabled:pointer-events-none disabled:opacity-40",
                dragTarget === n && "scale-105 border-primary bg-accent"
              )}
            >
              {n}
            </button>
          ))}
        </div>

        {/* Reporting target, set apart */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onFile(null, true)}
          aria-label="File to reporting"
          {...dropProps("reporting")}
          className={cn(
            "flex h-[7.5rem] w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-card font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground transition-colors",
            "hover:border-primary hover:bg-accent hover:text-foreground active:scale-95",
            "disabled:pointer-events-none disabled:opacity-40",
            dragTarget === "reporting" &&
              "scale-105 border-primary bg-accent text-foreground"
          )}
        >
          <Archive size={16} aria-hidden />
          Reporting
        </button>
      </div>

      {filedCount != null && total != null ? (
        <p className="font-mono text-[10px] text-muted-foreground/70">
          {filedCount}/{total} filed
        </p>
      ) : null}
    </div>
  );
}
