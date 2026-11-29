# Settings Menu Implementation Plan

> Replay-frequency controls described below were superseded on 2026-11-29. Deal replay cadence is fixed at one in four; migration `0008_replay_rotation.sql` rotates eligible deals by least-recently-replayed time.

> **For agentic workers:** Implement inline in this session. Work task by task and follow TDD for behavior changes.

**Goal:** Put table preferences in a Settings panel and let users choose remembered replay cadence and bidding history order in solo and online play.

**Architecture:** Add shared browser-storage helpers for replay frequency, with values `2 | 3 | 4 | 0` (0 means never), and bidding history order (`newest | chronological`). Solo reads replay frequency before requesting an archive replay; online sends it with each deal request and the server uses that requester's value when choosing a replay. Both table menus open a Settings panel containing card layout, call confirmation, replay frequency, and bidding history order. The shared table view renders calls according to the saved order.

**Tech Stack:** TypeScript, React, pnpm workspace, Vitest, Cloudflare Durable Objects.

**Spec:** `docs/superpowers/specs/2026-11-28-settings-menu-design.md`

## Global Constraints

- Keep `packages/core` platform-neutral.
- Preserve the current replay frequency by default for existing users.
- Persist the replay frequency in browser storage.
- Online replay selection happens server-side when a deal request starts a hand; validate the request value and pass it through the protocol boundary.
- Keep the same settings list for admins and regular players.
- Bidding history order defaults to newest first; chronological puts the earliest call nearest the player's name.

## Review Focus

1. Invalid or absent saved frequency: use 1 in 2 and do not break dealing. Test helper fallback and protocol legacy default.
2. “Never” frequency: make no archive request in solo and never pick online replays. Test both selectors.
3. Online client sends the saved value and server uses that request's value. Test protocol parsing and table object dispatch.
4. Settings persistence when storage throws: render/use defaults without crashing. Test helper safely reads and writes.
5. Benchmark/duplicate-session tables: remain excluded from normal replay behavior. Test existing session and benchmark checks remain green.
6. Bidding history order: both choices preserve the complete auction and call explanation indexes; test displayed order and persistence fallback.

---

### Task 1: Replay frequency preference and protocol behavior

**Files:**
- Create: `apps/client/src/table/replayFrequency.ts`
- Modify: `packages/protocol/src/index.ts`, `packages/protocol/src/index.test.ts`
- Modify: `packages/table/src/hand.ts`, `packages/table/src/hand.test.ts`
- Modify: `apps/server/src/table-object.ts`, `apps/server/src/table-object.test.ts`
- Test: `apps/client/src/table/replayFrequency.test.ts`

**Interfaces:**
- Produce `ReplayFrequency = 0 | 2 | 3 | 4`, `loadReplayFrequency(storage): ReplayFrequency`, `saveReplayFrequency(storage, value): void`, and `replayFrequencyLabel(value): string` in the client helper. Storage key: `contractplay.replayFrequency`; default `2`; invalid, missing, or throwing storage falls back to `2`.
- Extend protocol `deal` with optional `replayFrequency?: ReplayFrequency`; parse only `0, 2, 3, 4`, while an absent value remains a valid legacy deal request.
- Change `isReplayHand(state, frequency = 2)` to true only outside duplicate sessions, when frequency > 0, and `(state.handNumber + 1) % frequency === 0`.
- In `TableObject.dispatch`, derive a request's frequency (`2` if absent), and call `pickReplay` only when `isReplayHand(state, frequency)` is true.

- [x] Write failing tests for saved frequency round-trip/default/invalid storage, allowed and rejected protocol values, cadence 2/3/4/never, and server request-specific replay selection.
- [x] Run the focused protocol and table tests; new cases failed on unsupported frequencies, then passed after implementation.
- [x] Implement the helper, protocol validation, cadence parameter, and dispatch selection.
- [x] Run focused protocol, table, and server tests; all passed.

### Task 2: Settings panel in solo and online tables

**Files:**
- Modify: `apps/client/src/App.tsx`, `apps/client/src/App.test.tsx`
- Modify: `apps/client/src/online/OnlineTable.tsx`, `apps/client/src/online/OnlineTable.test.tsx`
- Modify: `apps/client/src/table/GameMenu.tsx` only if a menu entry needs adjustment.

**Interfaces:**
- Both menus expose one `Settings` item. Solo keeps the existing broader settings panel; include cards, confirm calls, and a replay-frequency select there.
- Online opens an accessible Settings dialog/panel with cards, confirm calls, and replay-frequency controls. Remove their direct entries from the hamburger list.
- Every online deal request includes the current saved replay frequency; a frequency of `0` is sent and tells the server never to offer an archive replay.
- Solo only calls `fetchReplay` when the upcoming hand matches the chosen cadence. Keep default 2 and existing fetching/fallback behavior.

- [x] Add UI tests for the Settings entry and controls, saved preferences, solo `Never`, and online request frequency.
- [x] Implement both settings panels and wire solo/online deal requests.
- [x] Run `pnpm exec vitest run apps/client/src/App.test.tsx apps/client/src/online/OnlineTable.test.tsx`; 218 tests passed.

### Task 3: Documentation and project records

**Files:**
- Modify: `README.md`, `TODO.md`, `CHANGES.md`, `docs/superpowers/plans/2026-11-24-deal-replays.md`.

- [x] Update README and replay plan to document Settings and configurable cadence with the existing default.
- [x] Record the behavior in CHANGES and update the live replay verification note in TODO.
- [x] Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm web:verify` as required before pushing; all pass on the final tree.

### Task 4: Remembered bidding history order

**Files:**
- Create: `apps/client/src/table/biddingHistoryOrder.ts`
- Test: `apps/client/src/table/biddingHistoryOrder.test.ts`
- Modify: `apps/client/src/table/UserPreferences.tsx`, `UserPreferences.test.tsx`, `TableView.tsx`, `TableView.test.tsx`, `App.tsx`, and `online/OnlineTable.tsx`
- Modify: `README.md`, `CHANGES.md`, and this plan

**Interfaces:**
- Preference values are `"newest" | "chronological"`, stored at `contractplay.biddingHistoryOrder`; absent, invalid, or inaccessible storage defaults to `"newest"`.
- `TableView` accepts an optional `biddingHistoryOrder`, defaulting to `"newest"`; chronological renders calls in auction order.
- [x] Add failing tests for preference round-trip/fallback, Settings control, and the order of repeated calls by one seat.
- [x] Verify the tests fail before implementation, then implement persistence and shared view wiring.
- [x] Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm web:verify`; all pass.
- [x] Update user-facing docs. No screenshot refresh is needed because the prescribed bidding screenshot contains only one call beside each name and the default order is unchanged.
