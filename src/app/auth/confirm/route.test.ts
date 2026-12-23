import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { verifyOtp } = vi.hoisted(() => ({ verifyOtp: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { verifyOtp } }),
}));

import { GET } from "./route";

async function locationFor(params: Record<string, string>) {
  const url = new URL("https://app.example/auth/confirm");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return (await GET(new NextRequest(url))).headers.get("location");
}

beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
});

describe("GET /auth/confirm", () => {
  it("should redirect to a same-origin next path", async () => {
    expect(
      await locationFor({ token_hash: "t", type: "magiclink", next: "/graph" })
    ).toBe("https://app.example/graph");
  });

  it.each([
    ["magiclink", "/"],
    ["recovery", "/auth/set-password"],
    ["invite", "/auth/set-password"],
  ])("should send an unsafe next on a %s link to %s", async (type, path) => {
    for (const next of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com"]) {
      expect(await locationFor({ token_hash: "t", type, next })).toBe(
        `https://app.example${path}`
      );
    }
  });
});
