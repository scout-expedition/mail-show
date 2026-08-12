// F1 — Prep window.
//
// Presentational panel shown during the sorting phase: two checklists of what
// facilitators must physically prepare for the NEXT round (sorting letters,
// inspection letters). Ticks are shared state — this component never talks
// to the server. It renders from `checkedItems`/`onToggle` and layers a
// `useOptimistic` overlay so a click reflects immediately, reconciling once
// the parent's prop catches up (same ghost-optimistic convention as
// endings/_blocks/block-list.tsx).

"use client";

import { useOptimistic, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type PrepItemType = "sorting_letter" | "inspection_letter";

export interface PrepItem {
  id: string;
  contentId: string;
  line: string;
}

export interface PrepWindowProps {
  /** e.g. "D3"; null when there is no next day (final day). */
  nextDayLabel: string | null;
  sortingItems: PrepItem[];
  inspectionItems: PrepItem[];
  /** Ids currently ticked, sorting + inspection items share one set. */
  checkedItems: Set<string>;
  onToggle: (itemType: PrepItemType, itemId: string, checked: boolean) => void;
  /** True while a parent mutation affecting this panel is in flight. */
  pending?: boolean;
  /** True when inspection items for the next day can't resolve yet because
   *  the previous day's choices aren't in. */
  inspectionPendingChoices?: boolean;
}

/** "D3" → "D2"; falls back to a generic phrase if the label isn't "D<n>". */
function previousDayLabel(label: string): string {
  const match = /^D(\d+)$/.exec(label);
  if (!match) return "the previous day";
  const n = parseInt(match[1], 10);
  return n > 1 ? `D${n - 1}` : "the previous day";
}

export function PrepWindow({
  nextDayLabel,
  sortingItems,
  inspectionItems,
  checkedItems,
  onToggle,
  pending = false,
  inspectionPendingChoices = false,
}: PrepWindowProps) {
  const [optimisticChecked, addOptimisticToggle] = useOptimistic(
    checkedItems,
    (state, { id, checked }: { id: string; checked: boolean }) => {
      const next = new Set(state);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    }
  );
  const [, startTransition] = useTransition();

  function handleToggle(itemType: PrepItemType, id: string, checked: boolean) {
    startTransition(() => {
      addOptimisticToggle({ id, checked });
    });
    onToggle(itemType, id, checked);
  }

  if (!nextDayLabel) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Nothing to prep — final day.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn(pending && "opacity-60 pointer-events-none")}>
      <CardHeader>
        <CardTitle className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Prep for {nextDayLabel}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <PrepChecklist
          title={`Sorting letters — ${nextDayLabel}`}
          items={sortingItems}
          itemType="sorting_letter"
          checked={optimisticChecked}
          onToggle={handleToggle}
          emptyMessage={`No sorting letters queued for ${nextDayLabel}.`}
        />

        {inspectionPendingChoices ? (
          <div className="flex flex-col gap-2">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Inspection letters — {nextDayLabel}
            </div>
            <div className="rounded-md border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
              Inspection letters for {nextDayLabel} resolve once{" "}
              {previousDayLabel(nextDayLabel)}&apos;s choices are in.
            </div>
          </div>
        ) : (
          <PrepChecklist
            title={`Inspection letters — ${nextDayLabel}`}
            items={inspectionItems}
            itemType="inspection_letter"
            checked={optimisticChecked}
            onToggle={handleToggle}
            emptyMessage={`No inspection letters queued for ${nextDayLabel}.`}
          />
        )}
      </CardContent>
    </Card>
  );
}

// ── Checklist ────────────────────────────────────────────────────────────────

function PrepChecklist({
  title,
  items,
  itemType,
  checked,
  onToggle,
  emptyMessage,
}: {
  title: string;
  items: PrepItem[];
  itemType: PrepItemType;
  checked: Set<string>;
  onToggle: (itemType: PrepItemType, itemId: string, checked: boolean) => void;
  emptyMessage: string;
}) {
  const done = items.filter((item) => checked.has(item.id)).length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          {title}
        </div>
        <div className="font-mono text-[10px] text-muted-foreground/70">
          {done}/{items.length}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-md border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
          {emptyMessage}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {items.map((item) => {
            const isChecked = checked.has(item.id);
            return (
              <label
                key={item.id}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs transition-colors",
                  isChecked && "border-success/40 bg-success/10"
                )}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) => onToggle(itemType, item.id, e.target.checked)}
                  className="mt-0.5 accent-success"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span
                    className={cn(
                      "font-mono font-semibold text-foreground",
                      isChecked && "text-muted-foreground line-through"
                    )}
                  >
                    {item.contentId}
                  </span>
                  <span
                    className={cn(
                      "truncate text-muted-foreground",
                      isChecked && "line-through"
                    )}
                  >
                    {item.line}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
