import { RANKS, SEATS, type Card, type PlayContext, type Suit } from "@contractplay/core";

/** Experimental candidates for paired replays only. No access to the other hands. */
export function trialLead(context: PlayContext): Card | undefined {
  const { auction, seat, hand, trump } = context;
  if (!auction?.length || hand.length !== 13 || context.currentTrick.length || context.visibleHand) return undefined;
  const partner = SEATS[(SEATS.indexOf(seat) + 2) % 4]!;
  const calls = auction.filter(c => c.bid !== "pass");
  const first = calls[0];
  const holding = (suit: Suit) => hand.filter(c => c.suit === suit).sort((a,b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank));
  // Trust natural one-level major openings and direct overcalls, never later artificial responses.
  const natural = first?.seat === partner ? first : calls[1]?.seat === partner &&
    auction.indexOf(calls[1]) === auction.indexOf(first!) + 1 && /^1(clubs|diamonds|hearts)$/.test(first!.bid) ? calls[1] : undefined;
  const directed = first?.bid === "1notrump" && calls[2]?.seat === partner && calls[2].bid === "double" &&
    /^2(clubs|diamonds|hearts)$/.test(calls[1]!.bid) && auction.indexOf(calls[1]!) === auction.indexOf(first) + 2 &&
    auction.indexOf(calls[2]) === auction.indexOf(first) + 3 ? calls[1] : undefined;
  const suit = directed ? directed.bid.slice(1) as Suit :
    natural && /^1(hearts|spades)$/.test(natural.bid) ? natural.bid.slice(1) as Suit : undefined;
  if (suit && suit !== trump) {
    const cards = holding(suit);
    if (cards.length) {
      const touching = cards.length > 1 && RANKS.indexOf(cards[0]!.rank) - RANKS.indexOf(cards[1]!.rank) === 1;
      return cards.length <= 2 || cards[0]!.rank === "A" || touching ? cards[0] : cards.at(-1);
    }
  }
  // Compare a long suit with a short honour sequence against NT.
  if (!trump) {
    const long = (["spades","hearts","diamonds","clubs"] as const).map(holding).find(cards => cards.length >= 6);
    if (long) return long[3];
  }
  return undefined;
}
