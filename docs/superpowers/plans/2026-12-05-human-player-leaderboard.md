# Human Player Leaderboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add a public individual leaderboard based on authenticated online rubber results, reachable from the main game menu and lobby, with a rating model that can later accept duplicate-session outcomes.

**Architecture:** Keep rating math pure in the server package and persist authoritative session evidence plus versioned rating snapshots in D1. Capture rubber results from completed-hand participation evidence and actual Durable Object hand transitions, resolving signed-in player IDs server-side; enqueue evidence atomically with table state before D1 I/O, then apply sessions under a D1 writer lease in chronological order. Expose only public names and aggregate rating data. Add a distinct human leaderboard route and page while retaining the existing bot leaderboard route.

**Tech Stack:** TypeScript, React, Cloudflare Workers and Durable Objects, D1/SQLite, Vitest.

**Spec:** [`docs/superpowers/specs/2026-12-05-human-player-leaderboard-design.md`](../../specs/2026-12-05-human-player-leaderboard-design.md)

## Global Constraints

- Keep `packages/core` platform-neutral: no UI, browser, native-host, or database imports.
- The server derives all participants and outcomes from authenticated table state; client submissions cannot create rating evidence.
- Do not expose emails, account IDs, player IDs, session IDs, hands, or hand-level results from the public leaderboard.
- Eligible signed-in players are included automatically under their display name; there is no opt-out in this version.
- Start history when authoritative recording ships; do not infer ratings from private client-uploaded hand history.
- Rubber wins are the first rated format. Abandoned or invalidated rubbers, solo play, imported hands, and bot-only play do not count.
- A completed rubber contributes one result. Keep the result format field extensible for future duplicate sessions; do not implement duplicate capture in this plan.
- Update `TODO.md` when roadmap status changes and add the shipped behavior to `CHANGES.md`.
- Use workspace-defined commands; do not invent test commands.

## Review Focus

- A Durable Object retries after persisting a winning state: result insertion must be idempotent by stable rubber ID.
- A hand in the winning rubber is invalidated before the table advances: it must not create a rating result.
- Guest player IDs are linked to an account: results must resolve to the stable account player identity without creating duplicate leaderboard entries.
- A player changes sides during a rubber: omit that player's result for this rubber rather than credit both sides.
- A participant leaves and is replaced before the rubber ends: retain the earlier participant's side from their rubber hands, not only the seats occupied at completion.
- A hand is canceled or abandoned before completion: do not include that hand's seat occupants; merge its participant evidence only after a completed or passed-out hand.
- A human confirms the next deal before all humans are ready: retain the invalidation window until the next hand actually starts.
- D1 writes can fail or arrive out of order across tables: retain each pending session independently, serialize rating history changes, and recompute the affected chronological suffix.
- Admin deletion while a rating result is pending: delete the table and lobby entry while keeping the durable rating retry queue and alarm.
- A table already in a rubber when the feature deploys: do not rate that partial rubber because earlier participant evidence is missing.
- No results exist or the endpoint fails: the page must show a useful empty or unavailable state without breaking lobby navigation.

---

### Task 1: Pure individual session rating model

**Files:**
- Create: `apps/server/src/player-ratings.ts`
- Create: `apps/server/src/player-ratings.test.ts`

**Interfaces:**
- Define `PlayerSessionOutcome` as `{ playerId: string; sessionId: string; format: "rubber" | "duplicate"; side: "NS" | "EW"; outcome: 0 | 0.5 | 1; completedAt: number }`.
- Export `updatePlayerRatings(ratings: ReadonlyMap<string, PlayerRating>, outcomes: readonly PlayerSessionOutcome[]): readonly PlayerRatingSnapshot[]`. It updates all players from the same pre-session ratings and returns deterministic snapshots.
- `PlayerRating` contains `rating`, `deviation`, `volatility`, `sessionsPlayed`, `rubberSessions`, and `duplicateSessions`; `PlayerRatingSnapshot` adds `playerId`, `ratedAt`, `algorithmVersion`, and `eligible`.
- Use Glicko-2 constants and update math from the bot rating implementation as reference, but keep player eligibility and session counts separate from bot benchmark types.
- A rubber session gives each eligible player on the winning side outcome `1`, each eligible player on the other side `0`; no winning side is a tie only for a valid completed format result.

- [x] **Step 1: Write tests for session outcome validation and rating updates**

Cover invalid values, repeat player IDs, one session's winners/losers, symmetric updates against equal prior ratings, ties, new-player uncertainty, stable ordering, and the ranked/provisional eligibility threshold. Fix the player threshold at 20 completed sessions and deviation below 100 for this version; expose these constants next to the algorithm version.

- [x] **Step 2: Run the focused test to verify it fails**

Run: `pnpm --filter @contractplay/server test -- player-ratings.test.ts`
Expected: FAIL because the model module and exported functions do not exist.

- [x] **Step 3: Implement the pure model in `apps/server/src/player-ratings.ts`**

Use Glicko-2 with version `glicko-2-v1`; process one completed session as one rating period. Each player is compared with the mean pre-period rating and variance of the opposing side's eligible human players. A player who appears on both sides in a session is omitted from that session. Rating samples count completed sessions, not hands.

