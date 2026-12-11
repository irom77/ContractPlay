# MiniBridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add MiniBridge as a selectable game mode in solo and multiplayer tables, reusing the existing card play and scoring.

**Architecture:** Extend the shared core state with a mode, automatic declarer selection from public HCP totals, and a validated declarer contract-choice phase. Carry a separate mode field through solo setup and online table protocol/state; keep existing bidding style for auctions. The client and table bots choose MiniBridge contracts through the core action API.

**Tech Stack:** TypeScript, React, Vitest, pnpm workspaces, existing Cloudflare table protocol.

**Spec:** `docs/superpowers/specs/2026-12-06-minibridge-design.md`

## Global Constraints

- `packages/core` remains platform-neutral.
- Existing auction games remain the default when stored mode is missing.
- HCP are calculated and shown automatically; players do not announce them.
- In MiniBridge, NS declares on a partnership HCP tie; declarer ties resolve in dealer order.
- Only declarer chooses a contract, after dummy becomes visible; defenders' cards remain hidden.
- Preserve existing auction `TableStyle` and benchmark/duplicate-session paths.

## Review Focus

- Equal partnership HCP: NS declares; test in core.
- Equal HCP within declaring partnership: dealer-order tie break; test in core.
- Invalid MiniBridge contract choice or wrong actor: rejected without mutating state; test in core.
- Online view reveals HCP but not hidden hands before and after declarer selection; test protocol/table view.
- Old setup/table data without a mode stays auction; test setup loading and table defaults.

---

## Files and responsibilities

- `packages/core/src/history.ts`, `game.ts`: mode, phase transitions, HCP-derived declarer, contract-choice action and history replay.
- `packages/core/src/game.test.ts`: core MiniBridge rule and immutable transition tests.
- `packages/bots/src/index.ts` and bot tests: select MiniBridge contracts from declarer's hand and dummy using the design policy.
- `packages/protocol/src/index.ts`: shared game/table mode types and typed online action parsing.
- `packages/table/src/state.ts`, `hand.ts`, `view.ts`: persist mode per table, start games in that mode, run bots and publish public point totals/visibility.
- `packages/table/src/*.test.ts`: table creation, actions, bot turns, hidden-hand projection.
- `apps/client/src/soloSetup.ts`, `App.tsx`, `online/Lobby.tsx`, `online/connection.ts`, `online/OnlineTable.tsx`: select/persist mode and render MiniBridge contract choice and HCP display.
- Focused client tests for selection, contract choice, and public totals.
- `README.md`, `TODO.md`, `CHANGES.md`: user-facing behavior, roadmap, and release note.

### Task 1: Core MiniBridge state and rules

**Interfaces:** `GameMode = "auction" | "minibridge"`; `GameState.mode?` for backward-compatible old states; phases include `contract-choice`; action includes `{ type: "chooseContract", seat, level, strain }`. `createGameState` accepts optional `mode`.

- [ ] Add core tests: MiniBridge automatically sets declaring side/declarer and public per-seat HCP; NS wins a 20:20 tie; dealer order resolves equal HCP within the declaring side; only declarer can choose a contract; legal choice sets contract and opening leader; invalid choices fail immutably; history rewind/replay reconstructs the choice.
- [ ] Run the focused core test with the workspace Vitest command.
- [ ] Implement the minimal shared mode, phases, HCP/declarer calculation, choice validation, and history replay behavior.
- [ ] Re-run focused core tests and existing core package tests.

### Task 2: MiniBridge bot decision

**Interfaces:** Bot chooses a typed `chooseContract` action using only declarer's hand and visible dummy. Policy: prefer an eight-card major fit, then minor fit, otherwise no-trump; game level at 25+ partnership HCP (4M/5m/3NT), otherwise one-level part-score.

- [ ] Add bot tests for fit preference, no-trump fallback, game threshold, and no use of defenders' hands.
- [ ] Run focused bot tests.
- [ ] Implement a deterministic contract chooser and wire solo/table bot action selection for `contract-choice`.
- [ ] Re-run bot tests and table bot-turn tests.

### Task 3: Online mode and public projection

**Interfaces:** `TableMode = "auction" | "minibridge"`; table creation input and `TableSummary` carry mode independently of `TableStyle`; old table state defaults to auction. `PublicGame` includes mode and computed HCP totals. Existing hidden-hand projection remains in force; during `contract-choice`, dummy is visible only to declarer-side viewers.

- [ ] Add protocol tests for parsing the contract-choice action and rejecting malformed strain/level/seat values.
- [ ] Add table tests for mode default, dealing in the selected mode, authorized declarer choice, HCP visibility, dummy visibility, and hidden defender hands.
- [ ] Run focused protocol/table tests.
- [ ] Thread mode through table creation, persistence, lobby summaries, game start, action routing, and bot wake/choice logic.
- [ ] Re-run the focused protocol/table tests and relevant existing online table tests.

### Task 4: Solo and multiplayer lobby/UI

- [ ] Add UI tests proving the solo mode selection persists and opens a MiniBridge deal; test contract controls are offered only to declarer and dispatch the selected strain/level.
- [ ] Add lobby/online table tests proving a multiplayer table can be created as MiniBridge and reports that mode to seated clients.
- [ ] Run focused client tests.
- [ ] Add a MiniBridge game-mode selector to the solo Play setup and multiplayer table creation; leave duplicate sessions on auction mode.
- [ ] Render HCP totals in seat/status UI, expose dummy to declarer during contract choice, and render declarer's strain/level selector through the typed core action.
- [ ] Re-run focused client tests and preview coverage; add a MiniBridge preview only if needed to exercise a new visible state.

### Task 5: Docs and full verification

- [ ] Update README status and usage, TODO focus, and CHANGES with shipped solo/online MiniBridge behavior.
- [ ] Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm web:verify` before claiming completion or pushing to `main`.
- [ ] Refresh README screenshots only if the existing bidding, play, or hints screens visibly change.
- [ ] Review `git diff`, commit finished work to `main`, and push as required by `AGENTS.md` after checks pass.

### Feedback follow-up: remove contract prompts and alternate MiniBridge dealers

- Automatically apply the existing deterministic MiniBridge contract policy on solo and online deals so no player is asked to choose a contract; keep the validated core action and history entry.
- Alternate the solo MiniBridge single-deal dealer between N-S and E-W each hand, starting from the configured dealer. Keep the human's selected seat fixed, and let the human play the declaring partnership's cards when that side is theirs. A dealer setting explicitly changed during a hand applies to the next deal.
- Keep imported/replayed dealer values and rubber dealer rotation intact.
- Regression coverage: solo MiniBridge starts in play, online MiniBridge starts with a contract, and solo MiniBridge single-deal play alternates North to East to North.

### Online HCP rotation follow-up

- For fresh online MiniBridge hands with exactly one human in each partnership, alternate the strictly stronger HCP partnership by hand number (North-South on hand 1, East-West on hand 2). This ensures a human controls the declaring side on every hand; tied deals are reshuffled. Other table compositions and replay or duplicate-session boards keep their existing deal source.
- Implementation plan: [`2026-12-08-online-minibridge-hcp-rotation.md`](2026-12-08-online-minibridge-hcp-rotation.md).

- [x] Save MiniBridge hands with a dedicated flag and export `[MiniBridge "Yes"]` independently of invalidation. Rebuild the contract choice for online history.
