# Remote playtest mode: design

Status: design approved in conversation by Corey on 2026-12-24. No implementation plan yet.

## Goal

An outside playtester plays the whole game alone on a laptop, through a secret link, without an account. Operators (signed-in team members) watch that run live in a console and can override the clock, the player's decisions, the current phase, the stats and the ending.

## Where things stand

- `main` has only a manual stub at `/playthroughs/[id]`: a form to set day and phase and pick an action per letter.
- The playable game is on the unmerged branch `playthrough-mode`. It has playable sorting and inspection phases, an end-of-day screen, an ending and final log, a per-phase countdown with pause, resume, restart and time adjustments, and realtime mirroring between signed-in users.
- The branch has no public access, no separation between player and operator, and no operator dashboard. Everything is one shared screen behind sign-in.
- Known gaps on the branch: the top-of-day screen is passed empty `items` and `actions`, so choice-driven report segments do not render; `stamp_valid` grading is unfinished in uncommitted files.

## Decisions

| Topic | Decision |
| --- | --- |
| Player | One remote tester per run, on a laptop or desktop. Smaller screens get a "use a computer" notice. |
| Link | One secret link per run. The operator creates, copies and revokes it. Reopening the link resumes the same run. |
| Player sees | The play screens and the countdown clock. No impact stats, no sorting accuracy, no final log. |
| Player cannot | Go back to earlier phases or change a decision in an earlier phase. Only operators can. |
| End of day (player) | "Day N complete", then the end-of-day sign-off, then continue. Results are operator-only. |
| Ending (player) | The rendered ending text only. |
| Time up | A per-run operator setting, `auto` or `manual` (below). |
| Stat edits | Logged adjustments on top of the tally from choices, plus an optional forced ending. |
| Console scope | One run at a time, in depth. No multi-run grid. |

## Access model

A public route `/play/[token]`, exempted from the sign-in redirect in `src/proxy.ts`.

- The token is random (32 bytes, URL-safe). The database stores only its SHA-256 hash, in `playthroughs.player_token_hash`. Revoking clears the hash; creating a new link replaces it.
- Every player request resolves the token to one run on the server, then reads and writes through the service-role client, scoped to that run id. There is no anonymous database access and no RLS change. The player's browser never holds a Supabase session.
- The player can call six server actions and nothing else: start the run, file a sorting letter, choose an inspection action, tick a prep check, advance to the next phase, and finish the run. The branch has no ending phase: the last day's end-of-day screen calls a separate `endPlaythrough`, so "finish the run" is its own player action. It returns the ending text only.
- The service-role client bypasses RLS, so each player action carries the whole authorization check itself. Each one takes the token, resolves the run, and rejects the call unless all of these hold:
  - the run is started, not locked and not ended;
  - the run's cursor is in the phase the action belongs to;
  - every content id in the request (letter, action, sorting letter, prep check) is delivered to this run in the current day and phase;
  - a submitted action belongs to the submitted letter.

  The branch's existing actions do not check the last two (`chooseAction` and `fileSortingLetter` accept any id), which is safe only under sign-in. The player actions are new functions with these checks, not the existing ones exposed publicly.
- Player pages return only what the player may see. Impact values, grades and other runs are never sent to the player's browser, rather than sent and hidden.
- Operator actions stay on the cookie-aware client under the authenticated-only RLS, as on the branch. Any operator action that needs the service-role client calls `requireUser()` first.

Rejected alternatives:

- Supabase anonymous sign-in. Every row in `auth.users` is a full member of this app, so a tester would get editor access to all content.
- RLS policies keyed on a token claim. It needs a policy on every playthrough table and view, and each one is a place to leak another run.

### Live updates

The player page has no session, so it cannot subscribe to table changes. It stays in sync two ways:

- **Push nudge.** Each link has a random secret channel name, stored in `playthroughs.player_channel` and handed to the player page by the server after the token check. Every change to the run (an operator action or a player action) sends an empty "refresh" event on that realtime broadcast channel. On receipt the player page refetches the run's state through the token-checked server. An operator's lock, message, time change, skip or reset reaches the player in well under a second.
- **Fallback poll.** The player page also polls a token-checked endpoint every five seconds for the run's state (phase, clock, lock, message), so a dropped connection cannot leave it stuck on a locked or stale screen.

The countdown itself is not synced by either: the browser ticks it locally from the server's deadline.

The channel is a nudge, not access control. The event carries no data, and all data still comes from the token-checked server. The channel name is random, not derived from the token or the run id, and revoking or replacing the link rotates it, so a revoked link holder is left on a dead channel and gets the "invalid" response on the next refetch. Someone holding the current link could send refresh events, which only makes their own page refetch.

The console is signed-in, so it keeps the branch's existing realtime sync (`use-playthrough-sync.ts`). Player actions write to the same tables, so the console sees them through that sync.

## Player screen

Built from the branch's play screens (`play-mode-shell.tsx` and the phase components), with a player mode that removes:

- operator clock controls, phase navigation, and decision editing for earlier phases;
- impact data and sorting accuracy;
- the final log, presence avatars, and any link back into the authoring app.

It adds:

- a lock overlay and an operator message banner;
- a "link revoked or invalid" page that says nothing about whether a run exists;
- the small-screen notice.

End of day shows "Day N complete" and the day's sign-off. The ending phase shows the ending text.

## Operator console

Lives at `/playthroughs/[id]`, signed-in only. It shows:

