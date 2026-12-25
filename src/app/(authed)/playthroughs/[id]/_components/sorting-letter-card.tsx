// C1 — One physical-looking sorting letter (envelope), pure presentational.
//
// Layout mirrors a real envelope: sender in the small upper-left corner,
// recipient centered and largest, a nation-colored stamp upper-right.
// `stamp_valid` is deliberately never rendered here — spotting a bad stamp is
// the player's job, not the UI's.

import type { IconType } from "@/lib/db/enums";
import { IconDisplay } from "@/components/icon-display";
import { normalizeHex } from "@/lib/color";
import { cn } from "@/lib/utils";
import type { SortingLetterView } from "@/lib/db/types";

export function SortingLetterCard({
  letter,
  senderNationColorHex = null,
  senderNationIconType = null,
  senderNationIconValue = null,
  className,
}: {
  letter: SortingLetterView;
  senderNationColorHex?: string | null;
  senderNationIconType?: IconType | null;
  senderNationIconValue?: string | null;
  className?: string;
}) {
  const stampColor = senderNationColorHex
    ? normalizeHex(senderNationColorHex)
    : null;

  return (
    <div
      className={cn(
        "relative flex h-48 w-72 flex-col rounded-sm border border-black/15 bg-[#f4ecd8] p-3 text-[#2a2117] select-none",
        className
      )}
    >
      {/* Sender block — upper-left, small */}
      <div className="max-w-[55%] pr-10">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wide">
          {letter.sender_name ?? "Unknown sender"}
        </p>
        {letter.sender_city_name ? (
          <p className="truncate text-[9px] text-[#2a2117]/70">
            {letter.sender_city_name}
            {letter.sender_city_code ? ` (${letter.sender_city_code})` : ""}
          </p>
        ) : null}
      </div>

      {/* Stamp — upper-right, filled with the sender nation's color */}
      <div
        className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-black/25"
        style={{ backgroundColor: stampColor ?? "#a8a49a" }}
        aria-label={stampColor ? "Sender nation stamp" : "No sender nation"}
      >
        {stampColor && senderNationIconType && senderNationIconValue ? (
          <IconDisplay
            type={senderNationIconType}
            value={senderNationIconValue}
            size={16}
            className="text-white"
          />
        ) : null}
      </div>

      {/* Recipient block — centered, largest type */}
      <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
        <p className="text-lg font-bold leading-tight">
          {letter.recipient_name ?? "Unknown recipient"}
        </p>
        {letter.recipient_citizen_number ? (
          <p className="font-mono text-xs text-[#2a2117]/70">
            {letter.recipient_citizen_number}
          </p>
        ) : null}
        {letter.recipient_city_name ? (
          <p className="text-xs text-[#2a2117]/70">
            {letter.recipient_city_name}
            {letter.recipient_city_code
              ? ` · ${letter.recipient_city_code}`
              : ""}
          </p>
        ) : null}
      </div>

      {/* content_id — small, unobtrusive */}
      <p className="absolute bottom-2 right-3 font-mono text-[9px] text-[#2a2117]/40">
        {letter.content_id}
      </p>
    </div>
  );
}
