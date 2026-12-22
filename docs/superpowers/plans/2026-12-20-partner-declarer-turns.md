# Human partners take turns declaring

> **Superseded in part (0.1.68, 2026-12-22).** Automatic turns were removed after player feedback, along with `declarers`, `declarerTurn` and `seatSwap.reason`. Agreed swaps remain. See [the follow-up plan](2026-12-22-feedback-partnership-cards-when-dummy.md).

Source: player feedback "When humans are partners" (2026-12-20, from an online table with two humans as North/South against bots).

## Behaviour

- **Automatic turns.** At an online table where both seats of a partnership are humans playing their own cards (no stand-in or Auto play), the table remembers which human last declared for that side. When the auction ends and the same human would declare for the side a second time in a row, the two partners swap seats before the opening lead, so the other human declares. Contracts the opponents declare and passed-out deals in between don't count or reset this.
- **Agreed swaps.** Either human of such a partnership may propose swapping seats with their partner, but only when a swap shows neither of them hidden cards: between hands, or during play by the declaring side once dummy is face up. A proposal lapses when that stops being true, for example when the next hand is dealt. A hint seen for the pending decision stays with the seat, so whoever moves in is counted as hinted. The partner can accept or decline. The proposer can withdraw. The swap happens only when the partner accepts. A pending claim blocks acceptance. A proposal lapses if either of them leaves or stops playing their own seat.
- Neither feature applies at duplicate-session or benchmark tables.

## Design (packages/table)

- Swapping seats exchanges the two `SeatState` objects. Everything else is keyed by player, so it moves with them: hints, Auto play, ready marks, decisions, invalidation and rubber participants. Rubber participants record a side, which is unchanged.
- `TableState.declarers` holds the last human declarer per side. `declarerTurn` holds `{ hand, cursor, before }` once a hand's contract has been handled, so a take-back or a cancelled hand can restore `before`.
- `seatSwap` holds `{ hand, cursor, reason }`. A take-back may not rewind past `cursor`, so nobody can undo a call their partner made from that seat.
- `swapProposal` holds `{ id, from, to }`. The messages are `proposeSeatSwap` and `answerSeatSwap { id, approve }`, and the protocol version is 14.
- `reduce` post-processes every accepted event: it applies the declarer turn and drops a lapsed proposal. The limit vote's electorate is now compared as a set, so a swap doesn't void it.
- The view exposes `seatSwap { reason, side }` for the current hand, plus `swapProposal { id, from, to }` and `canProposeSwap` to the seated players.

## Client

- A "Swap seats with partner" menu item appears when `canProposeSwap` is set.
- The status line shows the incoming proposal with Accept and Decline, a "waiting for partner" note with Withdraw, and a notice after a swap.
