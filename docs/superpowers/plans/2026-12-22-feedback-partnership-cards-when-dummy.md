# See partnership cards when dummy

Implemented in 0.1.68. From the enhancement report "To see partnership cards when dummy" (2026-12-22, report `91ce0940`).

## Behaviour

- From the opening lead, a human dummy at an online table sees declarer's hand as well as their own, whether declarer is a person or a bot. Before the lead, and for defenders and observers, nothing changes.
- Seeing the hand gives no control: a human declarer still plays both hands, and dummy can't play or queue cards.
- Partners' seats never swap automatically. **Swap seats with partner** still works when both agree.

## Design

- `publicGame` in `packages/table/src/view.ts` is the only filter on hands sent to clients. It now shows declarer to dummy whenever dummy is face up. The client already draws any hand it receives.
- The automatic declarer turn was removed from `packages/table`, including its stored `declarers` and `declarerTurn`. Tables saved with those fields ignore them. `seatSwap` no longer has a `reason`. The protocol version stays 14 because older clients show the plain notice without it.
- Across from dummy, declarer's hand lies flat even with the fan layout, because a fan at the top edge ran its outer cards off the table. Checked in Chromium at 1024×768 and 390×844 (`#/mocks/53`).
- 0.1.69: with bots defending, dummy could see declarer's hand after the lead, take back their final pass and bid again. `takeBack` now refuses dummy once a human declarer's hand is shown, and the menu entry is disabled to match.
- 0.1.70 replaced that rule with `auctionLocked`: once a card has been played in the hand (`ledHand`), no call can be taken back while two or more people are seated. This also covers a human defender taking back a pass or the lead, which reopened the way for dummy, and a declarer who leaves. The view publishes `auctionLocked` so the menu matches.
