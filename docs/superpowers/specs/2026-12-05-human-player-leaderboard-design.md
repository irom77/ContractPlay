# Human Player Leaderboard Design

## Intent

Give ContractPlay players a public, individual ranking based on competitive online play. The leaderboard is reachable from the main navigation menu and the lobby. Current human play is rubber bridge; the rating model should also accept duplicate-session results if that format becomes active for human players.

## Goals

- Rank individual account-backed players using a single rating across supported online formats.
- Update a rating once per completed session, so a long rubber does not count as many independent matches.
- Include rubber final outcomes now and duplicate field standings later, mapping each session to win, tie, or loss for each player.
- Show provisional players and participation counts, with a minimum sample before ranked eligibility.
- Include eligible signed-in players automatically under their account display names; there is no opt-out in the first version.
- Make the public page reachable from the lobby and the app's main navigation menu.

## Non-goals

- Rating solo play, bot play, imported hands, or client-uploaded history.
- Rating anonymous guests or players without a stable authenticated account identity.
- Combining bot benchmark ratings with human ratings.
- Backfilling finished sessions: the current server does not persist a complete, authoritative archive of human session participants and outcomes.

## Constraints and current state

- `apps/client/src/online/route.ts` already defines `#/leaderboard` for bot benchmarks; the human page needs a distinct route.
- `apps/client/src/online/Lobby.tsx` has a collapsible Bot leaderboard panel and a public link to the full bot page.
- The account-gated online lobby uses signed-in account player IDs. `accounts` and `account_player_identities` provide stable identities and current display names.
- Human table state tracks the players at each hand, rubber score, and table seats, but completed rubber/session outcomes are not stored in a durable competitive archive. Account hand-history uploads are personal review data and cannot be accepted as rating evidence.
- Duplicate-session scoring already calculates a table's field percentage or cross-IMPs, but its coordinator state is not a permanent player-results archive.
- Keep `packages/core` platform-neutral. Rating persistence and authenticated routes belong in `apps/server`; the page and navigation belong in `apps/client`.
- Keep public output limited to player display name, rating, rank eligibility, and aggregate participation statistics; never expose email, session IDs, hand records, or player IDs.

## Approaches

1. **Separate ladders by format.** Easy to explain, but fails the requested single ranking and would leave a mostly empty duplicate list while human play is rubber.
2. **Running win rate.** One list can cover rubber and duplicate, but ignores opposition strength, over-rewards short samples, and gives the rating little meaning.
3. **One provisional Glicko-style individual rating across sessions (recommended).** Update once per completed session from a normalized win/tie/loss outcome, against the opposing partnership or duplicate field as appropriate. This keeps one cross-format scale, accounts for uncertainty and opponent strength, and leaves the format-specific sample counts visible. Use rubber first; add duplicate session observations when human duplicate play is supported.

The chosen approach is #3. Rubber contributes one outcome when the rubber is won; abandoned or invalidated play contributes none. In duplicate sessions, a player's table result is converted to a session outcome using the final field standing. Only authenticated humans are rated, and a duplicate result counts only when both opposing sides have at least one authenticated human. Ratings use a documented and versioned algorithm. The minimum sample and eligibility threshold should follow the bot leaderboard's established pattern unless calibration during implementation shows that threshold is unsuitable for human session results.

## Data and trust boundary

Add an authoritative competitive-results record written by the server at session completion. Each result contains a stable session ID, format, completion time, participating account player IDs grouped by side/table, and the normalized outcome evidence needed to recompute ratings. The server derives participants and outcomes from table/session state and authenticated seat identities; client submissions cannot create or amend results. Persist immutable result evidence and versioned rating snapshots/history in D1. Resolve current display names at read time from account records, with a safe fallback for unavailable identities.

Public display names are included automatically for every eligible player. There is no first-version opt-out; email and account/player IDs stay private.

The rating history begins when authoritative result recording is deployed. Existing finished sessions cannot be retroactively included from current storage; the public page should say ratings start from recorded sessions. Current active tables may count only if they finish after the feature can safely capture their complete participant/outcome data.

## User experience

- Add a human leaderboard link from the existing main navigation menu and the account lobby.
- Give the human leaderboard its own route and page; label it clearly as the Human leaderboard so it cannot be confused with Bot leaderboard.
- Show ranked and provisional sections, rating, rank, uncertainty or provisional status, completed session total, and rubber/duplicate participation counts.
- Explain that one session yields one result and that only server-recorded authenticated competitive online play counts.
- Include clear loading, empty, and unavailable states. The empty state explains that ratings appear after recorded sessions complete.

## Security and privacy

- Require authenticated player identity when recording participation; derive the account mapping server-side from verified socket identity.
- Never trust a browser-provided score, player list, format, or completion claim.
- Make rating-result insertion idempotent by stable session ID and reject conflicting duplicates.
- The public endpoint returns only names and rating aggregates. It returns no email, account ID, player ID, hand-level records, or session identifiers.
- Apply same-origin request checks where appropriate and bounded pagination/row limits consistent with existing public leaderboard endpoints.

## Success criteria

- Completed rubber sessions generate at most one rating result per session, with correct individual attribution for each side.
- Abandoned, invalidated, bot-only, solo, and imported play cannot affect human ratings.
- A duplicate session can be added as a second evidence source without changing the rating scale or counting each board as a separate session.
- Signed-in users can reach the human leaderboard from both requested entry points; the page handles loading, no ratings, and server failure.
- Historical ratings are explicitly described as beginning with results recorded after rollout.

## Open implementation details

- Choose the exact Glicko-2 update cadence (single-session event periods or bounded batches) and minimum eligibility threshold, keeping the algorithm and input transform versioned.
- Capture the authoritative final rubber outcome and complete participant identities at the server transition that ends the rubber; inspect table lifecycle and cleanup behavior before choosing the exact hook.
