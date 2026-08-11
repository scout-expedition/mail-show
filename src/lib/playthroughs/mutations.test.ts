/**
 * Unit tests for resumePhase.
 *
 * Stubs the Supabase client at the boundary — no local stack needed.
 * Testing policy: docs/testing-protocol.md
 */

import { describe, it, expect, vi } from "vitest";
import { resumePhase } from "./mutations";
import type { SupabaseClient } from "./mutations";

const PLAYTHROUGH_ID = "pt-1";

/**
 * Builds a client whose `playthroughs` select resolves to `row` and whose
 * update captures the patch it was handed.
 */
function makeClient(row: {
  phase_started_at: string | null;
  phase_paused_at: string | null;
} | null) {
  const updateSpy = vi.fn().mockReturnValue({
    eq: () => Promise.resolve({ data: null, error: null }),
  });
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: row, error: null }) }),
      }),
      update: updateSpy,
    }),
  } as unknown as SupabaseClient;
  return { client, updateSpy };
}

describe("resumePhase", () => {
  it("should push phase_started_at forward by the paused duration", async () => {
    const { client, updateSpy } = makeClient({
      phase_started_at: "2026-01-01T00:00:00.000Z",
      phase_paused_at: "2026-01-01T00:00:30.000Z",
    });

    await resumePhase(client, {
      playthroughId: PLAYTHROUGH_ID,
      resumedAt: "2026-01-01T00:02:30.000Z", // paused for 120s
    });

    expect(updateSpy).toHaveBeenCalledWith({
      phase_paused_at: null,
      phase_started_at: "2026-01-01T00:02:00.000Z",
    });
  });

  it("should only clear phase_paused_at when the phase never started", async () => {
    const { client, updateSpy } = makeClient({
      phase_started_at: null,
      phase_paused_at: "2026-01-01T00:00:30.000Z",
    });

    await resumePhase(client, {
      playthroughId: PLAYTHROUGH_ID,
      resumedAt: "2026-01-01T00:02:30.000Z",
    });

    expect(updateSpy).toHaveBeenCalledWith({ phase_paused_at: null });
  });

  it("should not shift phase_started_at when the row was not paused", async () => {
    const { client, updateSpy } = makeClient({
      phase_started_at: "2026-01-01T00:00:00.000Z",
      phase_paused_at: null,
    });

    await resumePhase(client, { playthroughId: PLAYTHROUGH_ID });

    expect(updateSpy).toHaveBeenCalledWith({ phase_paused_at: null });
  });
});
