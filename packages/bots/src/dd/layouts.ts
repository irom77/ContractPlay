import { RANKS, SEATS, SUITS, cardId, type Card, type Hand, type PlayContext, type Seat, type Suit } from "@contractplay/core";

/**
 * The ways the cards a player cannot see may lie, from what the play so far shows: how many cards each hidden hand
 * still holds and which suits a player has shown out of. Built only from the player's own `PlayContext`, so a layout
 * never depends on the real hidden hands.
 */

/** Every hand's remaining cards in one possible layout; the player's own and the visible hand are as they are. */
export type Layout = Readonly<Record<Seat, Hand>>;
export type Layouts = Readonly<{ layouts: readonly Layout[]; complete: boolean }>;

const partnerOf = (seat: Seat): Seat => SEATS[(SEATS.indexOf(seat) + 2) % 4]!;

/** The seat whose cards `visibleHand` shows: declarer when dummy is to play, otherwise dummy. */
export function visibleSeat(context: PlayContext): Seat | undefined {
  if (!context.visibleHand || !context.declarer) return undefined;
  const dummy = partnerOf(context.declarer);
  return context.seat === dummy ? context.declarer : dummy;
}

/** What the player knows about the hidden hands: cards still unseen, each hidden hand's size, and suits it has shown out of. */
export function hiddenFacts(context: PlayContext): Readonly<{ unseen: Card[]; hidden: Seat[]; sizes: Record<Seat, number>; voids: Record<Seat, Set<Suit>> }> | undefined {
  if (!context.tricks) return undefined;
  const shown = visibleSeat(context);
  const played = [...context.tricks.flat(), ...context.currentTrick];
  const seen = new Set([...context.hand, ...(context.visibleHand ?? []), ...played.map(({ card }) => card)].map(cardId));
  const unseen = SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank }) as Card)).filter((card) => !seen.has(cardId(card)));
  const hidden = SEATS.filter((seat) => seat !== context.seat && seat !== shown);
  const sizes = Object.fromEntries(SEATS.map((seat) => [seat, 13 - played.filter((play) => play.seat === seat).length])) as Record<Seat, number>;
  const voids = Object.fromEntries(SEATS.map((seat) => [seat, new Set<Suit>()])) as Record<Seat, Set<Suit>>;
  for (const trick of [...context.tricks, context.currentTrick]) {
    const led = trick[0]?.card.suit;
    for (const { seat, card } of trick) if (led && card.suit !== led) voids[seat].add(led);
  }
  if (hidden.reduce((total, seat) => total + sizes[seat], 0) !== unseen.length) return undefined;
  return { unseen, hidden, sizes, voids };
}

/** n choose k, capped so huge counts stay finite. */
function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let index = 1; index <= k; index++) result = result * (n - k + index) / index;
  return Math.round(result);
}

/**
 * All layouts consistent with the play when there are at most `max` ways to deal the unseen cards (ignoring shown
 * voids, which only remove layouts), otherwise `max` seeded random ones. `complete` says whether the list is exhaustive.
 */
export function hiddenLayouts(context: PlayContext, options: Readonly<{ max: number; random?: () => number }>): Layouts | undefined {
  const facts = hiddenFacts(context);
  if (!facts) return undefined;
  const { unseen, hidden, sizes, voids } = facts;
  const base: Partial<Record<Seat, Hand>> = { [context.seat]: context.hand };
  const shown = visibleSeat(context);
  if (shown) base[shown] = context.visibleHand!;
  const fits = (seat: Seat, card: Card): boolean => !voids[seat].has(card.suit);
  let ways = 1, remaining = unseen.length;
  for (const seat of hidden) { ways *= choose(remaining, sizes[seat]); remaining -= sizes[seat]; }

  if (ways <= options.max) {
    const layouts: Layout[] = [];
    const assigned = new Map<Seat, Card[]>(hidden.map((seat) => [seat, []]));
    // Deal the unseen cards in order to the hidden hands with room that may hold them.
    const deal = (index: number): void => {
      if (index === unseen.length) {
        layouts.push({ ...base, ...Object.fromEntries(hidden.map((seat) => [seat, [...assigned.get(seat)!]])) } as Layout);
        return;
      }
      const card = unseen[index]!;
      for (const seat of hidden) {
        const cards = assigned.get(seat)!;
        if (cards.length >= sizes[seat] || !fits(seat, card)) continue;
        cards.push(card);
        deal(index + 1);
        cards.pop();
      }
    };
    deal(0);
    return { layouts, complete: true };
  }

  if (!options.random) return { layouts: [], complete: false };
  const random = options.random;
  const layouts: Layout[] = [];
  for (let attempt = 0; layouts.length < options.max && attempt < options.max * 50; attempt++) {
    const order = [...unseen];
    for (let index = order.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [order[index], order[other]] = [order[other]!, order[index]!];
    }
    // Cards with the fewest possible homes go first, so a void is respected without many dead ends.
    order.sort((a, b) => hidden.filter((seat) => fits(seat, a)).length - hidden.filter((seat) => fits(seat, b)).length);
    const assigned = new Map<Seat, Card[]>(hidden.map((seat) => [seat, []]));
    let failed = false;
    for (const card of order) {
      const homes = hidden.filter((seat) => assigned.get(seat)!.length < sizes[seat] && fits(seat, card));
      if (!homes.length) { failed = true; break; }
      const room = homes.map((seat) => sizes[seat] - assigned.get(seat)!.length);
      let pick = random() * room.reduce((a, b) => a + b, 0);
      let home = homes[0]!;
      for (let index = 0; index < homes.length; index++) { pick -= room[index]!; if (pick < 0) { home = homes[index]!; break; } }
      assigned.get(home)!.push(card);
    }
    if (!failed) layouts.push({ ...base, ...Object.fromEntries(hidden.map((seat) => [seat, assigned.get(seat)!])) } as Layout);
  }
  return { layouts, complete: false };
}