- [x] **Step 4: Run the focused test to verify it passes**

Run: `pnpm --filter @contractplay/server test -- player-ratings.test.ts`
Expected: PASS.

- [x] **Step 5: Commit the model**

```bash
git add apps/server/src/player-ratings.ts apps/server/src/player-ratings.test.ts
git commit -m "feat: add human player rating model"
```

### Task 2: Persist results, ratings, and public leaderboard query

**Files:**
- Create: `apps/server/migrations/0012_human_player_ratings.sql`
- Create: `apps/server/src/player-rating-store.ts`
- Create: `apps/server/src/player-rating-store.test.ts`
- Modify: `apps/server/src/index.ts`
- Create: `apps/server/src/player-rating-routes.test.ts`

**Interfaces:**
- `PlayerRatingStore.recordResult(result)` inserts immutable, validated session evidence idempotently and writes updated rating snapshots in the same D1 batch; a conflicting repeat for the same session returns conflict.
- `PlayerRatingStore.listLeaderboard(limit)` returns display name, rating, deviation, eligibility, completed session count, and per-format session counts; it never returns player/account/session IDs.
- Public route: `GET /api/players/leaderboard`, bounded to 100 rows. It is same-origin and unauthenticated for reading, consistent with the public bot leaderboard; it returns no-store JSON.
- Provide an internal server-side method for Durable Objects to record results through the D1 store; do not add a public POST endpoint.

- [x] **Step 1: Write store and route tests**

Assert idempotent insert, conflicting duplicate rejection, account identity resolution, public-name lookup at read time, sorted eligible/provisional results, private-column omission, bounded limits, same-origin rejection, and empty results.

- [x] **Step 2: Run focused server tests and confirm failure**

Run: `pnpm --filter @contractplay/server test -- player-rating-store.test.ts`
Expected: FAIL because the store and migration-backed tables do not exist.

- [x] **Step 3: Add migration `0012_human_player_ratings.sql`**

Create immutable result rows keyed by stable session ID and versioned rating snapshot/history tables. Include format, completion time, authenticated participants grouped by side, normalized outcome, algorithm version, and sample count. Add indexes for latest ratings and result history. Do not copy hand records or emails into these tables.

- [x] **Step 4: Implement D1 storage and public GET route**

Resolve stored primary and linked guest player IDs to the same account-backed leaderboard identity; at read time join the current account display name. Keep the public projection to the exact allowlisted fields above. Wire the route through the Worker's existing router and origin guard.

- [x] **Step 5: Run focused tests to verify they pass**

Run: `pnpm --filter @contractplay/server test -- player-rating-store.test.ts`
Expected: PASS.

- [x] **Step 6: Commit persistence and route**

```bash
git add apps/server/migrations/0012_human_player_ratings.sql apps/server/src/player-rating-store.ts apps/server/src/player-rating-store.test.ts apps/server/src/index.ts apps/server/src/player-rating-routes.test.ts
git commit -m "feat: persist human leaderboard ratings"
```

### Task 3: Capture completed authenticated rubber results

**Files:**
- Modify: `packages/table/src/state.ts`
- Modify: `packages/table/src/hand.ts`
- Modify: `packages/table/src/hand.test.ts`
- Modify: `apps/server/src/table-object.ts`
- Modify: `apps/server/src/table-object.test.ts`
- Modify: `apps/server/src/player-rating-store.ts`
- Modify: `apps/server/src/player-rating-store.test.ts`

**Interfaces:**
- A stable result key is derived from table ID and the winning rubber's final hand number, so retried events cannot create another result.
- The table state carries unique player/side participation evidence for the current rubber, recorded from human seats when each hand starts and reset when a new rubber starts.
- Participation tracking marks a rubber complete only when tracking began at its first hand; in-progress rubbers from before rollout are excluded.
- The capture path accepts only server `TableState` with `scoring === "rubber"`, a completed rubber winner, and no invalidated hand in that rubber.
- Resolve each human socket/table player through `AuthStore` identity mappings. Keep only account-linked players; exclude anonymous players and bots.

- [x] **Step 1: Add failing Durable Object tests for capture behavior**

Cover participation evidence across seat replacement, repeated winning-state processing, both side assignments, one or more anonymous/bot seats, side-switching player omission, abandoned rubber, and a rubber containing invalidated play. Assert no browser-provided values are involved.

- [x] **Step 2: Run the focused server test to confirm failure**

Run: `pnpm exec vitest run --config vitest.packages.config.ts packages/table/src/hand.test.ts`
Expected: FAIL because current-rubber participation evidence is not in table state.

Run: `pnpm --filter @contractplay/server test -- table-object.test.ts`
Expected: FAIL because rubber completion is not yet recorded in the player rating store.

- [x] **Step 3: Capture and record a winning rubber in `TableObject`**

