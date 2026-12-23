import { SEATS, SUITS, cardId, type Card, type PlayContext, type PublicBid, type Seat, type Suit } from "@contractplay/core";
import { createView, isGame, isMajor, isSuit, levelOf, rank, type Letter, type Style } from "./auction.js";
import { hiddenFacts, visibleSeat, type Layout } from "./dd/layouts.js";
import { shownBy } from "./inference.js";
import { readCall } from "./reading.js";

/**
 * What a player can work out about the other hands from the auction and the play: a high-card-point range and a
 * length range for each suit of each hand as it was dealt, the cards each hand has played, and the suits each has
 * shown out of. Built only from the player's own `PlayContext`, so it never depends on the hidden cards. The auction
 * part reads the calls as the bots' own system means them; `belief.test.ts` checks the ranges against bot auctions.
 */

export type Range = readonly [min: number, max: number];
type Lengths = Readonly<Record<Suit, Range>>;
/** One reading of a call: the range it shows, and the rule that gave it (for the conformance check). */
export type Bound = Readonly<{ rule: string; hcp?: Range; len?: Partial<Lengths> }>;
export type SeatBelief = Readonly<{ hcp: Range; len: Lengths; played: readonly Card[]; voids: readonly Suit[] }>;
export type Belief = Readonly<Record<Seat, SeatBelief>>;

const SUIT: Readonly<Record<Letter, Suit>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades" };
const balanced: Partial<Lengths> = { spades: [2, 5], hearts: [2, 5], diamonds: [2, 5], clubs: [2, 5] };
const HCP: Readonly<Record<string, number>> = { A: 4, K: 3, Q: 2, J: 1 };
export const cardHcp = (card: Card): number => HCP[card.rank] ?? 0;

