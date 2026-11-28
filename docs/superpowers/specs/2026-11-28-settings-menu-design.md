# Settings menu design

## Intent

Give players one place in the table hamburger menu for personal play preferences, and let them choose how often a new deal may replay an archived deal. The choice should persist in this browser and apply to both solo and online hands.

## Goals

- Add a Settings submenu/dialog to the solo and online table menus.
- Group existing card layout and one-tap bidding controls there; retain their existing browser-persisted behavior.
- Add a replay frequency setting, defaulting to the current one replay opportunity every two hands (1 in 2), with choices for other frequencies and no replays.
- Add a remembered setting for per-seat bidding history order: newest call nearest the player's name (default) or earliest call nearest (chronological).
- Persist the replay frequency in browser storage. For solo, use it when selecting replay deals. For online, include it with the deal request; the player whose request starts a hand determines that hand's replay frequency.
- Persist bidding history order in browser storage and apply it to the call chips beside every player's name, during bidding and in revealed hands, in both solo and online tables.
- Keep the same settings list for admins and regular players. The structure can accept admin-only entries later if a real setting needs one.
- Update focused tests, README, TODO, CHANGES, and the relevant replay plan as needed.

## Non-goals

- Account-syncing preferences across devices.
- Adding admin-only settings or changing permissions.
- Changing replay eligibility, archive pools, or duplicate-session behavior.
- Changing auction data or the ordering used by bidding explanations; only the visual order of each seat's displayed calls changes.

## Constraints

- Keep `packages/core` platform-neutral.
- Preserve the current replay frequency by default for existing users.
- Online replay selection happens server-side when a deal request starts a hand; the requester’s frequency must be validated and passed through the protocol boundary.

## Approaches

1. **Settings submenu/dialog (recommended and selected):** keep the hamburger menu concise and collect preferences in one focused panel. This fits the existing solo Settings dialog and keeps solo and online preference controls consistent.
2. **Inline expandable Settings group:** show all controls directly in the hamburger menu. This avoids a second click but makes the menu much longer and mixes preferences with hand actions.

## Design calls

- Use the Settings submenu/dialog.
- Remember settings in this browser, matching the existing card-layout and one-tap controls.
- The person whose deal request starts an online hand supplies the replay frequency for that hand; all table players then share the resulting deal.
- Show the same settings to admins and non-admins until admin-specific preferences exist.
- The implementer will choose a small set of intuitive replay frequencies that includes Never and the default 1 in 2.
- Bidding history order defaults to newest first, preserving current behavior. The alternate is chronological, with the earliest call nearest the player's name.
