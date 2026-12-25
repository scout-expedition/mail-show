-- Sorting mini-game answers.
--
-- The player files each of the day's sorting letters into one of eight mail
-- slots or into Reporting. Only the player's pick lives here — the *correct*
-- destination is derived by re-running the rule evaluator
-- (src/lib/playthrough/sorting-grade.ts), so a rule and its grading can never
-- drift apart.
--
-- `graded_correct` freezes the verdict when the run advances past the day's
-- sorting phase. Without it, editing a sorting rule months later would silently
-- rewrite an old run's score. An in-progress day has it null and grades live.
--
-- Concurrency is last-write-wins on (playthrough, letter): play mode is a
-- shared board, so a second person filing the same letter is a correction, not
-- a conflict. `answered_by` records who filed it last.

create table if not exists public.playthrough_sorting_answers (
  id uuid primary key default gen_random_uuid(),
  playthrough_id uuid not null
    references public.playthroughs(id) on delete cascade,
  sorting_letter_id uuid not null
    references public.sorting_letters(id) on delete cascade,
  chosen_slot int
    check (chosen_slot is null or (chosen_slot between 1 and 8)),
  chose_reporting boolean not null default false,
  -- Mirrors sorting_rules_destination_exclusive: a letter goes to a numbered
  -- slot or to Reporting, never both.
  constraint playthrough_sorting_answers_destination_exclusive
    check (not (chose_reporting and chosen_slot is not null)),
  answered_at timestamptz not null default now(),
  answered_by uuid references auth.users(id) on delete set null,
  graded_correct boolean,
  graded_at timestamptz,
  unique (playthrough_id, sorting_letter_id)
);

create index if not exists playthrough_sorting_answers_playthrough_idx
  on public.playthrough_sorting_answers (playthrough_id);

-- RLS + realtime, following 20260527121220_playthrough_play_mode.sql.
alter table public.playthrough_sorting_answers enable row level security;
drop policy if exists playthrough_sorting_answers_all
  on public.playthrough_sorting_answers;
create policy playthrough_sorting_answers_all
  on public.playthrough_sorting_answers
  for all to authenticated using (true) with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'playthrough_sorting_answers'
  ) then
    alter publication supabase_realtime
      add table public.playthrough_sorting_answers;
  end if;
end $$;

alter table public.playthrough_sorting_answers replica identity full;
