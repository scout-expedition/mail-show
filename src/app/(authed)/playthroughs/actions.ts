"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/db/enums";

function nilStr(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
}

export async function createPlaythrough() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("playthroughs")
    .insert({ name: "New playthrough", current_phase: "top_of_day" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/playthroughs");
  redirect(`/playthroughs/${data!.id}`);
}

export async function updatePlaythrough(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const payload = {
    name: String(formData.get("name") ?? "").trim(),
    notes: nilStr(formData.get("notes")),
    current_day_id: nilStr(formData.get("current_day_id")),
    current_phase: String(formData.get("current_phase") ?? "top_of_day") as Phase,
  };
  const { error } = await supabase
    .from("playthroughs")
    .update(payload)
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/playthroughs/${id}`);
}

export async function setActivePlaythrough(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  // Only one active at a time.
  await supabase
    .from("playthroughs")
    .update({ is_active: false })
    .neq("id", id);
  const { error } = await supabase
    .from("playthroughs")
    .update({ is_active: true })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/playthroughs");
  revalidatePath("/");
}

export async function clearActivePlaythrough() {
  const supabase = await createSupabaseServerClient();
  // Filtered on purpose: PostgREST rejects an unqualified UPDATE, so the
  // filterless version silently cleared nothing. `is_active = true` is
  // both a valid filter and exactly the row set to clear.
  const { error } = await supabase
    .from("playthroughs")
    .update({ is_active: false })
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  revalidatePath("/playthroughs");
  revalidatePath("/");
}

export async function deletePlaythrough(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const { error } = await supabase.from("playthroughs").delete().eq("id", id);
  if (error) throw new Error(error.message);
  redirect("/playthroughs");
}