- the current day and phase, the live clock, and overtime when the clock has passed zero;
- a feed of sorting answers and inspection choices as they happen, each with its content ID;
- the impact tally, including adjustments, and the letters delivered so far;
- end-of-day results: impacts and sorting accuracy;
- the final log once the run ends.

### Inspection view

For the inspection phase the console shows each delivered letter with:

1. the letter's information (the same content the player reads);
2. every action available on it, and for each action its results: the impacts and the next letter it leads to;
3. once the player has chosen, the other actions greyed out, the chosen one marked, and the resulting next letter shown.

This is a read-only view of authored content plus the run's choices. The operator can still change or clear a choice from here, using the branch's existing cascade behaviour (changing an earlier choice wipes later progress, after a confirmation).

### Controls

| Control | Behaviour |
| --- | --- |
| Player link | Create, copy, revoke. |
| Clock | Existing: pause, resume, restart phase, add or remove time. |
| Skip forward | Jump ahead to any later day and phase. Every phase passed over is closed with the phase-close operation (below), in order, so its grading, fallback actions and log rows exist as if it had been played. |
| Reset to phase | Go back to the start of any earlier day and phase, including day 1 top of day (a full reset). This is the only way back: it deletes that phase's and all later choices, sorting answers, prep checks and fired report segments, supersedes their phase-log rows, resets `furthest_*`, and clears `ended` and the stored ending. Stat adjustments and a forced ending are kept. It asks for confirmation. The run and its link survive. |
| Review earlier phase | The branch's existing cursor-only jump to a reached phase stays for the operator's own console view. It does not move the player. |
| Lock and message | Freeze the player's screen, with an optional message. A message can also be shown without locking. |
| Stat adjustment | Add or remove a logged plus or minus on any impact variable. |
| Forced ending | Pin a specific ending for the run, or clear the pin. |
| Advance mode | `auto` or `manual`, changeable mid-run. |

## Time up

Each run has `advance_mode`.

- `auto`: when the phase clock reaches zero the phase closes. Unfiled sorting letters are graded as missed, unanswered inspection letters take their fallback action, and the player moves to the next phase. The server compares against the phase deadline, so a player who stops sending requests cannot hold the phase open: the next request from either the player or the console closes it.
- `manual`: the player's clock stays at 0:00 and the player keeps playing. The console shows overtime counting up. The phase ends when the player or the operator advances it.

In both modes the phase log records the allotted time, the actual time and the overtime, so phase lengths can be tuned later from real runs. The branch's `advance_phase` RPC already logs these.

### Phase-close operation

On the branch, closing a phase is split: the `advance_phase` RPC logs timing and applies inspection fallbacks, then a separate server action grades sorting, and that grading skips unfiled letters. Auto time-up and skip forward need one atomic operation, so this work replaces the split with a single database function that, in one transaction:

1. grades the phase's sorting answers and records every unfiled letter as missed;
2. applies fallback actions to unanswered inspection letters;
3. writes the phase-log row;
4. moves the cursor and `furthest_*`.

Manual advance, auto time-up and skip forward all call it. It is safe to call twice for the same phase: the second call does nothing.

"Review earlier phase" needs the operator's viewed phase to be separate from the run's cursor, which the branch does not have (its jump moves the shared cursor). The console keeps its viewed phase in the URL instead.

## Stat adjustments and forced ending

- New table `playthrough_variable_adjustments`: run, variable, signed amount, note, who, when. Rows are added and deleted, never edited.
- `playthrough_variables` is extended so totals are choices plus adjustments. Ending logic reads the adjusted totals.
- `playthroughs.forced_ending_id` overrides the ending logic when set. The final log marks a forced ending as forced, and lists the adjustments.

## Schema changes

On `playthroughs`: `player_token_hash`, `player_channel`, `advance_mode`, `player_locked`, `player_message`, `forced_ending_id`.

New table: `playthrough_variable_adjustments` (authenticated-only RLS, like the other playthrough tables).

Changed view: `playthrough_variables`.

Migrations use timestamp names. The dev server points at the production database, and production migrations are applied by hand, so the reading code is deployed before each migration is applied.

## Testing

- Integration: an unknown, malformed or revoked token returns the same "invalid" result; a token for one run cannot read or write another; each player action is rejected when the run is locked, ended or in a different phase, when a content id is not delivered to this run's current phase, and when an action does not belong to its letter; player payloads contain no impact or grade fields; the phase-close operation is atomic and safe to repeat; reset to phase leaves no later rows behind.
- Unit: time-up closing rules (missed letters, fallback actions), overtime calculation, adjusted totals, forced ending precedence.
- End to end: a player plays a phase through the link while an operator watches the console, changes a choice, adds time, locks and unlocks.

## Delivery order

Each step is its own pull request.

1. Merge `playthrough-mode` into `main`, including the `stamp_valid` grading and the top-of-day report segments.
2. Player link and player screen. This is the access boundary, so it gets the most careful review.
3. Operator console as a live read-only view, including the inspection view.
4. Overrides: phase-close operation, skip forward, reset to phase, lock and message, advance mode and time-up, stat adjustments, forced ending.

## Out of scope

- Phone and tablet layouts.
- Several players in one run, or a grid of concurrent runs.
- Physical letters, RFID and OSC.
- Comparing finished runs side by side.
- Player accounts, names collected from the player, or link expiry by time.

## Open points for the plan

- The console needs new shared UI (an event feed, a control panel, the inspection letter view). Component choices are confirmed with Corey at plan time.
- The `osc-mvp` branch has a different timer design and sorting-answer store; step 1 has to settle which one `main` keeps.
- Production already holds some of the branch's database objects; step 1 has to reconcile them.
