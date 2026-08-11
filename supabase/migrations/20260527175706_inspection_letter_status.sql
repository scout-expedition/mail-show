-- Add an editorial workflow status to inspection_letters.
-- Existing rows backfill to 'sample' (legacy seed content). New inserts default to 'draft'.
-- Views are dropped+recreated so the new column is exposed through il.*;
-- inspection_letters_view + report_segments_view shapes copied verbatim from
-- 20260522203751_letter_fallback_mirror.sql. playthrough_delivered_letters_view
-- was created out-of-band via Supabase SQL editor (no prior migration file);
-- captured here so future db resets reproduce it correctly, with the new
-- status column exposed through both CTEs and both SELECTs.

do $$ begin
  create type public.inspection_letter_status as enum (
    'draft', 'review_ready', 'approved', 'needs_edits', 'sample'
  );
exception when duplicate_object then null; end $$;

alter table public.inspection_letters
  add column if not exists status public.inspection_letter_status
  not null default 'sample';

-- Existing rows are now 'sample'. Flip the default so new inserts get 'draft'.
alter table public.inspection_letters
  alter column status set default 'draft';

drop view if exists public.playthrough_delivered_letters_view;
drop view if exists public.report_segments_view;
drop view if exists public.inspection_letters_view;

create view public.inspection_letters_view as
select
  il.*,
  case
    when il.delivery_day_override_id is not null then il.delivery_day_override_id
    when il.delivery_day_offset is not null then (
      select d.id
      from public.days d
      where d.number = (
        select d_lg.number from public.days d_lg where d_lg.id = lg.delivery_day_id
      ) + il.delivery_day_offset
    )
    else lg.delivery_day_id
  end as effective_day_id,
  sl.abbreviation as storyline_abbreviation,
  lg.sequence as group_sequence,
  sl.id as storyline_id,
  'L-' ||
    sl.abbreviation ||
    lg.sequence::text ||
    case
      when gc.n > 1 and il.variant is not null then '/' || il.variant
      else ''
    end ||
    case when il.piece is not null and il.piece <> 0 then il.piece::text else '' end
    as content_id
from public.inspection_letters il
join public.letter_groups lg on lg.id = il.letter_group_id
join public.storylines sl on sl.id = lg.storyline_id
left join (
  select letter_group_id, count(*) as n
  from public.inspection_letters
  group by letter_group_id
) gc on gc.letter_group_id = il.letter_group_id;

create view public.report_segments_view as
select
  rs.*,
  rg.letter_group_id,
  lg.storyline_id,
  sl.abbreviation as storyline_abbreviation,
  lg.sequence as group_sequence,
  'R-' || sl.abbreviation || lg.sequence::text || '/' || rs.variant as report_id,
  case
    when rs.delivery_day_override_id is not null then rs.delivery_day_override_id
    else (
      select d.id
      from public.days d
      where d.number = (
        coalesce(
          (
            select min(d_il.number)
            from public.actions a
            join public.inspection_letters_view ilv on ilv.id = a.inspection_letter_id
            join public.days d_il on d_il.id = ilv.effective_day_id
            where a.report_segment_id = rs.id
          ),
          (
            select d_lg.number
            from public.days d_lg
            where d_lg.id = lg.delivery_day_id
          )
        ) + 1 + coalesce(rs.delivery_day_offset, 0)
      )
    )
  end as effective_day_id
from public.report_segments rs
join public.report_groups rg on rg.id = rs.report_group_id
join public.letter_groups lg on lg.id = rg.letter_group_id
join public.storylines sl on sl.id = lg.storyline_id;

-- Runtime view: every inspection letter delivered to a given playthrough so
-- far. The "scheduled" CTE is everything whose effective_day_id matches the
-- playthrough's current_day_id; the "branch" CTE follows next_letter pointers
-- from past-day action choices. UNION dedupes.
create view public.playthrough_delivered_letters_view as
with scheduled as (
  select
    p.id as playthrough_id,
    ilv.id,
    ilv.letter_group_id,
    ilv.variant,
    ilv.piece,
    ilv.delivery_day_override_id,
    ilv.summary,
    ilv.content,
    ilv.sender_citizen_id,
    ilv.receiver_citizen_id,
    ilv.notes,
    ilv.created_at,
    ilv.updated_at,
    ilv.sort_order,
    ilv.updated_by,
    ilv.delivery_day_offset,
    ilv.fallback_mirror_action_id,
    ilv.status,
    ilv.effective_day_id,
    ilv.storyline_abbreviation,
    ilv.group_sequence,
    ilv.storyline_id,
    ilv.content_id
  from public.playthroughs p
  join public.inspection_letters_view ilv on ilv.effective_day_id = p.current_day_id
),
branch_seeds as (
  select pac.playthrough_id, a.next_letter_id as letter_id
  from public.playthrough_action_choices pac
  join public.actions a on a.id = pac.chosen_action_id
  join public.inspection_letters il on il.id = a.inspection_letter_id
  join public.inspection_letters_view ilv on ilv.id = il.id
  join public.playthroughs p on p.id = pac.playthrough_id
  join public.days d_src on d_src.id = ilv.effective_day_id
  join public.days d_cur on d_cur.id = p.current_day_id
  where a.next_letter_id is not null and d_src.number < d_cur.number
),
branch as (
  select
    bs.playthrough_id,
    ilv.id,
    ilv.letter_group_id,
    ilv.variant,
    ilv.piece,
    ilv.delivery_day_override_id,
    ilv.summary,
    ilv.content,
    ilv.sender_citizen_id,
    ilv.receiver_citizen_id,
    ilv.notes,
    ilv.created_at,
    ilv.updated_at,
    ilv.sort_order,
    ilv.updated_by,
    ilv.delivery_day_offset,
    ilv.fallback_mirror_action_id,
    ilv.status,
    ilv.effective_day_id,
    ilv.storyline_abbreviation,
    ilv.group_sequence,
    ilv.storyline_id,
    ilv.content_id
  from branch_seeds bs
  join public.inspection_letters_view ilv on ilv.id = bs.letter_id
)
select
  playthrough_id, id, letter_group_id, variant, piece, delivery_day_override_id,
  summary, content, sender_citizen_id, receiver_citizen_id, notes,
  created_at, updated_at, sort_order, updated_by, delivery_day_offset,
  fallback_mirror_action_id, status, effective_day_id, storyline_abbreviation,
  group_sequence, storyline_id, content_id
from scheduled
union
select
  playthrough_id, id, letter_group_id, variant, piece, delivery_day_override_id,
  summary, content, sender_citizen_id, receiver_citizen_id, notes,
  created_at, updated_at, sort_order, updated_by, delivery_day_offset,
  fallback_mirror_action_id, status, effective_day_id, storyline_abbreviation,
  group_sequence, storyline_id, content_id
from branch;