/** The ranges a seat's own calls show, one entry per rule that applies. */
export function auctionBounds(auction: readonly PublicBid[], seat: Seat, style: Style): Bound[] {
  const v = createView(auction, seat, style, "expert");
  const shown = shownBy(v, "me");
  // `shownBy` is the bidding rules' own coarse reading, and bot hands fall short of it often enough (about 15% of
  // seats in bot auctions) that its minimums are relaxed here to the margins those auctions keep.
  const { tokens } = v;
  const turn = tokens.length;
  const mine = tokens.map((token, at) => ({ token, at })).filter(({ at }) => at % 4 === turn % 4);
  // Calls that say nothing about the suit they name (a transfer completed, an ask or an answer) show no length in it.
  const natural = mine.filter(({ token, at }) => token !== "P" && !readCall(tokens, at, style, v.iPassed).artificial);
  const namedNaturally = (letter: Letter): boolean => natural.some(({ token }) => token[1] === letter);
  const namedOnlyArtificially = (letter: Letter): boolean => !namedNaturally(letter) && mine.some(({ token }) => rank(token) > 0 && token[1] === letter);
  // A takeout double may hide a strong one-suiter or a big balanced hand, so it promises only two cards in the other suits.
  const doubledFirst = turn % 2 === 1 && mine.find(({ token }) => token !== "P")?.token === "X";
  const opened2C = turn % 4 === 0 && tokens[0] === "2C";
  const hcpFloor = opened2C ? 12 : shown.min <= 8 ? Math.max(0, shown.min - 2) : shown.min >= 21 ? 15 : shown.min - 4;
  // A suit first named artificially (a transfer completed) and then bid again shows support, not a long suit.
  const namedArtificially = (letter: Letter): boolean => mine.some(({ token, at }) => rank(token) > 0 && token[1] === letter && readCall(tokens, at, style, v.iPassed).artificial);
  const lengthFloor = (letter: Letter, length: number): number => doubledFirst && !namedNaturally(letter) ? Math.min(2, length)
    : namedArtificially(letter) ? Math.min(3, length) : length >= 6 ? length - 2 : length === 4 ? 3 : length;
  const bounds: Bound[] = [{ rule: "shown", hcp: [hcpFloor, 37], len: Object.fromEntries((Object.keys(SUIT) as Letter[])
    .filter((letter) => shown.len[letter] > 0 && !namedOnlyArtificially(letter)).map((letter) => [SUIT[letter], [lengthFloor(letter, shown.len[letter]), 13]])) }];
  if (v.iPassed) bounds.push({ rule: "pass-before-opening", hcp: [0, 12] });
  const opening = tokens[0];
  if (!opening) return bounds;
  const openedSuit = isSuit(opening[1]) && levelOf(opening) === 1 ? opening[1] as Letter : undefined;
  let silent = true;

  for (let index = turn % 4; index < turn; index += 4) {
    const token = tokens[index]!;
    const before = tokens.slice(0, index);
    const own = before.filter((other, at) => at % 4 === index % 4 && other !== "P");
    const partners = before.filter((other, at) => at % 4 === (index + 2) % 4 && other !== "P");
    const opponentsActed = before.some((other, at) => at % 2 !== index % 2 && other !== "P");
    const floor = [...before].reverse().find((other) => rank(other) > 0);
    const strain = rank(token) > 0 ? token[1]! : undefined;
    const level = rank(token) > 0 ? levelOf(token) : 0;
    let cheapest = 1;
    if (strain) while (rank(`${cheapest}${strain}`) <= rank(floor)) cheapest += 1;
    const jump = strain ? level - cheapest : 0;
    const add = (rule: string, hcp?: Range, len?: Partial<Lengths>): void => { bounds.push({ rule, ...(hcp ? { hcp } : {}), ...(len ? { len } : {}) }); };
    if (token !== "P") silent = false;

    if (index === 0) {
      if (token === "1C" || token === "1D") add("open-1m", [0, 21], { hearts: [0, 4], spades: [0, 4] });
      else if (token === "1H" || token === "1S") add("open-1M", [0, 21]);
      else if (token === "1N") add("open-1N", [15, 17], balanced);
      else if (token === "2N") add("open-2N", [20, 21], balanced);
      else if (/^2[DHS]$/.test(token)) add("open-weak-two", [5, 11], { [SUIT[strain as Letter]]: [6, 7] });
      else if (/^3[CDHS]$/.test(token)) add("open-three", [0, 10]);
      else if (/^4[CDHS]$/.test(token)) add("open-four", [0, 12]);
      continue;
    }

    if (index % 4 === 2 && own.length === 0 && partners.length === 1) {
      // Responder's first call, partner having opened.
      if (openedSuit && !opponentsActed) {
        if (token === "P") add("respond-pass", [0, 5]);
        else if (strain === openedSuit && level === 2) add("respond-raise", [0, 10]);
        else if (strain === openedSuit && level === 3 && jump === 1) add("respond-limit-raise", [8, 12]);
        else if (token === "1N") add(openedSuit === "C" || openedSuit === "D" ? "respond-1N-minor" : "respond-1N-major",
          [0, openedSuit === "C" || openedSuit === "D" || style === "SAYC" ? 10 : 12], openedSuit === "C" || openedSuit === "D" ? { hearts: [0, 3], spades: [0, 3] } : undefined);
      } else if (opening === "1N" && !opponentsActed) {
        if (token === "P") add("respond-1N-pass", [0, 7]);
        else if (token === "2N") add("respond-1N-2N", [0, 9]);
        else if (token === "3N") add("respond-1N-3N", [0, 15]);
      } else if (/^2[DHS]$/.test(opening) && !opponentsActed && strain === opening[1] && level === 3) add("respond-weak-raise", [0, 15]);
      continue;
    }

    if (index % 4 === 2 && own.length === 1 && partners.length === 2 && openedSuit && !opponentsActed && tokens[index - 1] === "P" &&
      rank(own[0]) > 0 && levelOf(own[0]!) === 1 && !v.iPassed) {
      // Responder's second call after a one-level response: a pass, a preference, a rebid of the suit or an invitation
      // is limited. (After a two-level response the partnership is at least invitational and the later calls are not.)
      const rebid = partners[1]!;
      const response = own[0]!;
      const named = new Set([...own, ...partners].filter((other) => rank(other) > 0 && isSuit(other[1])).map((other) => other[1]!));
      const forcingRebid = readCall(tokens, index - 2, style, v.partnerPassed).forcing !== "none";
      const jumpRebid = rank(rebid) > 0 && rebid !== "P" && (() => {
        let lowest = 1;
        while (rank(`${lowest}${rebid[1]}`) <= rank(response)) lowest += 1;
        return levelOf(rebid) > lowest;
      })();
      const newMinor = rebid === "1N" && (strain === "C" || strain === "D") && level === 2;
      if (token === "P" && !forcingRebid && !isGame(rebid)) add("respond-again-pass", [0, jumpRebid ? 9 : 12]);
      else if (!jumpRebid && !forcingRebid && !newMinor && strain === openedSuit && level === 2 && jump === 0) add("respond-preference", [0, 11]);
      else if (!jumpRebid && !forcingRebid && isSuit(strain) && strain === response[1] && level === 2 && jump === 0) add("respond-rebid-suit", [0, 11]);
      else if (rebid === "1N" && isMajor(response[1]!) && token === `3${response[1]}`) add("respond-five-card-major", [10, 37], { [SUIT[strain as Letter]]: [5, 5] });
      else if (!jumpRebid && !forcingRebid && token === "2N") add("respond-2N-invite", [9, 13]);
      else if (!jumpRebid && !forcingRebid && isSuit(strain) && named.has(strain) && level === 3 && !isGame(token) && readCall(tokens, index, style, v.iPassed).forcing === "none") add("respond-invite", [8, 13]);
      continue;
    }

    if (index === 4 && openedSuit && !opponentsActed && partners.length === 1) {
      // Opener's rebid after an uncontested response.
      const response = partners[0]!;
      const oneLevel = rank(response) > 0 && levelOf(response) === 1;
      if (token === "1N") add("rebid-1N", [0, 14]);
      else if (token === "P" && (response === `2${openedSuit}` || response === "1N")) add("rebid-pass", [0, 17]);
      else if (oneLevel && strain === openedSuit && jump === 0 && level === 2) add("rebid-own-suit", [0, 16]);
      else if (oneLevel && isSuit(strain) && response[1] === strain && jump === 0 && level === 2) add("rebid-raise", [0, 16]);
      else if (oneLevel && isSuit(strain) && response[1] === strain && jump === 1) add("rebid-jump-raise", [14, 19]);
      else if (oneLevel && isSuit(strain) && response[1] === strain && level === 4 && jump === 2) add("rebid-game-raise", [16, 22]);
      else if (oneLevel && strain === openedSuit && jump === 1) add("rebid-jump-suit", [14, 21]);
      else if (oneLevel && token === "2N") add("rebid-2N", [17, 20]);
      continue;
    }

    if (index === 8 && openedSuit && !opponentsActed && own.length === 2 && partners.length === 2 && tokens[index - 1] === "P") {
      // Opener declining responder's invitation after a minimum rebid.
      const rebid = own[1]!;
      const invite = partners[1]!;
      const response = partners[0]!;
      const minimum = rank(response) > 0 && levelOf(response) === 1 && (rebid === "1N" || rebid === `2${openedSuit}` || (response[1] !== "N" && rebid === `2${response[1]}`));
      if (token === "P" && minimum && rank(invite) > 0 && !isGame(invite) && readCall(tokens, index - 2, style, v.partnerPassed).forcing === "none" && (invite === "2N" || levelOf(invite) === 3)) add("opener-declines", [0, 14]);
      continue;
    }

    if (index % 2 === 1 && own.length === 0 && partners.length === 0) {
      // The defending side's first action.
      const balancing = before.at(-1) === "P" && before.at(-2) === "P";
      if (token === "1N" && !balancing) add("overcall-1N", [15, 18]);
      else if (isSuit(strain) && !tokens.slice(0, index).some((other, at) => at % 2 !== index % 2 && other[1] === strain) && jump === 0 && level <= 2) add("overcall", [0, 17]);
      else if (isSuit(strain) && jump >= 1 && level <= 3) add("overcall-jump", [0, 11]);
    }
  }
  // A defender who never bid over the opponents' opening: at most 16 points over a one-level opening, 19 over a
  // preempt, and no cap over a strong 2C.
  if (silent && turn % 2 === 1 && opening !== "2C") bounds.push({ rule: "silent-defender", hcp: [0, levelOf(opening) === 1 ? 16 : 19] });
  return bounds;
}

