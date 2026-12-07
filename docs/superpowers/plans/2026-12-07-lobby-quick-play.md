# Lobby Quick Play Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a player start solo play from the lobby's collapsed Play panel using the setup saved on this device.

**Architecture:** Add a separate button beside the Play panel heading, shown when the panel is in Me and bots mode. It uses the existing solo start callback and persistence path, while the expanded form remains available for editing settings and starting online tables. Let the heading wrap on narrow screens to keep the action usable.

**Tech Stack:** React, TypeScript, Vitest, Testing Library.

**Spec:** The user's approved request in this conversation: add “Play with last settings” in the lobby's Play panel.

## Global Constraints

- Keep `packages/core` platform-neutral.
- Keep solo settings in the existing `SoloSetup` persistence API.
- Preserve the existing unfinished-hand resume behavior.
- Add focused tests, use workspace commands, and record user-facing behavior in `CHANGES.md`.

## Review Focus

- Collapsed Play panel: the quick-start action is visible and starts solo play without opening the setup form.
- People mode: the solo quick-start action is hidden while the panel is set to online table creation.
- Saved setup: quick start preserves MiniBridge, Single deals, and the other saved solo choices.
- Unfinished hand: resume only when its game mode matches the selected mode; a mode change saves the new setup and starts the selected mode.
- Expanded form: its existing Play action and settings remain available.

---

### Task 1: Add lobby quick start

**Files:**
- Modify: `apps/client/src/online/Lobby.tsx`
- Modify: `apps/client/src/styles.css`
- Test: `apps/client/src/online/Lobby.test.tsx`
- Modify: `CHANGES.md`

**Interfaces:**
- Uses existing `play()` and `onPlaySolo()` behavior; no new public API.

- [x] Add a regression test that quick start is visible in a collapsed Me and bots panel, starts solo play, and retains saved MiniBridge and Single deals settings.
- [x] Run the focused lobby test and confirm the expected failure.
- [x] Add the header action, routed through the existing solo start behavior; hide it in With other people mode and wrap the heading on narrow screens.
- [x] Run focused tests, then the complete `pnpm test` and `pnpm web:verify` checks.
- [x] Record the player-facing quick-start behavior in `CHANGES.md`.
