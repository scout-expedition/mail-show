# Playthrough mode: schema applied to the deployed database

Record for Task 6 of `playthrough-mode-merge-plan.md`. Date: 2026-12-25.

## Method

1. Read-only inventory with catalog queries, as the database owner, inside a read-only transaction.
2. The file list was confirmed by the project owner before anything was written.
3. Data-only backup of three tables.
4. One file applied with `scripts/apply-migration-file.ts --allow-remote`, run by the project owner.
5. The inventory was run again, read-only.

## Before

All eight objects from the six branch migrations were already present and matched the migration files (columns, constraints, indexes, row-level security, policies, triggers):

- `playthrough_phase_log`
- `playthrough_phase_timer_adjustments`
- `playthrough_action_choice_history`
- `playthrough_report_segments_fired`
- `playthrough_reference_settings`
- `playthrough_sorting_answers`
- `playthrough_prep_checks`
- `playthrough_delivered_letters_view`

`playthroughs` had all 20 columns, including the 12 added by `20260527121220_playthrough_play_mode.sql`. Active runs: 1, and the unique index on the active run existed.

Rows: `playthroughs` 4, `playthrough_action_choices` 3, `playthrough_phase_log` 7. The other playthrough tables above were empty.

| Function | Body matches migration | Settings aligned |
| --- | --- | --- |
| `advance_phase(uuid, phase)` | yes (comments differ) | no |
| `cascade_action_change(uuid, uuid, uuid)` | yes | no |
| `playthroughs_validate_ending_document()` | yes | no |
| `pause_playthrough(uuid)` | yes | yes |
| `resume_playthrough(uuid)` | yes | yes |
| `get_server_epoch_seconds()` | yes | yes |

## Decision

| File | Action | Reason |
| --- | --- | --- |
| `20260527121220_playthrough_play_mode.sql` | skipped | every object present and matching |
| `20260527185748_advance_phase_rpc.sql` | skipped | function present, same code |
| `20260528014443_pause_resume_rpc.sql` | skipped | functions present and aligned |
| `20260529231932_action_cascade.sql` | skipped | function present, identical |
| `20260812011519_playthrough_sorting_answers.sql` | skipped | table present and matching |
| `20260812011520_playthrough_prep_checks.sql` | skipped | table present and matching |
| `20261225081505_playthrough_access_alignment.sql` | **applied** | brings the function and view settings in line with the rest of the schema |

The applied file changes no tables, rows or function bodies.

## Backup

Taken before the apply, data only, kept outside the repository under the owner's home folder: `~/mail-show-backups/playthroughs-20261225-011855.sql`.

Tables and rows: `playthroughs` 4, `playthrough_action_choices` 3, `playthrough_phase_log` 7.

## After

- All eight objects present.
- All six functions carry the settings the alignment migration states: a fixed search path, invoker security, and the same execute grants as the rest of the schema. Signed-in members and the service role can execute all six.
- `playthrough_delivered_letters_view` has `security_invoker=true`.
- `playthroughs` still has 20 columns; active runs: 1.
- Row counts unchanged: 4, 3, 7.
- The live site answered a signed-out request to `/playthroughs` with a redirect to `/sign-in`, as expected (checked before the apply; the apply changes nothing that request touches).

## Rules that follow from this

- `20261225081505_playthrough_access_alignment.sql` must be applied again after any re-run of `20260527121220_playthrough_play_mode.sql` or `20260528014443_pause_resume_rpc.sql`. The first recreates the delivered-letters view and the second recreates three functions, both with their original settings.
- The migration history table in the deployed database does not line up with the repo's file versions (83 entries; some playthrough migrations are recorded under other version numbers, some have no entry). Do not use `supabase db push` there. Apply single files with `scripts/apply-migration-file.ts`.

## Notes

- The deployed database has two objects that no repo migration creates: `playthrough_slot_state` and `inspection_letters.status`. Neither is touched by this work.
- The `icon_type` enum differs between the deployed database (`lucide`, `svg`, `emoji`, `tabler`), the repo migrations (`lucide`, `svg`, `emoji`) and `src/lib/db/enums.ts` (which also lists `animal`). Tracked in issue #152.
- This inventory covered the playthrough objects and what they depend on directly, not a full comparison of the deployed database with the repo.
