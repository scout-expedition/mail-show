"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AvatarStack } from "@/lib/realtime/avatar-stack";
import { usePresenceContext } from "@/lib/realtime/presence-context";
import type { Day, Playthrough, PlaythroughVariables } from "@/lib/db/types";
import { GameTimer } from "./game-timer";
import { PlayMenu } from "./play-menu";

/** Top bar that replaces the planner's left nav inside play mode. Left:
 *  exit-to-list + name + active badge. Center: the day/phase nav cluster
 *  (`phaseNav`, built by `<PhaseNav>`) plus the game clock — absolutely
 *  centered so neither side's width pushes it off-center. Right: the
 *  realtime AvatarStack and the admin menu. No live variable HUD here —
 *  impacts are an End-of-Day reveal instead. */
export function PlayNavbar({
  playthrough,
  phaseNav,
}: {
  playthrough: Playthrough;
  currentDay: Day | null;
  vars: PlaythroughVariables | null;
  phaseNav?: React.ReactNode;
}) {
  const { peers, selfPeer } = usePresenceContext();

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-4 border-b border-border bg-background/80 px-4 backdrop-blur">
      <Link
        href="/playthroughs"
        aria-label="Exit play mode"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card/80 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ArrowLeft size={16} aria-hidden />
      </Link>
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">{playthrough.name}</span>
        {playthrough.is_active ? <Badge variant="success">active</Badge> : null}
      </div>

      {phaseNav ? (
        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3">
          {phaseNav}
          <GameTimer playthrough={playthrough} />
        </div>
      ) : null}

      <div className="ml-auto flex items-center gap-3">
        {peers.length > 0 || selfPeer ? (
          <AvatarStack peers={peers} self={selfPeer} popupAlign="right" />
        ) : null}
        <PlayMenu playthrough={playthrough} />
      </div>
    </header>
  );
}
