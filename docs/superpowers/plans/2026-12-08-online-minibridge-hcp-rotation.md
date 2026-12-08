# Online MiniBridge HCP Rotation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On online MiniBridge tables with one human seated in each partnership, deal fresh hands so the HCP-stronger partnership alternates each hand, ensuring a human controls the declaring side every time.

**Architecture:** Keep the rule in `packages/table`, where online seat composition and fresh deal creation are both available. For eligible tables, repeatedly shuffle and deal until the partnership expected for this hand has strictly more HCP; the existing core MiniBridge setup then selects that partnership to declare. Use hand number parity for the target side, so reconnects and worker restarts preserve the rotation without adding state. Other table compositions and duplicate sessions keep existing deal selection.

**Tech Stack:** TypeScript, Vitest, pnpm workspaces, `@contractplay/core` table/deal APIs.

**Spec:** Existing MiniBridge design in `docs/superpowers/specs/2026-12-06-minibridge-design.md`, narrowed by this plan to online MiniBridge deals with two humans in opposite partnerships.

## Global Constraints

- `packages/core` remains platform-neutral; no UI, browser, native-host, or database imports.
- Keep game transitions immutable and validate actions in the core.
- Preserve existing replay, imported-board, and rubber dealer behavior.
- Only fresh, non-duplicate online MiniBridge deals with one human in each partnership use constrained dealing.
- A tied partnership HCP total is not a qualifying deal for either alternating target; MiniBridge's existing NS tie-break remains unchanged elsewhere.

## Review Focus

- Opposite-side humans: the HCP-stronger side alternates NS/EW, starting NS on hand 1; test several consecutive deals.
- HCP tie: reject and deal again rather than allowing core's NS tie-break to break the intended alternation; test seeded retry behavior.
- Same-side humans, one human, or bot-only tables: preserve current unconstrained dealing; test eligibility boundaries.
- Replay and duplicate-session boards: use the injected board unchanged; test both source paths.
- Existing dealer rotation: retain current dealer/vulnerability progression independent of the constrained shuffle; test together.

---

## Files and responsibilities

- `packages/table/src/hand.ts`: detect eligible online tables and select a fresh deal matching the alternating HCP target.
- `packages/table/src/hand.test.ts`: deterministic tests for target side, retries, eligibility, replay/session bypass, and dealer progression.
- `docs/superpowers/plans/2026-12-06-minibridge.md`: link the follow-up behavior to this focused plan; retain the already-completed MiniBridge implementation history.
- `TODO.md`: update multiplayer MiniBridge status when implementation ships.
- `CHANGES.md`: record the user-facing online MiniBridge rotation when implementation ships.

### Task 1: Constrained fresh deals for opposite-side human tables

**Interfaces:** Add an internal helper in `packages/table/src/hand.ts` that receives the table state, next hand number, and random source, and returns a `Deal` for the hand. Eligible means `state.mode === "minibridge"`, no duplicate `sessionId`, no injected replay/session board, and exactly two human-occupied seats with one in NS and one in EW. The target partnership is NS for odd hand numbers and EW for even hand numbers.

- [x] Add a seeded test that deals at least four consecutive eligible hands and asserts the target partnership has strictly greater summed HCP on each hand, alternating NS/EW, while MiniBridge chooses a declarer in that partnership.
- [x] Add a test where the initial shuffled deal ties HCP and the helper retries until it finds the required strict winner.
- [x] Add boundary tests for two humans on the same side, fewer/more than two humans, non-MiniBridge mode, replay board, and duplicate session; assert these keep using the current deal source and are not constrained.
- [x] Run the focused `packages/table/src/hand.test.ts` suite using the workspace test command recorded in `package.json`.
- [x] Implement eligibility detection and retry-based deal selection in `hand.ts`; preserve seeded randomness by passing the same random source through each shuffle.
- [x] Run the focused table tests and relevant existing online table tests.

### Task 2: Roadmap and release notes

- [x] Update `docs/superpowers/plans/2026-12-06-minibridge.md` follow-up section to point to this plan and state the online two-human HCP rotation rule.
- [x] Update `TODO.md` to describe online two-human MiniBridge HCP alternation accurately after implementation is complete.
- [x] Add a concise user-facing entry to `CHANGES.md` describing alternating HCP advantage and human control on each hand.
- [x] Run the workspace checks required by `AGENTS.md` before committing or pushing; pushes to `main` deploy the live site.

## Expected behavior

On hand 1, a fresh eligible deal has NS strictly ahead on HCP; hand 2 has EW strictly ahead; hand 3 has NS strictly ahead, continuing by hand number. As MiniBridge already declares for the HCP-stronger partnership, and each partnership has a human, a human controls the declaring side and its card play every hand. HCP advantage is engineered by resampling whole random deals; no cards are transferred between players after a deal is selected.
