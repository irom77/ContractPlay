# Hand Invalidation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Allow solo players or unanimous online human participants to invalidate a completed hand, excluding it from rubber scoring while preserving review and recording the decision in PBN.

**Architecture:** Store invalidation and the online voter set with the completed hand/table state. Rubber summaries ignore invalidated hands. Solo saved-hand metadata and PBN tags preserve the flag; online votes are validated by the table reducer and exposed through the existing table view/protocol.

**Tech Stack:** TypeScript, React, Vitest, workspace packages `core`, `protocol`, `table`, `persistence`, `pbn`, and `client`.

**Spec:** `docs/superpowers/specs/2026-11-28-hand-invalidation.md`

## Global Constraints

- Keep `packages/core` platform-neutral.
- Keep game transitions immutable and validate online actions in the table layer.
- Preserve the post-hand review flow and next-hand readiness behavior.
- Maintain compatibility for saved records and PBN files without invalidation metadata.

## Review Focus

- A non-participant, spectator, bot, duplicate vote, or vote during an active hand cannot invalidate the hand.
- Disconnect/reconnect retains votes and invalidation status through authoritative table state.
- An invalidated first or later rubber hand contributes no points or vulnerability and does not erase review entries.
- PBN metadata absent, false, or imported as `[Invalidated "Yes"]` has the intended validity and round-trip behavior.
- Existing result boxes continue to show revealed hands and bidding explanations after completion.

### Task 1: Rubber scoring validity

**Files:** `packages/core/src/rubber.ts`, `packages/core/src/rubber.test.ts`

- [x] Add an optional invalidated marker to `RubberHand` and ensure summaries skip its points while retaining the hand in the rubber record.
- [x] Test invalidation across score totals, game progress, and vulnerability; test that valid hands still score normally.

### Task 2: PBN and saved metadata

**Files:** `packages/persistence/src/index.ts`, persistence tests, `packages/pbn/src/pbn.ts`, `packages/pbn/src/pbn.test.ts`, `apps/client/src/App.tsx`, `apps/client/src/App.test.tsx`

- [x] Add and validate a boolean `invalidated` property in `PbnMetadata`.
- [x] Map the property to/from `[Invalidated "Yes"]` in PBN import/export while preserving other tags.
- [x] Ensure solo invalidation updates the saved hand metadata and its rubber hand without dropping the completed record.
- [x] Test metadata validation and PBN round-trip.

### Task 3: Online unanimous voting

**Files:** `packages/protocol/src/index.ts`, `packages/table/src/state.ts`, `packages/table/src/hand.ts`, reducer/state tests, `packages/table/src/view.ts` (or current view builder)

- [x] Capture participating human player IDs at hand completion and initialize invalidation votes.
- [x] Add a validated client vote message; only a captured human participant can vote after completion.
- [x] Mark the completed rubber hand invalidated only when every captured human has voted; keep votes/status in `TableView`.
- [x] Test unauthorized, active-hand, repeated, partial, and unanimous votes, including hands with bots.

### Task 4: Result-box action and preserved review

**Files:** `apps/client/src/online/OnlineTable.tsx`, `apps/client/src/online/SeatingPanel.tsx`, `apps/client/src/online/OnlineTable.test.tsx`, solo result component and tests

- [x] Add an **Invalidate hand** button and vote/status feedback in the result box; send the solo action or online vote as appropriate.
- [x] Keep completed hands, bidding explanations, revealed cards, and result summary mounted after votes.
- [x] Test the solo action, online vote control, unanimous status, and post-hand review content.

### Task 5: Project records and verification

**Files:** `CHANGES.md`, `TODO.md`

- [x] Record the shipped behavior in `CHANGES.md` and update roadmap status only if needed.
- [x] Run focused package tests, then the documented `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` checks before committing.