In `packages/table`, add immutable current-rubber participation evidence and record each human player with their partnership side when a hand starts; reset it when a new rubber starts. In `TableObject`, finalize a winning rubber before a transition resets/removes it (next deal, explicit leave, or expiry), so the last hand's invalidation can still exclude it. Resolve guest IDs to account identities, omit players who appeared on both sides, and persist with a stable table/rubber idempotency key. If D1 is unavailable, retain a pending result in Durable Object storage and retry it from the alarm path without blocking broadcasts or admitting conflicting duplicate rows.

- [x] **Step 4: Run focused server tests to verify capture and retry behavior**

Run: `pnpm exec vitest run --config vitest.packages.config.ts packages/table/src/hand.test.ts`
Expected: PASS; participation evidence is immutable, deduplicated, side-aware, and reset between rubbers.

Run: `pnpm --filter @contractplay/server test -- table-object.test.ts player-rating-store.test.ts`
Expected: PASS; exactly one rating observation exists for a valid rubber and zero for excluded cases, including retries after D1 failure.

- [x] **Step 5: Commit rubber result capture**

```bash
git add packages/table/src/state.ts packages/table/src/hand.ts packages/table/src/hand.test.ts apps/server/src/table-object.ts apps/server/src/table-object.test.ts apps/server/src/player-rating-store.ts apps/server/src/player-rating-store.test.ts
git commit -m "feat: record human rubber results"
```

### Task 4: Human leaderboard page and navigation

**Files:**
- Modify: `apps/client/src/online/route.ts`
- Modify: `apps/client/src/Root.tsx`
- Create: `apps/client/src/online/PlayerLeaderboard.tsx`
- Create: `apps/client/src/online/PlayerLeaderboard.test.tsx`
- Modify: `apps/client/src/online/Lobby.tsx`
- Modify: `apps/client/src/online/Lobby.test.tsx`
- Modify: `apps/client/src/App.tsx`
- Modify: `apps/client/src/online/OnlineTable.tsx`
- Modify: `apps/client/src/online/route.test.ts`
- Modify: `apps/client/src/styles.css`

**Interfaces:**
- Add route `{ screen: "player-leaderboard" }` at `#/players`; retain `#/leaderboard` for bot benchmarks.
- Page fetches `GET /api/players/leaderboard` and renders ranked and provisional groups with rank, public display name, rating/deviation, total sessions, and rubber/duplicate counts.
- Navigation uses the existing `GameMenu` in solo and online games plus a **Human leaderboard** panel in the lobby; links appear only where the online service is available. The lobby uses two columns on wide screens: Open tables, Play, and New duplicate session on the left; Human leaderboard above Bot leaderboard on the right. The columns stack on narrow screens. Both leaderboards use the existing collapsible-panel style.

- [x] **Step 1: Add failing route, page, lobby, and menu tests**

Assert the new hash round-trips, the bot leaderboard hash stays unchanged, the page displays ranked/provisional data and loading/empty/error states, and both the lobby and game menu navigate to `#/players`.

- [x] **Step 2: Run focused client tests and confirm failure**

Run: `pnpm exec vitest run --config vitest.config.ts src/online/route.test.ts src/online/PlayerLeaderboard.test.tsx src/online/Lobby.test.tsx`
Expected: FAIL because the route, component, and navigation entries are missing.

- [x] **Step 3: Implement route, page, and navigation**

  Keep the bot leaderboard link and page intact. Add the human link to solo and online game menus, a lobby entry, and the compact human ratings panel above Bot leaderboard. Use the existing lobby panel and benchmark table styles where they fit; provide the public-history start-date explanation in the empty state.

- [x] **Step 4: Run focused client tests to verify they pass**

Run: `pnpm exec vitest run --config vitest.config.ts src/online/route.test.ts src/online/PlayerLeaderboard.test.tsx src/online/Lobby.test.tsx`
Expected: PASS.

- [x] **Step 5: Commit client UI**

```bash
git add apps/client/src/online/route.ts apps/client/src/Root.tsx apps/client/src/online/PlayerLeaderboard.tsx apps/client/src/online/PlayerLeaderboard.test.tsx apps/client/src/online/Lobby.tsx apps/client/src/online/Lobby.test.tsx apps/client/src/App.tsx apps/client/src/online/OnlineTable.tsx apps/client/src/online/route.test.ts apps/client/src/styles.css
git commit -m "feat: add human player leaderboard"
```

### Task 5: Roadmap and release notes

**Files:**
- Modify: `TODO.md`
- Modify: `CHANGES.md`
- Modify: `README.md`
- Modify: `docs/platform-delivery.md`

- [x] **Step 1: Document shipped behavior and migration requirement**

Describe the human leaderboard, that recording begins at rollout, the public display-name policy, and that duplicate human sessions are a future rating input. Add migration `0012_human_player_ratings.sql` to the deployment runbook and update roadmap status. Do not refresh table screenshots because the table itself is unchanged.

- [x] **Step 2: Run workspace verification defined by the repository**

Run: `pnpm test`, `pnpm typecheck`, and `pnpm lint`.
Expected: all commands pass before any deployment or push to `main`.

- [x] **Step 3: Commit documentation**

```bash
git add TODO.md CHANGES.md README.md docs/platform-delivery.md
git commit -m "docs: document human player leaderboard"
```
