# Responsive table implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the shared card table readable and usable on phones, tablets, laptops, and desktop screens.

**Architecture:** Retain the shared table components and tune CSS sizing and breakpoints for cards, seat labels, and the auction panel. Verify the same mock table at representative viewport sizes and refresh screenshots where their table layout changes.

**Tech Stack:** React, TypeScript, CSS, pnpm workspace.

**Spec:** `docs/superpowers/specs/2026-11-28-responsive-table-design.md`

## Global Constraints

- Keep `packages/core` platform-neutral.
- Use existing shared table components and responsive CSS conventions.
- Do not change game rules or card interactions.
- Update `CHANGES.md` and refresh README table screenshots when affected.
- Verify phone, tablet, laptop, and desktop viewports.

## Review Focus

- Narrow portrait screens: cards stay identifiable, selectable, and within the viewport.
- Short landscape screens: the auction controls remain reachable and do not cover player labels.
- Long player names: labels do not collide with the bidding box or fan.
- Desktop screens: current card scale and table balance remain intact.
- Online and mock tables: shared sizing behaves consistently.
- At online play tables, the viewer's held hand may fan; dummy stays grouped by suit.

### Task 1: Responsive shared table layout

**Files:**
- Modify: `apps/client/src/styles.css`
- Modify: `apps/client/src/table/TableView.tsx` only if existing layout hooks are insufficient
- Modify: `CHANGES.md`

- [x] Inspect current viewport sizing and existing media queries; identify concrete collisions or overflow at the required sizes.
- [x] Adjust responsive sizing, fan bounds, seat label placement, and auction positioning using existing CSS variables and breakpoints.
- [x] Check mock 3 and mock 18 at 320×568, 320×700, 360×640, 390×700, 390×844, 430×932, 820×1180, 844×390, 960×600, 1366×768, and 1920×1080; confirm no auction overlap with seat labels or horizontal overflow.
- [x] Run `pnpm web:verify`, then refresh `docs/screenshots/bidding.png`, `play.png`, and `hints.png` at the documented 960×600, 2× scale.
- [x] Record the user-facing responsive improvement in `CHANGES.md`.
