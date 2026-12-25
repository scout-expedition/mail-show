-- Bring the playthrough objects in line with the access model used by the rest
-- of the schema: signed-in members and service_role only.
--
-- Every statement is safe to repeat and tolerates a missing object, so the
-- file gives the same result on a fresh reset and on a database where the
-- earlier playthrough migrations were applied by hand, in any order.

-- Functions whose bodies schema-qualify every reference: empty search path.
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'pause_playthrough',
        'resume_playthrough',
        'get_server_epoch_seconds'
      )
  loop
    execute format('alter function %s security invoker', fn);
    execute format('alter function %s set search_path = ''''', fn);
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

-- These three also schema-qualify their references; their path is pinned to
-- public rather than emptied, as a conservative choice.
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'advance_phase',
        'cascade_action_change',
        'playthroughs_validate_ending_document'
      )
  loop
    execute format('alter function %s security invoker', fn);
    execute format('alter function %s set search_path = public, pg_temp', fn);
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

alter view if exists public.playthrough_delivered_letters_view
  set (security_invoker = true);
