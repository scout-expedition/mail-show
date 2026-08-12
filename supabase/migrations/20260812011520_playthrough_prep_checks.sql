-- Prep-window checklist ticks.
--
-- During a day's sorting phase the prep window lists what to physically prepare
-- for the *next* round: that day's sorting letters and the inspection letters
-- due next. A tick is shared state — two facilitators prepping together see the
-- same list — so it lives in the DB and rides the playthrough's realtime
-- channel rather than component state.
--
-- Presence of a row means checked; unchecking deletes it. Inserts use
-- `on conflict do nothing` so two people ticking the same item race harmlessly.

create table if not exists public.playthrough_prep_checks (
  id uuid primary key default gen_random_uuid(),
  playthrough_id uuid not null
    references public.playthroughs(id) on delete cascade,
  -- Which list the item belongs to. Not an FK: the two item kinds live in
  -- different tables (sorting_letters / inspection_letters), and a deleted
  -- letter's stale tick is harmless — the window only renders ticks whose item
  -- is in the current list.
  item_type text not null
    check (item_type in ('sorting_letter', 'inspection_letter')),
  item_id uuid not null,
  checked_at timestamptz not null default now(),
  checked_by uuid references auth.users(id) on delete set null,
  unique (playthrough_id, item_type, item_id)
);

create index if not exists playthrough_prep_checks_playthrough_idx
  on public.playthrough_prep_checks (playthrough_id);

-- RLS + realtime, following 20260527121220_playthrough_play_mode.sql.
alter table public.playthrough_prep_checks enable row level security;
drop policy if exists playthrough_prep_checks_all
  on public.playthrough_prep_checks;
create policy playthrough_prep_checks_all
  on public.playthrough_prep_checks
  for all to authenticated using (true) with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'playthrough_prep_checks'
  ) then
    alter publication supabase_realtime
      add table public.playthrough_prep_checks;
  end if;
end $$;

alter table public.playthrough_prep_checks replica identity full;
