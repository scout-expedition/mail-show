import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signInWithOtp: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));

import { signInWithMagicLink, signInWithPassword } from "./actions";

function form(next?: string): FormData {
  const fd = new FormData();
  fd.set("email", "someone@example.com");
  fd.set("password", "correct-horse");
  if (next !== undefined) fd.set("next", next);
  return fd;
}

beforeEach(() => {
  auth.signInWithPassword.mockReset().mockResolvedValue({ error: null });
  auth.signInWithOtp.mockReset().mockResolvedValue({ error: null });
});

describe("signInWithPassword", () => {
  it("should redirect to a same-origin next path", async () => {
    await expect(signInWithPassword(form("/graph?day=2"))).rejects.toThrow(
      /^REDIRECT \/graph\?day=2$/
    );
  });

  it.each([undefined, "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/.//evil.com"])(
    "should redirect home when next is %j",
    async (next) => {
      await expect(signInWithPassword(form(next))).rejects.toThrow(/^REDIRECT \/$/);
    }
  );

  it("should return to /sign-in when the credentials are wrong", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: new Error("bad") });
    await expect(signInWithPassword(form("/graph"))).rejects.toThrow(
      /^REDIRECT \/sign-in\?error=/
    );
  });
});

describe("signInWithMagicLink", () => {
  it.each([
    ["/graph", "%2Fgraph"],
    ["//evil.com", "%2F"],
    ["/\\evil.com", "%2F"],
  ])("should email a confirm link for next %j as %s", async (next, encoded) => {
    await expect(signInWithMagicLink(form(next))).rejects.toThrow(/sent=1/);
    expect(auth.signInWithOtp.mock.calls[0][0].options.emailRedirectTo).toBe(
      `http://localhost:3000/auth/confirm?next=${encoded}`
    );
  });
});
