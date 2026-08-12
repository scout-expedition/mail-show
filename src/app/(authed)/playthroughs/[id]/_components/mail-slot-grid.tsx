// C2 — Mail slot targets: 8 delivery slots (4x2) plus a Reporting target set
// apart to the side. Purely presentational + click dispatch — grading never
// happens here, `onFile` just reports what the player chose.
"use client";

import { Archive } from "lucide-react";
import { cn } from "@/lib/utils";

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];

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
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-md border border-border bg-card font-mono text-sm font-semibold text-foreground transition-colors",
                "hover:border-primary hover:bg-accent active:scale-95",
                "disabled:pointer-events-none disabled:opacity-40"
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
          className={cn(
            "flex h-[7.5rem] w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-card font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground transition-colors",
            "hover:border-primary hover:bg-accent hover:text-foreground active:scale-95",
            "disabled:pointer-events-none disabled:opacity-40"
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
