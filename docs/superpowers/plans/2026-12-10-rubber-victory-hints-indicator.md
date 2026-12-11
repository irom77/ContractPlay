# Rubber victory and hint status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Celebrate a solo or online rubber win with a brief overlay naming the winning partnership and show a compact `HINTS` badge beside occupied player names while hints are active.

**Architecture:** Use the existing rubber summary and partnership names for the overlay in both table views; keep the scorecard visible underneath and dismiss the overlay after a short animation. Extend each `TableView` seat label with an accessible, visually quiet badge when the persisted hints toggle is on.

**Tech Stack:** React, TypeScript, CSS, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-10-rubber-victory-hints-indicator-design.md`

## Global Constraints

- Keep `packages/core` platform-neutral and unchanged.
- Use the existing hint toggle and rubber summary data.
- Respect reduced-motion preferences for the victory animation.
- Add focused UI coverage and update `CHANGES.md`; `TODO.md` does not change.

## Review Focus

- No rubber winner: no victory overlay. Cover with the current non-winning rubber result state.
- A winning side has two player names: both names appear in the overlay. Cover with solo and online rubber-won previews.
- Hints off/on: badge is absent when off and present when on, without changing the switch. Cover in solo and online UI tests.
- Reduced motion enabled: the overlay remains readable and does not depend on motion to communicate the win. Cover in CSS review and UI semantics.

---

### Task 1: Add the solo rubber victory overlay

**Files:**
- Modify: `apps/client/src/App.tsx`
- Modify: `apps/client/src/styles.css`
- Test: `apps/client/src/App.test.tsx`
- Test: `apps/client/src/mocks/Previews.test.tsx`

**Interfaces:**
- Consumes: existing `rubberSummary`, `sideNames`, and solo result rendering.
- Produces: a labeled victory overlay for a completed winning rubber, shown briefly above the scorecard.

- [x] **Step 1: Write focused coverage** asserting that the solo rubber-won preview names both members of the winning partnership in the overlay, and that a non-winning rubber result has no such overlay.
- [x] **Step 2: Implement the overlay** in the solo result view, using the winning partnership names and a short entrance/exit animation; keep the scorecard underneath and make the message accessible without animation.
- [x] **Step 3: Add reduced-motion styling** so the message appears without animated motion when the user prefers reduced motion.
- [x] **Step 4: Update preview expectation** to verify the overlay in `solo-rubber-won`.

### Task 2: Add the compact hints badge and notes

**Files:**
- Modify: `apps/client/src/App.tsx`
- Modify: `apps/client/src/styles.css`
- Modify: `apps/client/src/App.test.tsx`
- Modify: `CHANGES.md`

**Interfaces:**
- Consumes: existing `hintsOn` state and `TableView`'s `seatLabel` hook.
- Produces: a small labeled `HINTS` badge beside each solo player name while hints are enabled.

- [x] **Step 1: Write focused coverage** asserting that the badge appears beside player labels while hints are on and disappears when the switch turns them off.
- [x] **Step 2: Render the badge** from the solo seat-label hook, with accessible text and a compact style that does not alter the hint toggle.
- [x] **Step 3: Record both user-facing changes** in `CHANGES.md`.

## Completion check

- [x] Run focused UI tests and the full workspace suite; typecheck passes.
- [x] Review the solo and online views, accessibility semantics, reduced-motion behavior, and change notes.
- [x] Refresh `docs/screenshots/hints.png` if the hints example visibly changes with the name badge.

Verification note: `pnpm typecheck`, `pnpm lint`, `pnpm web:verify`, and `pnpm test` passed. The hints screenshot was refreshed at 960×600 with device scale 2; focused solo and online preview assertions cover the indicators.
