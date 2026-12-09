# Add a replay action to the hand result

## Feedback report

- Report `e8e4044e-ae89-48a9-8652-d8a01d36703b` — **Add Replay** (`enhancement`, submitted 2026-12-09 UTC).
- The player asks for a button to replay the last hand.

## Evidence

The attached screenshot is a completed solo hand. Its result panel offers **Invalidate hand** and **Next deal**, with no direct action to retry the deal. The same deal can already be replayed from **Recent hands** using **Play this deal again**. In `apps/client/src/App.tsx`, that action calls `replaySavedDeal`, which starts a fresh attempt on the saved deal and carries earlier attempts into a comparison record.

## Expected behavior

From an eligible completed solo result, the player can start another attempt on that hand's deal without leaving the result screen. The action should preserve the existing repeat-attempt behavior and comparison with earlier results.

## Scope

- Reuse the existing saved-deal replay flow from the completed hand result actions.
- Show the action only for eligible saved solo deals, excluding imported/board-set hands, reviews, and invalidated hands; follow the availability rules already used in Recent hands.
- Keep **Next deal** and existing replay/archive behavior unchanged.

## Verification

- Add focused App tests that replay from an eligible completed result and confirm the same deal starts with a cleared action history and prior result comparison.
- Cover that the action is absent for ineligible result types and invalidated hands.
- Run the focused App tests and workspace checks required before release.

## Status

Implemented in the completed-hand result actions by reusing the saved-deal replay flow. The result-screen test covers a fresh same-deal attempt and its earlier-result field. Focused verification is pending.
