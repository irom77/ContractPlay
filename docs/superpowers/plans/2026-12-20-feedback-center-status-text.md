# Center the turn and hand lines in the status card

Implemented in 0.1.50 (reporter replied 2026-12-20). From enhancement report “Your play and Hand 2 to be centered” (2026-12-20, report `562a2c7f-b54e-4be8-ba8c-b0a7c0f9f8b0`, version 0.1.40).

## Evidence

The player wants “Your play” and “Hand 2” centered in the top-right status card. The screenshot shows an online rubber during play, 3NT by West. The contract badge and the NS/EW tricks and score fill the card’s top rows. Below a divider, the turn line and the hand line sit at the left edge, leaving empty space to their right. `apps/client/src/styles.css` sets `text-align: left` on `.status-pill` (turn line) and `.board-label` (hand or board line). Both span the full width of the card grid (`grid-column: 1 / -1; justify-self: stretch`). The NS/EW columns above are centered, so the left-aligned lines look off-centre. The rule dates back to the original table design, and no recorded decision depends on it.

## Expected behavior and scope

Center the turn line and the hand or board line in the status card at solo and online tables, during the auction, the play and at the end of a hand. Long lines such as “Bot · East to play” or “Board 7 · 1 of 3” should stay inside the card and wrap centered. Change only these two lines. Leave the contract badge, the NS/EW columns and the divider unchanged.

## Implementation and verification

- [x] In `apps/client/src/styles.css`, change `text-align: left` to `center` on `.status-pill` and `.board-label`. Check that nothing more specific (online, Expert replay, previews) sets them back to left.
- [x] Add a stylesheet test, like the one in `GameProgress.test.tsx`, checking that both lines center.
- [x] Check in Chromium at 960×600 and 390×844: solo auction (`#/mocks/18`), solo play (`#/mocks/19`), an online play preview, a board set preview with a board label, and Expert replay. Confirm the lines are centered under the scores, long text wraps inside the card, and the card does not change size.
- [x] Bump the version, add a `CHANGES.md` entry and a `FEEDBACK.md` row, then refresh the README screenshots and sign-in tour images, since they show the status card.

Both rules now use `text-align: center`; nothing more specific overrides them. `apps/client/src/table/statusCardStyle.test.ts` loads the stylesheet and checks both lines. Chromium checks at 960×600 and 390×844 covered previews 18, 19, 21 (“Bot · East to play”), 29 (“Board 7 · 1 of 3”), 30 (“Original play: action 8 of 60”), 39 (benchmark observer) and 52 (online). Each line's text sits at the card's center, nothing overflows, and the card size is unchanged. The Expert auction preview (48) has no status card. The README screenshots and sign-in tour images were refreshed.
