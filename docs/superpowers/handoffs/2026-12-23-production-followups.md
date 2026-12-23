# Handoff: production follow-ups after recovery

PR 143, PR 150 and PR 135 are merged, and production Supabase is online again. The next work is a small database migration, briefed privately in the thread prompt.

## Verified state

Checked 2026-12-23 13:01 local unless noted.

- Branch `t3/database-followups`, cut from `origin/main` at `0ce4954`. This handoff commit sits on top, unpushed. Tree clean apart from untracked `.codex/`; leave it out of commits.
- `main` at `0ce4954`: both CI jobs and the Vercel deployment passed.
- Merged: https://github.com/scout-expedition/mail-show/pull/143, https://github.com/scout-expedition/mail-show/pull/150, https://github.com/scout-expedition/mail-show/pull/135. No threads were open on any of them.
- Open PRs: only Dependabot, numbers 136 to 138, 140 to 142 and 144 to 149. Not reviewed.
- Last local runs, on PR 150's code before merge: typecheck and lint clean, 975 unit tests, 433 integration tests (1 skipped). E2E passed in CI.
- Production, about 12:59: the API answers and `/sign-in` returns 200. `20261223170000` and `20261223192723` are applied. Signed-out reads of the five repository views return nothing; a simulated `authenticated` role reads all of them. No real browser sign-in was tested.
- No dev servers or background tasks. The mail-show local stack is stopped; its data volume remains. Docker is running with another project's `digital-ticket` containers. Leave those alone.
- Next step: the migration described in the thread prompt.

## Read first

`docs/plans/active/project-audit-roadmap.md` has the findings and phases. This file is only the delta.

## Ground truth

- `src/lib/auth/site-origin.ts` picks the origin for auth email links: `SITE_URL`, then Vercel's system variables, then the request host in development only. Corey confirmed the Vercel setting on 2026-12-23.
- Table policies test `auth.role() = 'authenticated'`, which reads the JWT claim. `set local role authenticated` alone returns zero rows; also set `request.jwt.claims`.
- Production contains objects from the unmerged `playthrough-mode` branch that `main` does not have. A migration that touches them must tolerate their absence, or it breaks `supabase db reset` and CI.

## Not done yet

- Production dump taken 2026-12-23 before the migrations, in `~/Backups/mail-show-supabase/2026-12-23/`. It holds auth data and is on this Mac only. No restore test, no off-site copy.
- The two migrations were applied with `supabase db query --linked -f`, so `supabase_migrations.schema_migrations` does not list them.
- A real magic link has not been requested since PR 150 deployed. It should point at the production domain.
- The keep-alive workflow is disabled for inactivity. It has not prevented pausing before.
- `CLAUDE.md` says Vercel PR previews are disabled and names another team; PR previews do build, under `scouts-projects`.

## Decisions (Corey, 2026-12-23)

- Hosting plan for production: decide later.
- Merged PR 143, PR 150 and PR 135; approved the dump and those two production migrations only. Any other production change needs a new approval.

## Things that will bite

- The repository is public. Do not describe unfixed security problems in commits, issues or PR text.
- Run `supabase db dump` calls one at a time. In parallel they reset each other's temporary login, fail with SQLSTATE 28P01 and trip the pooler's lockout.
- This worktree is linked to production, so `supabase db query --linked` and `supabase db push` act on it. Use `--local` for tests.
- Agents may not read `.env.test.local`. Export `SUPABASE_TEST_URL`, `SUPABASE_TEST_ANON_KEY` and `SUPABASE_TEST_SERVICE_KEY` from `supabase status -o json`; the test scripts prefer exported values.
- Docker Desktop may wait on a macOS admin password prompt when it starts.