/** The intersection of the ranges; a cap below a proven minimum gives way to the minimum. */
function combine(bounds: readonly Bound[]): { hcp: Range; len: Lengths } {
  let low = 0, high = 37;
  const len: Record<Suit, [number, number]> = { spades: [0, 13], hearts: [0, 13], diamonds: [0, 13], clubs: [0, 13] };
  for (const bound of bounds) {
    if (bound.hcp) { low = Math.max(low, bound.hcp[0]); high = Math.min(high, bound.hcp[1]); }
    for (const suit of SUITS) {
      const range = bound.len?.[suit];
      if (range) { len[suit][0] = Math.max(len[suit][0], range[0]); len[suit][1] = Math.min(len[suit][1], range[1]); }
    }
  }
  for (const suit of SUITS) len[suit][1] = Math.max(len[suit][0], len[suit][1]);
  return { hcp: [low, Math.max(low, high)], len };
}

const count = (cards: readonly Card[], suit: Suit): number => cards.filter((card) => card.suit === suit).length;
const points = (cards: readonly Card[]): number => cards.reduce((total, card) => total + cardHcp(card), 0);

/** The player's belief about all four hands. The player's own hand, and a hand on view, are known exactly. */
export function beliefFrom(context: PlayContext, style: Style): Belief {
  const played = [...(context.tricks ?? []).flat(), ...context.currentTrick];
  const shownSeat = visibleSeat(context);
  const known: Partial<Record<Seat, readonly Card[]>> = { [context.seat]: context.hand, ...(shownSeat ? { [shownSeat]: context.visibleHand! } : {}) };
  const voids = (seat: Seat): Suit[] => SUITS.filter((suit) => [...(context.tricks ?? []), context.currentTrick]
    .some((trick) => trick.some((play, at) => play.seat === seat && at > 0 && trick[0]!.card.suit === suit && play.card.suit !== suit)));
  const seats = SEATS.map((seat) => {
    const own = played.filter((play) => play.seat === seat).map(({ card }) => card);
    const holding = known[seat];
    if (holding) {
      const dealt = [...holding, ...own];
      const len = Object.fromEntries(SUITS.map((suit) => [suit, [count(dealt, suit), count(dealt, suit)]])) as unknown as Lengths;
      return [seat, { hcp: [points(dealt), points(dealt)] as Range, len, played: own, voids: voids(seat) }] as const;
    }
    const { hcp, len } = combine(context.auction ? auctionBounds(context.auction, seat, style) : []);
    const out = voids(seat);
    const lengths = Object.fromEntries(SUITS.map((suit) => {
      const shown = count(own, suit);
      return [suit, out.includes(suit) ? [shown, shown] : [Math.max(len[suit][0], shown), Math.max(shown, len[suit][1])]];
    })) as unknown as Lengths;
    return [seat, { hcp: [Math.max(hcp[0], points(own)), Math.max(points(own), hcp[1])] as Range, len: lengths, played: own, voids: out }] as const;
  });
  const belief = Object.fromEntries(seats) as unknown as Record<Seat, SeatBelief>;
  // The deck holds 40 points and 13 cards of each suit: no hidden hand can hold more than the others leave it.
  const hidden = SEATS.filter((seat) => !known[seat]);
  for (const seat of hidden) {
    const others = SEATS.filter((other) => other !== seat);
    const room = 40 - others.reduce((total, other) => total + belief[other].hcp[0], 0);
    const lengths = Object.fromEntries(SUITS.map((suit) => {
      const left = 13 - others.reduce((total, other) => total + belief[other].len[suit][0], 0);
      const [low, high] = belief[seat].len[suit];
      return [suit, [Math.min(low, left), Math.max(Math.min(low, left), Math.min(high, left))]];
    })) as unknown as Lengths;
    const [low, high] = belief[seat].hcp;
    belief[seat] = { ...belief[seat], hcp: [Math.min(low, room), Math.max(Math.min(low, room), Math.min(high, room))], len: lengths };
  }
  return belief;
}

