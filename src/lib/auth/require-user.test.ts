import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser } }),
}));

import { requireUser } from "./require-user";

beforeEach(() => getUser.mockReset());

describe("requireUser", () => {
  it("should return the client and the verified user", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });

    const { supabase, user } = await requireUser();

    expect(user.id).toBe("u1");
    expect(supabase.auth.getUser).toBe(getUser);
  });

  it("should throw when the auth server returns no user", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: new Error("invalid JWT"),
    });

    await expect(requireUser()).rejects.toThrow("Not signed in");
  });
});
