-- Align template reads and playthrough helpers with the access model used by
-- the rest of the schema: signed-in members and service_role only.

alter policy "action_templates_read" on public.action_templates
  using (auth.role() = 'authenticated');
alter policy "action_template_groups_read" on public.action_template_groups
  using (auth.role() = 'authenticated');

-- The objects below come from the playthrough-mode migrations (20260527121220,
-- 20260528014443) and may be absent, so each is changed only if it exists.
--
-- Definer rights are not needed: the pause and resume functions only update
-- playthroughs, which RLS already lets members do, and the clock function reads
-- no tables. All three bodies schema-qualify their references.
do $$
declare
  signature text;
  fn regprocedure;
begin
  foreach signature in array array[
    'public.pause_playthrough(uuid)',
    'public.resume_playthrough(uuid)',
    'public.get_server_epoch_seconds()'
  ] loop
    fn := to_regprocedure(signature);
    continue when fn is null;
    execute format('alter function %s security invoker', fn);
    execute format('alter function %s set search_path = ''''', fn);
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

alter view if exists public.playthrough_delivered_letters_view
  set (security_invoker = true);
