# Review the previous result at an online table

Implemented in v0.1.27 · 2026-12-16 · Report `b568ba84` · reported on v0.1.26

Both players confirmed Deal before they finished reviewing the result. The screenshot and diagnostics show the next auction underway. The live menu in `apps/client/src/online/OnlineTable.tsx` offers Recent hands, but `Root.tsx` opens the solo history screen. Finding a saved hand there requires leaving the live view, and history excludes passed-out deals.

## Behavior

Either player can choose **Previous result** during the next auction or play. Show the prior hand number, contract and declarer, outcome and score, or **Passed out**. Show all four original hands by suit with HCP for each seat (v0.1.28). Closing the panel returns to the current live state. The other players see no change and play continues.

## Implementation

1. In OnlineTable, retain the revealed original deal and displayed result fields from the final settled view for this table. Refresh on corrections and clear on take-back. Require the same table and immediately preceding hand number. Hide the action if unavailable, including after a reload without a captured result.
2. Reuse the result summary formatting in a read-only dialog. Keep the connection active, show whose turn it is, and close on hand change. Keep Deal, replay and scoring controls out of the dialog.
3. Leave solo play, archives and server messages unchanged.

## Verification

- Add client tests for a scored hand, pass-out, corrected result, first hand, missing history and table switch. Verify a second deal replaces the prior result.
- In two windows, confirm Deal in both. Open the panel in one, bid in the other, then close and verify the latest auction and unchanged scores. Repeat with the other player during card play. Check keyboard dismissal and focus return.

Verified with two Chromium windows using the local table engine and simulated WebSocket transport. Both players confirmed the next deal. The panel followed the other player’s bid, Escape restored menu focus, and the second player reviewed both a pass-out and a claimed contract in separate runs during card play without changing the score.