/** Whether a hand as dealt (the cards it has played plus those it holds) fits a seat's belief, widened by `slack`. */
export function fits(belief: SeatBelief, dealt: readonly Card[], slack: Readonly<{ hcp: number; len: number }> = { hcp: 0, len: 0 }): boolean {
  if (slack.hcp < Infinity) {
    const hcp = points(dealt);
    if (hcp < belief.hcp[0] - slack.hcp || hcp > belief.hcp[1] + slack.hcp) return false;
  }
  if (slack.len === Infinity) return true;
  return SUITS.every((suit) => {
    const length = count(dealt, suit);
    return length >= belief.len[suit][0] - slack.len && length <= belief.len[suit][1] + slack.len;
  });
}

export type Sample = Readonly<{
  layouts: readonly Layout[];
  /** How far the auction's ranges were widened to find the layouts: 0 not at all, 3 auction ignored. */
  loosened: 0 | 1 | 2 | 3;
  tries: number;
}>;
const STEPS: readonly Readonly<{ hcp: number; len: number }>[] = [
  { hcp: 0, len: 0 }, { hcp: 2, len: 1 }, { hcp: Infinity, len: 1 }, { hcp: Infinity, len: Infinity }
];
/** The share of the tries each step may use: most go to the auction's own ranges. */
const SHARE: readonly number[] = [0.7, 0.2, 0.05, 0.05];

