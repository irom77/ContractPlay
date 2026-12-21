import { RANKS, SEATS, SUITS, cardId, type DoubleDummyPosition, type DoubleDummySolver } from "@contractplay/core";
import { scoreMoves, type DdPosition } from "./solver.js";

/**
 * The pure-TS double-dummy engine behind the `DoubleDummySolver` interface. It is exact but slow early in the hand, so
 * each position gets a node budget and comes back undefined past it.
 */
export function tsDoubleDummy(options: Readonly<{ maxNodes: number }>): DoubleDummySolver {
  return {
    async scoreCards(positions) {
      return positions.map((position) => {
        const scores = scoreMoves(ddPosition(position), { maxNodes: options.maxNodes });
        if (!scores) return undefined;
        return new Map([...scores].map(([code, tricks]) => [cardId({ suit: SUITS[code % 4]!, rank: RANKS[code >> 2]! }), tricks]));
      });
    }
  };
}

/** A `DoubleDummyPosition` as the TS engine's rank masks. */
export function ddPosition(position: DoubleDummyPosition): DdPosition {
  const hands = new Array<number>(16).fill(0);
  SEATS.forEach((seat, index) => {
    for (const card of position.hands[seat]) hands[index * 4 + SUITS.indexOf(card.suit)]! |= 1 << RANKS.indexOf(card.rank);
  });
  return {
    hands,
    trump: position.trump ? SUITS.indexOf(position.trump) : -1,
    leader: SEATS.indexOf(position.leader),
    trick: position.currentTrick.map(({ seat, card }) => ({ seat: SEATS.indexOf(seat), suit: SUITS.indexOf(card.suit), rank: RANKS.indexOf(card.rank) }))
  };
}
