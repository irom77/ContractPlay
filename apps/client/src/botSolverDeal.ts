import { RANKS, SEATS, SUITS, type DoubleDummyPosition } from "@contractplay/core";
import { serializeDdsDeal } from "./ddsDeal.js";

/** What DDS `SolveBoardPBN` reads for one position: S, H, D, C, NT trump order and ranks 2–14. */
export type DdsBoard = Readonly<{ trump: number; first: number; currentTrickSuit: number[]; currentTrickRank: number[]; remainCards: string }>;

export function ddsBoard(position: DoubleDummyPosition): DdsBoard {
  const trick = [0, 1, 2].map((slot) => position.currentTrick[slot]?.card);
  return {
    trump: position.trump ? SUITS.indexOf(position.trump) : 4,
    first: SEATS.indexOf(position.leader),
    currentTrickSuit: trick.map((card) => card ? SUITS.indexOf(card.suit) : 0),
    currentTrickRank: trick.map((card) => card ? RANKS.indexOf(card.rank) + 2 : 0),
    remainCards: serializeDdsDeal(position.hands)
  };
}

/** DDS's `FutureTricks` for every card, equal cards included, as `cardId` and tricks. */
export function ddsScores(solved: Readonly<{ cards: number; suit: readonly number[]; rank: readonly number[]; equals: readonly number[]; score: readonly number[] }>): [string, number][] {
  const scores: [string, number][] = [];
  for (let card = 0; card < solved.cards; card += 1) {
    const ranks = [solved.rank[card]!, ...[...Array(15).keys()].filter((rank) => solved.equals[card]! & (1 << rank))];
    for (const rank of ranks) scores.push([`${SUITS[solved.suit[card]!]}:${RANKS[rank - 2]}`, solved.score[card]!]);
  }
  return scores;
}
