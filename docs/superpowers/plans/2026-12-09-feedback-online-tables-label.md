# Use consistent lobby wording in the solo game menu

## Feedback report

- Report `0485754c-a8ce-47de-b552-d6e693b5edc8` — **Online tables ?** (`bug`, submitted 2026-12-07 UTC).
- The player asks whether the solo game menu's **Online tables** action should say **Back to lobby**, matching the multiplayer table menu.

## Evidence

The report diagnostics identify the solo app at `#/solo`. In `apps/client/src/App.tsx`, the live hand menu labels the route to the online lobby **Online tables** while retaining the current hand. In `apps/client/src/online/OnlineTable.tsx`, the corresponding action is **Back to lobby** and keeps the player's seat. The destinations are the lobby in both cases, so the differing labels describe the same navigation action inconsistently.

The report has no screenshot. Current source and menu tests confirm the wording in both contexts.

## Expected behavior

Use **Back to lobby** for the solo menu action as well, so players see consistent wording for returning to the online lobby.

## Scope

- Change the solo game menu item label to **Back to lobby** while preserving its current navigation and hand-retention behavior.
- Update focused menu assertions and any affected preview copy.

## Verification

- Update the focused App and preview tests to expect **Back to lobby** in the solo online menu.
- Run those focused tests, then the workspace checks required before release.

## Status

Complete (2026-12-09). The solo live game menu now labels this action **Back to lobby**. Focused App and preview menu assertions were updated; navigation and hand retention remain unchanged.
