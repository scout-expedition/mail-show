# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## This is NOT the Next.js you know

Next 16 has breaking changes — APIs, conventions, and file structure may differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

Specifically: middleware was renamed to **proxy** — `src/proxy.ts` is the file that runs on every request and bounces unauthenticated users to `/sign-in`. Don't recreate `src/middleware.ts`.

## Commands

- `pnpm dev` — Next dev server (Turbopack, root pinned in `next.config.ts`).
- `pnpm typecheck` — `tsc --noEmit`. Run after every substantive change.
- `pnpm lint` — eslint (flat config in `eslint.config.mjs`).
- `pnpm build` — production build.
- `pnpm db:migrate` — applies every `supabase/migrations/*.sql` in lexical order against `DATABASE_URL`, then runs `supabase/seed.sql` if present. **Local databases only**: it refuses any non-local host, with no override. There is no history table and no rollback, and it replays everything from the start, so don't run it against a populated database; prefer `supabase db reset`. To apply one migration, use `pnpm tsx --env-file=.env.local scripts/apply-migration-file.ts <file.sql>`, which also refuses a non-local host unless `--allow-remote` is passed.
- `pnpm test` / `pnpm test:int` / `pnpm test:e2e` — unit / integration (server actions, DB views, RLS) / Playwright E2E. Integration + E2E need a local Supabase stack (`supabase start`). CI (`.github/workflows/ci.yml`) runs all three on every PR and on pushes to `main`. Policy + how-to: `docs/testing-protocol.md`.

### Migration naming

Older migrations use sequential prefixes `0001`–`0040`. **New migrations must use a timestamp prefix**: run `supabase migration new <name>`, which generates `<YYYYMMDDHHMMSS>_<name>.sql`. Timestamps sort lexically after the numeric files and make the prefix collisions that parallel branches used to cause structurally impossible — the Supabase CLI keys migrations by their numeric `version`, so two files sharing a prefix break `supabase db reset` / `supabase start`. The five formerly-duplicated `0034`–`0038` pairs were given timestamp prefixes for exactly this reason. Apply the full set with `supabase db reset` against the local stack.

## Architecture

