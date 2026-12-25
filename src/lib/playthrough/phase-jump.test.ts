import { describe, expect, it } from "vitest";
import { canJumpToPhase } from "./phase-jump";

const running = {
  started: true,
  ended: false,
  current: { dayNumber: 2, phase: "sorting" },
  furthest: { dayNumber: 2, phase: "inspection" },
} as const;

describe("canJumpToPhase", () => {
  it("should allow back-navigation to an earlier day or phase", () => {
    expect(
      canJumpToPhase({ ...running, target: { dayNumber: 1, phase: "end_of_day" } })
    ).toBe(true);
    expect(
      canJumpToPhase({ ...running, target: { dayNumber: 2, phase: "top_of_day" } })
    ).toBe(true);
  });

  it("should allow the furthest point itself", () => {
    expect(
      canJumpToPhase({ ...running, target: { dayNumber: 2, phase: "inspection" } })
    ).toBe(true);
  });

  it("should refuse a target beyond the furthest point", () => {
    expect(
      canJumpToPhase({ ...running, target: { dayNumber: 2, phase: "end_of_day" } })
    ).toBe(false);
    expect(
      canJumpToPhase({ ...running, target: { dayNumber: 3, phase: "top_of_day" } })
    ).toBe(false);
  });

  it("should allow only the cursor position when there is no furthest point", () => {
    const fresh = {
      ...running,
      current: { dayNumber: 1, phase: "top_of_day" },
      furthest: null,
    } as const;
    expect(canJumpToPhase({ ...fresh, target: fresh.current })).toBe(true);
    expect(
      canJumpToPhase({ ...fresh, target: { dayNumber: 2, phase: "top_of_day" } })
    ).toBe(false);
    expect(
      canJumpToPhase({ ...fresh, target: { dayNumber: 1, phase: "sorting" } })
    ).toBe(false);
  });

  it("should refuse when there is neither a furthest point nor a cursor", () => {
    expect(
      canJumpToPhase({
        ...running,
        current: null,
        furthest: null,
        target: { dayNumber: 1, phase: "top_of_day" },
      })
    ).toBe(false);
  });

  it("should refuse a run that is not started or has ended", () => {
    const target = { dayNumber: 1, phase: "top_of_day" } as const;
    expect(canJumpToPhase({ ...running, started: false, target })).toBe(false);
    expect(canJumpToPhase({ ...running, ended: true, target })).toBe(false);
  });
});
