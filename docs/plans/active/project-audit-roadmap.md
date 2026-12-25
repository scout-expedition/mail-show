# Project audit and roadmap (2026-12-23)

Audited at `origin/main` c5ce90a. No product code was changed.

## Current state

The authoring tool is largely built. At the time of this audit the playable show existed only on unmerged branches, and development had stopped in August 2026. Play mode (`playthrough-mode`) was merged into `main` on 2026-12-25 in PR #154; `osc-mvp` and `content-status` are still unmerged.

| Check | Result |
| --- | --- |
| Typecheck, lint, production build | Pass locally |
| Unit tests | 875 of 875 pass; 68.3% line coverage of the measured library files |
| Integration and E2E | Not run locally (Docker is off). Passed in CI on `main` 2026-08-17 and on the Dependabot branches 2026-12-12. Four E2E tests are skipped (endings) |
| Production database host | Does not resolve (NXDOMAIN) |
| Production dependency audit | 59 advisories: 5 critical, 27 high |

### Unmerged work

| Branch | Contents | State |
| --- | --- | --- |
| `playthrough-mode` | Play shell, timers, phase advance, action cascade, endings at runtime, sorting mini-game | Merged into `main` on 2026-12-25 (PR #154), including the five formerly uncommitted files |
| `content-status` | Inspection letter status enum, dots and picker | 3 commits, never pushed |
| `osc-mvp` | OSC bridge, `/api/osc`, slot state | 8 commits; remote copy is older |
| `fix/rls` | RLS on `keep_alive` | PR #135, green, already applied to production |

All merge without textual conflicts against `main` individually. They were not test-merged with each other, and there are semantic conflicts:

- `main` renamed `is_counterfeit` to `stamp_valid` and inverted its meaning. Committed code on `playthrough-mode` (`src/lib/playthrough/sorting-grade.ts:97`) and `osc-mvp` (`src/lib/sorting/mutations.ts:406`) still reads the old column. The uncommitted `playthrough-mode` edits fix that branch. (`playthrough-mode` fix: done in the playthrough-mode merge, 2026-12-25; `osc-mvp` is unchanged.)
- `osc-mvp` resumes a timer by shifting `phase_started_at`; `playthrough-mode` accumulates `phase_total_paused_ms`. Only one can survive.
- Sorting answers would live in both `playthrough_slot_state` and `playthrough_sorting_answers`.

## Findings

### Urgent

1. **Production database is offline.** The heartbeat last succeeded 2026-08-24 and failed from 2026-08-27 with `ENOTFOUND`. A free-plan pause is the likely cause, but the dashboard must confirm it. Supabase documents a one-year restore window, so if it paused then, one-click restore ends around late August 2027. No local dump was found in the places checked, and `supabase/seed.sql` is nine lines.
2. **The heartbeat does not prevent this.** Outages followed successful pings in both late June and late August. GitHub has since disabled the workflow for inactivity.
3. **Admin actions have no authorization check.** In `src/app/(authed)/settings/actions.ts`, `inviteUser`, `adminUpdateUserDisplayName` and `adminUpdateUserAvatar` use the service-role client without checking the caller. `/sign-in` is public in the proxy, so an anonymous POST there may reach them. Established by reading the code, not by exploiting it.
4. **Next 16.2.3 has critical advisories**, including proxy bypasses, which matter because the proxy is the main route gate. Not every advisory applies to this app. PR #139 (16.4.5) is green and covers the critical and high Next advisories listed by the audit.
5. **Open redirects** in `signInWithPassword` (`src/app/sign-in/actions.ts`) and `src/app/auth/callback/route.ts`. `auth/confirm` already guards `next`.
6. **`reconcile_piece_group` is `SECURITY DEFINER`** with no `search_path` and no revoke from `PUBLIC`.

### Stability

- About 30 of 235 database writes discard their error (heuristic count). `clearActivePlaythrough` updates without a filter and ignores the result; `playthrough-mode` contains a fix for the resulting "Clear active" bug.
- `mergeLetters`, `addPieceToLetter`, `saveDocument` and several others perform multi-step writes outside a transaction. A failure partway leaves partial data. `mergeLetters` is not reachable from the UI.
- Pages discard query errors, so a failed load renders as empty data. There is no `error.tsx` or `global-error.tsx`.
- Realtime has no catch-up after a disconnect. Missed events stay missed until reload.
- Development uses the production database, and `db:migrate` keeps no history.

### Speed

- Both full icon libraries ship to the client in one 4.05 MB chunk (867 KB gzipped), on every page that uses an icon component. Per-route client JavaScript, excluding shared root chunks: `/cities` 889 KB, `/inspection/letters` 1,021 KB, `/graph` 1,102 KB gzipped.
- `/graph` runs 20 queries and `/inspection/letters` 15, nearly all `select("*")` on whole tables. Both first await a serial orphan sweep that the foreign key's `ON DELETE SET NULL` already makes redundant.
- `inspection/letters/actions.ts` has 96 `revalidatePath` lines, and the graph also calls `router.refresh()` after realtime changes, so one edit can reload everything more than once.
- About 25 of 52 foreign keys have no leading index (heuristic). Low priority at current data size.

### Consistency

- `workspace.tsx` is 9,538 lines and `graph-view.tsx` 5,382. The workspace redefines `PanelHeader` and `OverflowMenu`, which exist in `src/components/panel.tsx`.
- Action error contracts vary: thrown errors, `{ok}`, `{status}`, silent returns. Production Next redacts thrown messages.
- Most editors use `useInstantField`. `AutoSaveForm` remains on the days and storyline detail pages. Both `useUnsavedDialog` definitions are unused.
- No shared dialog, menu or tooltip primitive exists; several dialogs are hand-built.
- Database types are hand-written and no client uses a `Database` generic. There are 113 `as unknown as` casts outside tests.
- Unused packages: `zod`, `react-hook-form`, `@hookform/resolvers`, `@tanstack/react-table`, `drizzle-orm`, `drizzle-kit`, `@types/pg`.

## Roadmap

### Phase 0: Recover and secure

1. Point `.env.local` at the local stack and make `scripts/apply-migration.ts` refuse non-local hosts. It replays every migration, so this comes before production is back online.
2. Restore the Supabase project, take a dump stored outside Supabase, and load it into the local stack.
3. Push `content-status`, and commit and push the current `playthrough-mode` and `osc-mvp` work under new branch names, so no force push is needed.
4. Decide how production stays up: a paid plan, or a free plan with scheduled dumps and an accepted pause risk.
5. Merge PR #139 and PR #135, then the other Dependabot PRs.
6. Add `requireUser()` to every service-role action, guard both redirects with one shared helper, and lock down `reconcile_piece_group`. Add anonymous-caller tests. There is no admin role today, so any signed-in user can still invite and edit others; add a role check if that is not intended.
7. Confirm public signup is disabled on the hosted project. Its policies give any authenticated user full access.

Done when the app loads, a restore of the dump has been tested, and anonymous calls to admin actions are rejected.

### Phase 1: Land the branches

1. Adopt Supabase CLI migration history. Compare the restored schema with every migration on `main` and the branches, and record what production already has before applying anything.
2. Merge `playthrough-mode`, including its `stamp_valid` fix. (Done in the playthrough-mode merge, 2026-12-25.)
3. Merge `content-status`. Its view replacement must be checked against the `playthrough-mode` definition.
4. Rework `osc-mvp` onto the `playthrough-mode` timer and pick one store for sorting answers.

Several branch migrations predate `20260811201840`, and at least `20260529231932_action_cascade.sql` was applied to production by hand. Never rename a migration that production has. Mark it as applied in the history instead. Only unapplied migrations may get later timestamps. Each must reach production in step with its code. Done when a full playthrough runs from start to ending in one E2E test.

### Phase 2: Cheap, high-value refactors

1. Load icons on demand: render stored icons from per-icon files or a sprite, and load the picker with `next/dynamic`. Target: remove the 4 MB chunk from initial load.
2. Remove the orphan sweep from render.
3. Add `error.tsx` and `global-error.tsx`, and make page queries fail loudly.
4. Refetch on realtime resubscribe and when a tab regains visibility.
5. Generate database types and type the three clients.
6. Remove unused packages. Keep `zod` only if step 1 of Phase 3 uses it.

### Phase 3: Structural refactors

1. One server-action wrapper: authentication, input validation, checked writes, `{ok, error}` result. Convert file by file.
2. Move multi-step writes that the UI can reach into RPCs. Delete `mergeLetters` unless a merge UI is planned.
3. Split `workspace.tsx`: reuse `panel.tsx`, then extract cards and inspectors, then the action editor, then a data hook.
4. Split `graph-view.tsx`: pure layout first, with unit tests, then drag and reconnect, then menus.
5. Choose one refresh path per surface, narrow the selected columns, and load detail data on selection.
6. Adopt shared dialog, menu and tooltip primitives, and finish the instant-save conversions (issue #100, issue #102).

Phase 3 follows the branch merges because `playthrough-mode` alone touches 68 files.

### Phase 4: Finish the show

- OSC tested against real hardware and QLab
- RFID reading and tag writing, which no branch covers
- End-of-day flow, beyond what `playthrough-mode` ships
- Fallback for a network failure during a show, since the app depends on a hosted database
- Full rehearsal

## Housekeeping

- Issues that look closable: issue #14, issue #86, issue #87, issue #99, issue #105, issue #109, issue #110, issue #111. Check issue #12 and issue #13 in a browser first. Issue #84 closes when `playthrough-mode` merges.
- Plans ready to archive: `endings-result-block-tweaks`, `endings-text-mention-pills`, `endings-figma-redesign`, `morning-report-blocks-richtext-swap`, `nav-polish`, `smart-variables-tree`, `sorting-rules-polish`, `next-letter-cutover` (plan and status).
- `CLAUDE.md` is wrong about the allow-list, the publishable key variable name, the schema range and preview deployments, which GitHub records for Dependabot branches. `README.md` has similar stale setup steps.
