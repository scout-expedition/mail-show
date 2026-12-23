-- Harden reconcile_piece_group (20260521152653).
--
-- It was SECURITY DEFINER with a mutable search_path and the default EXECUTE
-- grant to public/anon, so an unauthenticated caller could rewrite pieces and
-- action links through PostgREST, bypassing RLS.
--
-- Definer rights are not needed: the RLS policies on inspection_letters and
-- actions already let authenticated select and update every row, and
-- service_role bypasses RLS.

alter function public.reconcile_piece_group(uuid, char) security invoker;
alter function public.reconcile_piece_group(uuid, char) set search_path = '';

revoke execute on function public.reconcile_piece_group(uuid, char) from public, anon;
grant execute on function public.reconcile_piece_group(uuid, char) to authenticated, service_role;
