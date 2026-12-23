import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { exchangeCodeForSession } = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

import { GET } from "./route";

async function locationFor(params: Record<string, string>) {
  const url = new URL("https://app.example/auth/callback");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return (await GET(new NextRequest(url))).headers.get("location");
}

beforeEach(() => {
  exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
});

describe("GET /auth/callback", () => {
  it("should redirect to a same-origin next path", async () => {
    expect(await locationFor({ code: "c", next: "/graph?day=2" })).toBe(
      "https://app.example/graph?day=2"
    );
  });

  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/.//evil.com"])(
    "should redirect home when next is %j",
    async (next) => {
      expect(await locationFor({ code: "c", next })).toBe("https://app.example/");
    }
  );

  it("should redirect to /sign-in when the code is missing", async () => {
    expect(await locationFor({ next: "/graph" })).toMatch(
      /^https:\/\/app\.example\/sign-in\?error=/
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