### Auth + routing
- Everything user-facing lives under `src/app/(authed)/...` and renders inside `<AppShell>` (`src/components/app-shell.tsx`) — dark control-room layout with left nav and a sticky variable HUD.
- `src/proxy.ts` (Next 16's renamed middleware) refreshes Supabase session cookies and redirects unauthenticated users.
- There is no email allow-list and no admin role: anyone in Supabase `auth.users` is a full member. Server Actions that use the service-role client must call `requireUser()` (`src/lib/auth/require-user.ts`) first.

### Three Supabase clients
- `src/lib/supabase/server.ts` — cookie-aware server client; use in Server Components and Server Actions.
- `src/lib/supabase/client.ts` — browser client.
- `src/lib/supabase/middleware.ts` — request-scoped client used by `src/proxy.ts` to refresh sessions.

Pick the right one for the surface; mixing them breaks auth.

### Domain model
The schema (Postgres + RLS) is built up across `supabase/migrations/0001_init.sql` … `0012_*.sql`. The hierarchy:

```
storyline → letter group → inspection letter (variants × pieces) → action
                                                                 ↘ 9 typed impact columns
                        ↘ report group → report segment
days × 4 phases (top of day / sorting / inspection / end of day)
sorting letters (full / 1-/2-/3-lookup) → sorting rules (≤3 conditions)
physical letters → SL###### RFID payload
playthroughs → active cursor + variable HUD + per-letter action chooser
endings (madlib frameworks + variables + logic)
nations / cities / citizens (reference data)
```

### Database views generate display IDs
Don't compute these in app code — they come from views and are the truth across the UI:
- `inspection_letters_view.content_id` → `L-W2/b3` (single-letter groups hide the variant suffix; piece is omitted when 0)
- `report_segments_view.report_id` + `effective_day_id` → `R-W2/ii`, day = min(letter delivery_day_override) + 1, falling back to letter_groups.delivery_day_id + 1, and overridden by report_segments.delivery_day_override_id when set
- `sorting_letters_view.content_id` → `S2-09`
- `playthrough_variables` → 9-column impact tally + `combined_national` (excludes Epicenter by design)

Row + view types are hand-maintained in `src/lib/db/types.ts`. Enum values + display labels + the `VALID_OPERATOR_REFERENCES` matrix used by the rule UI all live in `src/lib/db/enums.ts` — that file is the single source of truth for enums.

### Key library modules
- `src/lib/ids.ts` — IL/R/S/SL formatters.
- `src/lib/rules/evaluate.ts` — pure rule evaluator (used by the Phase 3 sim).
- `src/lib/playthrough/variables.ts` — impact tally + label map.
- `src/lib/letter-groups.ts`, `src/lib/graph-overlay.ts`, `src/lib/citizen-id.ts`, `src/lib/color.ts`.

### The two big editor surfaces

**`/inspection/letters` — `LettersWorkspace`** (`src/app/(authed)/inspection/letters/workspace.tsx`)
A 6-panel horizontal slide: storylines list | storyline inspector | group info+letters | letter fields / segment | actions | report segment. Track width is `w-[600%]` (narrow) or `lg:w-[300%]` (wide — shows two panels side by side), each panel is `w-1/6`. There's no step counter: `slideOffset` is derived from the `view` enum (`list`/`group`/`main`/`actions`/`segment`) with a `-(100/6)%` step and applied via an inline `translateX`. Don't break the slide math — panel count, track width, `w-1/N`, and the `100/N` divisor must stay in lockstep. Slot 1 swaps between storyline inspector / group's parent storyline / empty state based on selection; slot 3 swaps between letter fields and segment card. URL params `?group` / `?letter` / `?actions` / `?report` deep-link.

**`/graph` — narrative graph** (`src/app/(authed)/graph/`)
React Flow (`@xyflow/react` v12) view of letter groups → next-letter actions, laid out by storyline column × day row. `graph-surface.tsx` embeds `LettersWorkspace` in `forceNarrow` controlled-selection mode for inline inspection. Drag-and-drop re-plumbing dispatches server actions in `inspection/letters/actions.ts` (`moveLetterGroupToDay`, `moveLetterToGroup`, `moveReportSegmentToDay`, `setActionNextLetter`, `batchMoveToDay`); xyflow re-renders from props after `revalidatePath`, so invalid drops snap back automatically. Phase status is tracked in `docs/plans/active/narrative-graph-plan.md`.

### Plan files
Work plans live under `docs/plans/`, split by status: open or has-followups plans live in `docs/plans/active/`; fully shipped plans with no remaining work move to `docs/plans/archive/`. Move a file when its scope closes — that's the "this is done" gesture, like merging a branch. Examples:
- `docs/plans/archive/inspection-letters-plan.md` — closed; status log of the letters workspace work.
- `docs/plans/active/narrative-graph-plan.md` — open; phases 1–6 shipped, only the per-panel save modal scoping follow-up remains.

Evergreen reference docs (testing protocol, transferable patterns, etc.) live outside `docs/plans/` — testing protocols in `docs/testing-*.md`, agent-loadable knowledge in `knowledge-base/`.

Before starting feature work in either area, read the corresponding plan first.

## Conventions

- Server Actions live next to the page that calls them (e.g. `src/app/(authed)/inspection/letters/actions.ts`). When an action mutates data that another page reads, `revalidatePath()` both routes (e.g. `/inspection/letters` and `/graph`).
- Shared confirm/discard flows go through `useConfirm()` (`src/components/confirm-dialog.tsx`) and `useUnsavedDialog()` (`src/components/unsaved-dialog.tsx`) — don't reach for native `confirm()`.
- Forms use react-hook-form + zod when validation is non-trivial, otherwise plain controlled state with the `auto-save-form` helper.

## Deployment

Hosted on Vercel under the `coreylubos-projects` team. The repo is connected to a Vercel project that deploys **only** the `main` branch — PR preview deployments are disabled via `vercel.json` (`git.deploymentEnabled: { "main": true }`). Merges to `main` build + deploy to production automatically; PRs do nothing on the Vercel side. To temporarily preview a branch, add it to `deploymentEnabled` and push, or use the Redeploy button in the Vercel dashboard.

Env vars live in the Vercel project settings (not in the repo). The proxy + Supabase clients read `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SERVICE_ROLE_KEY`. Membership is governed by Supabase `auth.users` directly (no allowlist) — invites/deletes happen at `/settings`.

Auth emails (invite, magic link, password reset) go through **Resend** SMTP — configured in the Supabase dashboard under Auth → SMTP Settings, not in code. The sender currently uses Resend's onboarding domain (`onboarding@resend.dev`); swap to a custom sending domain in a later branch. Setup checklist in `docs/plans/archive/auth-email-reset-plan.md`.
