# Explain vulnerable undertrick penalties

## Feedback report

- Report `1144a888-25d0-4704-9542-f8c842a4dd08` — **Scoring** (`bridge_issue`, submitted 2026-12-03).
- The player asks why defeating the contract by five scores 500 points instead of 250, and asks for a more detailed explanation.

## Evidence

The submitted screenshot shows an undoubled 3♠ contract by East, down five, with both sides vulnerable. The contract needs nine tricks; East–West took four. In rubber scoring, an undoubled vulnerable undertrick is 100 points, so North–South correctly score `5 × 100 = 500`. The 250-point alternative is the nonvulnerable rate: `5 × 50`.

The scorecard currently says “N–S: +500 for defeating 3♠ by 5 (vulnerable).” The calculation is correct, but the display does not state the per-undertrick rate or show the multiplication that explains the total.

## Expected behavior

Keep the score at 500 and make the scorecard explain how the undertrick count, vulnerability, and doubling status produce the penalty. For this hand, the explanation should make the `5 × 100 = 500` calculation clear; it may briefly contrast the `5 × 50 = 250` nonvulnerable amount.

## Scope

- Update the last-hand score breakdown in `apps/client/src/table/Scorecard.tsx` to show the applicable undertrick rate and arithmetic alongside the award.
- Use the existing `RubberScoreItem` count and `RubberHandDetail` vulnerability/contract data; do not change scoring rules or stored scores.
- Keep the explanation accurate for vulnerable and nonvulnerable undoubled penalties and for doubled/redoubled contracts, whose undertrick schedules differ.

## Verification

- Add focused scorecard tests for a five-undertrick undoubled vulnerable contract (`5 × 100 = 500`) and nonvulnerable contract (`5 × 50 = 250`).
- Cover doubled or redoubled wording if the implementation displays their schedules.
- Run the focused scorecard tests and the workspace checks required before release.

## Status

Pending triage follow-up; no implementation or release is authorized by this plan.