/**
 * Up to `count` random layouts of the unseen cards, each consistent with the hand sizes, the suits players have shown
 * out of and the belief. When fewer than half the layouts asked for fit within the tries, the auction's ranges are
 * widened step by step (`loosened`), so a sample is always returned while any layout fits the play.
 */
export function sampleLayouts(context: PlayContext, belief: Belief, options: Readonly<{ count: number; random: () => number; tries?: number }>): Sample | undefined {
  const facts = hiddenFacts(context);
  if (!facts) return undefined;
  const { unseen, hidden, sizes, voids } = facts;
  const shownSeat = visibleSeat(context);
  const base: Partial<Record<Seat, readonly Card[]>> = { [context.seat]: context.hand, ...(shownSeat ? { [shownSeat]: context.visibleHand! } : {}) };
  const budget = options.tries ?? 20_000;
  let tries = 0;
  for (let step = 0; step < STEPS.length; step += 1) {
    const layouts: Layout[] = [];
    const seen = new Set<string>();
    const stepTries = Math.ceil(budget * SHARE[step]!);
    for (let attempt = 0; attempt < stepTries && layouts.length < options.count; attempt += 1) {
      tries += 1;
      const order = unseen.map((_, index) => index);
      for (let index = order.length - 1; index > 0; index -= 1) {
        const other = Math.floor(options.random() * (index + 1));
        [order[index], order[other]] = [order[other]!, order[index]!];
      }
      const hands: Partial<Record<Seat, Card[]>> = {};
      let at = 0, ok = true;
      for (const seat of hidden) {
        const cards = order.slice(at, at + sizes[seat]).map((index) => unseen[index]!);
        at += sizes[seat];
        if (cards.some((card) => voids[seat].has(card.suit)) || !fits(belief[seat], [...belief[seat].played, ...cards], STEPS[step])) { ok = false; break; }
        hands[seat] = cards;
      }
      if (!ok) continue;
      const key = hidden.map((seat) => hands[seat]!.map(cardId).sort().join(",")).join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      layouts.push({ ...base, ...hands } as Layout);
    }
    // Half a sample that fits the auction is better than a full one that does not.
    if (layouts.length >= Math.ceil(options.count / 2) || step === STEPS.length - 1) return { layouts, loosened: step as Sample["loosened"], tries };
  }
  return undefined;
}
