# Dismiss Last trick by clicking away

Implemented in 0.1.11 following feedback from “Last Trick” (2026-12-12, report `5e3f18a7-2c37-48f0-89a6-a589883adeb5`).

## Evidence

The player wants to close the previous trick by clicking away. The screenshot shows the collapsed K♠ control beside West after four tricks in online play. In `apps/client/src/table/TableView.tsx`, the button toggles the previous trick. Empty table space has no dismissal handler. The online table also closes the view when the next trick starts.

## Expected behavior and scope

Clicking or tapping empty felt while viewing the previous trick should restore the current table without playing or queuing a card. Keep the existing keyboard-accessible toggle and automatic dismissal. Limit changes to the shared client table.

## Implementation and verification

- [x] Add a click handler for empty felt in TableView. Only dismiss when the previous trick is open. Exclude the displayed trick, hands and controls so a button click cannot toggle twice.
- [x] Extend TableView tests for opening, clicking inside the trick, dismissing on the felt, and clicking again while closed. Check the pressed state and verify no play or queue callback fires.
- [x] Verify in solo and online play that the current trick returns, the toggle still works by keyboard, and a new lead still clears the previous trick. Check mouse and touch input.

Solo and online integration tests cover restoring a trick in progress. Chromium checks on a solo hand covered mouse, touch, keyboard, and automatic dismissal on the next lead.
