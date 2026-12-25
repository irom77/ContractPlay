# Human Player Rating Details Implementation Plan

## 2026-12-25 update

AutoPlay reduces rating gains but not losses. Each deal tallies two weights: the ordinary one (zero after an AutoPlay choice above 5 HCP) and a loss weight that counts only sustained Hints. Session evidence stores the loss weight when it differs. The rating update uses it whenever the rating would fall, including a draw that costs rating. Evidence without it keeps its original scaling, so past ratings do not change. Public history shows the weight that was applied.

## 2026-12-12 update

Track meaningful choices at the table, including the human controlling dummy. Keep per-player totals across scored deals and write reduced weights into session evidence. Older rows default to full weight. Scale the Glicko-2 change in rating, deviation and volatility after each session. Display the weight in public history without publishing private decision logs. Explain the thresholds in both information badges.

Use account-scoped saved hands for personal replay trends. Compare consecutive valid attempts with matching cards, dealer, mode and seat. Rescore the earlier contract at the later vulnerability and report IMPs from the player’s side. Keep the shared replay archive anonymous.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let visitors expand a leaderboard player to understand Glicko-2 and inspect the public session results behind their rating.

**Architecture:** Persist a random opaque public key for each account, backfill existing accounts, and generate one when future accounts are inserted. Include it in leaderboard rows. A read-only endpoint uses that key to return up to 100 chronological rating results with opposing display names and before/after rating state; the client renders this in an accessible expandable row.

**Tech Stack:** TypeScript, React, Cloudflare Worker, D1, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-06-human-player-rating-details-design.md`

## Global Constraints

- Keep `packages/core` platform-neutral.
- Do not expose account IDs, player IDs, emails, hand records, or private profile data.
- Keep details read-only and limited to server-recorded rating facts.
- Bound a history response to 100 sessions.
- Preserve leaderboard loading and failure behavior.

## Review Focus

- Duplicate display names and renamed players: details resolve only by opaque key; test stable key resolution and never returning account identifiers.
- Players with no rating history and malformed keys: return 404 for unknown public keys; test route behavior.
- First session and subsequent sessions: derive before-state from initial rating/deviation and prior snapshot; test both.
- Multiple opponents and format/outcome mapping: include every opposing display name and the player's result; test the history projection.
- Closed/open rows and request failures: keyboard-operable single disclosure with clear loading/failure feedback; test client interaction.

## Review ledger

- Final: minor (deferred): the 700px details width can make phone users scroll the leaderboard horizontally to read the explanation.
- Final: fixed D1 bind limit — added 34 sessions with 102 distinct opponents; test failed with `too many SQL variables`, then passed with one JSON-array query parameter.
- Final: fixed conflicted opponent listing — test failed with the cross-side participant listed, then passed after applying the rating engine's same-side exclusion rule.
- Final: fixed valid unrated public key returning 200 — test failed with an empty history, then passed when the store returns not found without snapshots.
- Final: fixed public docs for the new endpoint and migration — README and deployment runbook now list migrations 0012/0013 and the history endpoint.
- Final: minor (deferred): client history loading/empty/failure states do not yet have dedicated component tests.

---

### Task 1: Public player identity and rating history projection

**Files:**
- Create: `apps/server/migrations/0013_public_player_rating_ids.sql`
- Modify: `apps/server/src/player-rating-store.ts`
- Test: `apps/server/src/player-rating-store.test.ts`

**Interfaces:**
- `PublicPlayerRating` gains `publicId: string`.
- Add `PublicPlayerRatingHistory` and `PublicPlayerRatingHistoryEntry` containing only publicId-resolved display names, format, completion time, outcome, and before/after rating and deviation.
- Add `PlayerRatingStore.getPlayerHistory(publicId: string, limit = 100)` returning the history or `undefined`.

- [x] Test migration-backed leaderboard keys, first-session initial state, prior-session before-state, outcome/opponent mapping, and bounded chronological history.
- [x] Run focused store tests; initial script syntax unexpectedly ran the workspace suite, then explicit Vitest file paths produced a valid focused run.
- [x] Add `account_public_player_ids(account_id, public_id)` with random unique public IDs, backfill existing accounts, and create IDs for later accounts with an insert trigger; make store projections join this mapping.
- [x] Implement bounded chronological history from snapshots and result evidence, including all same-session opposing display names but no private IDs.
- [x] Run the focused store test and confirm it passes.

### Task 2: Public history route

**Files:**
- Modify: `apps/server/src/index.ts`
- Modify: `apps/server/src/player-rating-routes.test.ts`

**Interfaces:**
- `GET /api/players/:publicId/history` returns `{ history: { displayName, entries } }` with no-store caching.

- [x] Test successful history, unknown key, unsupported method, cross-origin rejection, and absence of private IDs.
- [x] Run route tests; corrected response-body reuse in the new test after identifying a locked stream assertion issue.
- [x] Add route validation and call `PlayerRatingStore.getPlayerHistory`.
- [x] Run the focused route test and confirm it passes.

### Task 3: Expandable leaderboard details

**Files:**
- Modify: `apps/client/src/online/connection.ts`
- Modify: `apps/client/src/online/PlayerLeaderboard.tsx`
- Modify: `apps/client/src/online/PlayerLeaderboard.test.tsx`

**Interfaces:**
- Add typed `PlayerRatingHistory` and `getPlayerRatingHistory(baseUrl, publicId)` client API.
- Each player row toggles one inline detail disclosure; expanding loads that player's history.

- [x] Test opening by keyboard, rating explanation, history fields and outcomes, and one-open-row behavior.
- [x] Run the client focused test and observe the expected missing-button failure before implementation.
- [x] Implement an accessible disclosure and Glicko-2, RD, provisional, and one-session-per-period explanation with date, format, opponent names, outcome, and before/after rating ± RD.
- [x] Run the focused client test and confirm it passes.

### Task 4: Project documentation

**Files:**
- Modify: `TODO.md`
- Modify: `CHANGES.md`

- [x] Mark the human rating detail/history capability complete and add its user-facing change note.

### Task 5: Verification

- [x] Run `pnpm --filter @contractplay/server test` (22 files, 228 tests), `pnpm exec vitest run apps/client/src/online/PlayerLeaderboard.test.tsx --maxWorkers 1` (4 tests), `pnpm typecheck`, and `pnpm lint`.
- [x] Review the diff for private identifiers and migration consistency.
