import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Gate for Server Actions: verifies the session with the auth server (not just
 * the cookie) and throws "Not signed in" otherwise. src/proxy.ts is not a
 * sufficient guard on its own, so call this before any other work.
 */
export async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return { supabase, user: data.user };
}
