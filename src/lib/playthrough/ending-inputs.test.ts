import { describe, expect, it } from "vitest";
import { RANDOM_ALL_SENTINEL, RANDOM_SUBSET_SENTINEL_PREFIX } from "@/lib/db/enums";
import { resolveFrameworkResult } from "./ending-inputs";

const DOC_A = "11111111-1111-4111-8111-111111111111";
const DOC_B = "22222222-2222-4222-8222-222222222222";

/** Minimal stand-in for the framework-document lookup the resolver makes. */
function fakeSupabase(frameworkIds: string[]) {
  return {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: frameworkIds.map((id) => ({ id })) }),
      }),
    }),
  } as unknown as Parameters<typeof resolveFrameworkResult>[0];
}

describe("resolveFrameworkResult", () => {
  it("should pass a concrete document id through untouched", async () => {
    const out = await resolveFrameworkResult(fakeSupabase([]), DOC_A);
    expect(out).toBe(DOC_A);
  });

  it("should roll __random_all__ over every framework document", async () => {
    const out = await resolveFrameworkResult(
      fakeSupabase([DOC_A, DOC_B]),
      RANDOM_ALL_SENTINEL
    );
    expect([DOC_A, DOC_B]).toContain(out);
  });

  it("should roll a random subset over the listed ids only", async () => {
    const sentinel =
      RANDOM_SUBSET_SENTINEL_PREFIX + JSON.stringify([DOC_B]);
    const out = await resolveFrameworkResult(fakeSupabase([DOC_A]), sentinel);
    expect(out).toBe(DOC_B);
  });

  it("should return null when no framework documents exist to roll over", async () => {
    const out = await resolveFrameworkResult(
      fakeSupabase([]),
      RANDOM_ALL_SENTINEL
    );
    expect(out).toBeNull();
  });

  it("should return null for a non-uuid, non-random result", async () => {
    const out = await resolveFrameworkResult(
      fakeSupabase([DOC_A]),
      "__remove__:pelico"
    );
    expect(out).toBeNull();
  });
});
