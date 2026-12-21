import { RANKS, SEATS, SUITS, type Card, type PlayContext, type Seat, type Suit } from "@contractplay/core";
import { createView, type Letter, type Style } from "./auction.js";
import { beliefFrom, cardHcp, sampleLayouts } from "./belief.js";
import { shownBy } from "./inference.js";
import { contextSeed, seededRandom } from "./random.js";

/**
 * Opening leads that read the auction: partner's suit, the suits declarer and dummy have bid, sequences, and the
 * dangers of leading away from honours against a suit contract. The leader sees only its own hand and the calls.
 */

const LETTER: Readonly<Record<Suit, Letter>> = { spades: "S", hearts: "H", diamonds: "D", clubs: "C" };
const value = (card: Card): number => RANKS.indexOf(card.rank);
const partnerOf = (seat: Seat): Seat => SEATS[(SEATS.indexOf(seat) + 2) % 4]!;

/** What the auction says about the suits: which each player bid naturally, and which partner asked for. */
export type LeadAuction = Readonly<{
  partner: readonly Suit[];
  declarer: readonly Suit[];
  dummy: readonly Suit[];
  /** A suit partner doubled an artificial bid in, asking for its lead. */
  directed?: Suit;
  /** Declarer showed two suits and dummy chose one: dummy is likely short in the other, so trumps should be led. */
  preference: boolean;
}>;

/** Suits a seat bid itself and still showed at least `min` cards in, as the bots read the calls. */
function naturalSuits(context: PlayContext, seat: Seat, style: Style, min: number): Suit[] {
  const auction = context.auction ?? [];
  const named = new Set(auction.filter((call) => call.seat === seat && /^[1-7](clubs|diamonds|hearts|spades)$/.test(call.bid)).map((call) => call.bid.slice(1) as Suit));
  const shown = shownBy(createView(auction, seat, style, "expert"), "me");
  return SUITS.filter((suit) => named.has(suit) && shown.len[LETTER[suit]] >= min);
}

export function readLeadAuction(context: PlayContext, style: Style): LeadAuction | undefined {
  const declarer = context.contract?.declarer ?? context.declarer;
  if (!declarer || !context.auction) return undefined;
  const dummy = partnerOf(declarer);
  const partner = partnerOf(context.seat);
  const auction = context.auction;
  let directed: Suit | undefined;
  auction.forEach((call, index) => {
    if (call.seat !== partner || call.bid !== "double") return;
    const doubled = [...auction.slice(0, index)].reverse().find((other) => other.bid !== "pass");
    const suit = doubled?.bid.match(/^[1-7](clubs|diamonds|hearts|spades)$/)?.[1] as Suit | undefined;
    if (!doubled || !suit || doubled.seat === partner || doubled.seat === context.seat) return;
    // An artificial bid: the bidder did not show the suit it named.
    const shown = shownBy(createView(auction.slice(0, auction.indexOf(doubled) + 1), doubled.seat, style, "expert"), "me");
    if (shown.len[LETTER[suit]] < 3) directed = suit;
  });
  const declarerSuits = naturalSuits(context, declarer, style, 4);
  const dummyBids = auction.filter((call) => call.seat === dummy && /^[1-7](clubs|diamonds|hearts|spades)$/.test(call.bid)).map((call) => call.bid.slice(1) as Suit);
  const trump = context.trump;
  const preference = !!trump && declarerSuits.length >= 2 && declarerSuits.includes(trump) && dummyBids.at(-1) === trump &&
    !naturalSuits(context, dummy, style, 4).includes(trump);
  return { partner: naturalSuits(context, partner, style, 3), declarer: declarerSuits, dummy: naturalSuits(context, dummy, style, 4), ...(directed ? { directed } : {}), preference };
}

/** Whether the top cards of the holding include a run of `size` touching cards from the top (KQJ, QJT...). */
function topRun(cards: readonly Card[]): number {
  let run = 1;
  while (run < cards.length && value(cards[run - 1]!) - value(cards[run]!) === 1) run += 1;
  return run;
}

/** The card to lead from a suit, by standard leads. `cards` is sorted from the highest. */
export function cardToLead(cards: readonly Card[], notrump: boolean, partnerSuit: boolean): Card {
  const top = cards[0]!;
  if (cards.length <= 2) return top;
  const honour = value(top) >= RANKS.indexOf("J");
  const run = topRun(cards);
  const second = cards[1]!, third = cards[2]!;
  // A three-card sequence, or a broken one (KQT, QJ9): lead the top.
  if (honour && (run >= 3 || (run === 2 && value(second) - value(third) === 2))) return top;
  // Two touching honours at the top (AK, KQ, QJ): lead the top one.
  if (honour && run >= 2) return top;
  if (!notrump && top.rank === "A") return top;
  if (notrump && cards.length >= 4 && honour && value(second) >= RANKS.indexOf("T") && value(top) - value(second) === 2 && value(second) - value(third) === 1) {
    // An interior sequence (KJT, AJT, QT9): lead the top of the inner run.
    return second;
  }
  if (partnerSuit && honour) return cards.at(-1)!;
  if (!honour && value(top) < RANKS.indexOf("T") && cards.length === 3) return top;
  return cards.length >= 4 ? cards[3]! : cards.at(-1)!;
}

const sorted = (hand: readonly Card[], suit: Suit): Card[] => hand.filter((card) => card.suit === suit).sort((a, b) => value(b) - value(a));

/** Partner's average length and high-card points in each suit, and the declaring side's average length, over hands that fit the auction. */
export type LeadOutlook = Readonly<Record<Suit, Readonly<{ partnerLength: number; partnerHcp: number; declarerLength: number }>>>;
export const LEAD_SAMPLES = 64;

export function leadOutlook(context: PlayContext, style: Style): LeadOutlook | undefined {
  const sample = sampleLayouts(context, beliefFrom(context, style), { count: LEAD_SAMPLES, random: seededRandom(contextSeed(context)), tries: 20_000 });
  const declarer = context.contract?.declarer ?? context.declarer;
  if (!sample?.layouts.length || !declarer) return undefined;
  const partner = partnerOf(context.seat), dummy = partnerOf(declarer);
  const n = sample.layouts.length;
  return Object.fromEntries(SUITS.map((suit) => {
    let partnerLength = 0, partnerHcp = 0, declarerLength = 0;
    for (const layout of sample.layouts) {
      for (const card of layout[partner]) if (card.suit === suit) { partnerLength += 1; partnerHcp += cardHcp(card); }
      for (const seat of [declarer, dummy]) for (const card of layout[seat]) if (card.suit === suit) declarerLength += 1;
    }
    return [suit, { partnerLength: partnerLength / n, partnerHcp: partnerHcp / n, declarerLength: declarerLength / n }];
  })) as unknown as LeadOutlook;
}

/**
 * The features of leading a suit. Each lead's score is the sum of its features times their weights, which are fitted
 * by least squares to the double-dummy tricks each lead gave away in bot auctions (`scripts/lead-bench.mjs --cache`).
 */
export function leadFeatures(cards: readonly Card[], suit: Suit, context: PlayContext, read: LeadAuction, outlook?: LeadOutlook): Record<string, number> {
  const trump = context.trump;
  const length = cards.length;
  const ranks = cards.map((card) => card.rank).join("");
  const top = cards[0]!;
  const run = topRun(cards);
  const honourTop = value(top) >= RANKS.indexOf("J");
  const partners = read.partner.includes(suit);
  const seen = outlook?.[suit];
  const common: Record<string, number> = {
    directed: read.directed === suit ? 1 : 0, partner: partners ? 1 : 0, declarer: read.declarer.includes(suit) ? 1 : 0,
    dummy: read.dummy.includes(suit) ? 1 : 0, partnerLength: seen?.partnerLength ?? 0, partnerHcp: seen?.partnerHcp ?? 0,
    declarerLength: seen?.declarerLength ?? 0
  };
  const hcp = cards.reduce((total, card) => total + cardHcp(card), 0);
  const outside = context.hand.reduce((total, card) => total + cardHcp(card), 0) - hcp;
  if (!trump) {
    return { ...common, bias: 1, length, long: Math.max(0, length - 4), hcp, sequence: honourTop && run >= 3 ? 1 : 0,
      touching: honourTop && run === 2 ? 1 : 0, short: length <= 2 ? 1 : 0, shortHonour: length <= 2 && honourTop ? 1 : 0,
      ace: ranks.includes("A") ? 1 : 0, king: ranks.includes("K") && !ranks.includes("A") ? 1 : 0, major: suit === "spades" || suit === "hearts" ? 1 : 0,
      combined: Math.max(0, length + common.partnerLength! - 7), honoursInLength: length >= 4 ? hcp : 0,
      exposed: honourTop && run < 2 ? common.declarerLength! : 0, game: (context.contract?.level ?? 0) >= 3 ? length : 0,
      tenace: /^(AQ|AJ|KJ|AT|KT)/.test(ranks) || /^A.Q|^K.J/.test(ranks.slice(0, 3)) && run < 2 ? 1 : 0,
      entries: length >= 5 ? Math.min(8, outside) : 0, outside };
  }
  if (suit === trump) {
    return { trumpBias: 1, trumpLength: length, trumpHonour: honourTop ? 1 : 0, trumpSingleton: length === 1 ? 1 : 0, preference: read.preference ? 1 : 0 };
  }
  const trumps = context.hand.filter((card) => card.suit === trump).length;
  const slam = (context.contract?.level ?? 0) >= 6 ? 1 : 0;
  const ace = top.rank === "A" && !ranks.includes("K") ? 1 : 0;
  return {
    ...common, bias: 1, length, hcp, ak: ranks.includes("AK") ? 1 : 0, sequence: honourTop && run >= 3 && top.rank !== "A" ? 1 : 0,
    kq: ranks.startsWith("KQ") ? 1 : 0, touching: honourTop && run === 2 && top.rank !== "A" && top.rank !== "K" ? 1 : 0,
    ace, aceSlam: ace * slam, aq: ranks.startsWith("AQ") ? 1 : 0, king: top.rank === "K" && ranks[1] !== "Q" ? 1 : 0,
    queen: top.rank === "Q" && ranks[1] !== "J" ? 1 : 0, small: value(top) < RANKS.indexOf("J") ? 1 : 0,
    doubleton: length === 2 ? 1 : 0, singleton: length === 1 && value(top) < RANKS.indexOf("Q") && trumps >= 1 && trumps <= 3 ? 1 : 0,
    singletonHonour: length === 1 && value(top) >= RANKS.indexOf("Q") ? 1 : 0, slam,
    towardPartner: value(top) < RANKS.indexOf("J") ? common.partnerHcp! : 0, ruff: Math.max(0, 2 - common.partnerLength!) * (trumps > 0 ? 1 : 0),
    exposed: (top.rank === "K" || top.rank === "Q") && run < 2 ? common.declarerLength! : 0
  };
}

export type LeadWeights = Readonly<{ notrump: Readonly<Record<string, number>>; suit: Readonly<Record<string, number>> }>;
/**
 * Fitted on about 24,000 Expert auctions (SAYC and 2/1; seeds 20261221, 777001 and 7770003–7770006), ridge 10. The weight of
 * `directed` is set by hand: lead-directing doubles are too rare in bot auctions to fit.
 */
export const LEAD_WEIGHTS: LeadWeights = {
  notrump: {
    partner: 0.034, declarer: -0.064, dummy: 0.009, partnerLength: 0.056, partnerHcp: 0.028, declarerLength: -0.121,
    bias: -0.002, length: 0.036, long: -0.052, hcp: 0.008, sequence: 0.211, touching: 0.09, short: 0.019,
    shortHonour: -0.077, ace: -0.099, king: -0.052, major: 0.029, combined: -0.102, honoursInLength: 0.015,
    exposed: -0.003, game: -0.025, tenace: -0.117, entries: 0.016, outside: -0.016, directed: 0.5
  },
  suit: {
    partner: 0.008, declarer: -0.069, dummy: -0.045, partnerLength: -0.005, partnerHcp: 0.012,
    declarerLength: -0.036, bias: -0.005, length: -0.02, ak: 0.203, sequence: 0.074, kq: 0.083, touching: 0.029,
    ace: 0.002, aceSlam: 0.055, aq: -0.049, king: 0.115, queen: 0.208, small: 0.018, doubleton: 0.036,
    singleton: 0.08, singletonHonour: 0.231, slam: -0.001, ruff: -0.08, exposed: -0.037, trumpBias: -0.388,
    trumpLength: -0.004, trumpHonour: -0.112, trumpSingleton: 0.089, preference: 0.027, directed: 0.5
  }
};

/** How attractive a suit is to lead, given the auction. Higher is better. */
export function suitScore(cards: readonly Card[], suit: Suit, context: PlayContext, read: LeadAuction, w: LeadWeights = LEAD_WEIGHTS, outlook?: LeadOutlook): number {
  if (!cards.length) return -Infinity;
  const weights = context.trump ? w.suit : w.notrump;
  return Object.entries(leadFeatures(cards, suit, context, read, outlook)).reduce((total, [name, x]) => total + x * (weights[name] ?? 0), 0);
}

export type LeadChoice = Readonly<{ card: Card; suit: Suit; why: "directed" | "partner" | "sequence" | "long" | "singleton" | "trump" | "safe" }>;

/** The opening lead, or undefined when it is not the opening lead or the auction is unknown. */
export function leadChoice(context: PlayContext, style: Style, weights: LeadWeights = LEAD_WEIGHTS): LeadChoice | undefined {
  if (context.hand.length !== 13 || context.currentTrick.length || context.visibleHand || (context.tricks?.length ?? 0) > 0) return undefined;
  const read = readLeadAuction(context, style);
  if (!read) return undefined;
  const outlook = leadOutlook(context, style);
  const best = SUITS.map((suit) => ({ suit, cards: sorted(context.hand, suit) }))
    .map((entry) => ({ ...entry, score: suitScore(entry.cards, entry.suit, context, read, weights, outlook) }))
    .filter((entry) => entry.cards.length)
    .sort((a, b) => b.score - a.score || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit))[0];
  if (!best) return undefined;
  const partnerSuit = read.partner.includes(best.suit) || read.directed === best.suit;
  const card = cardToLead(best.cards, !context.trump, partnerSuit);
  const why: LeadChoice["why"] = read.directed === best.suit ? "directed" : read.partner.includes(best.suit) ? "partner"
    : best.suit === context.trump ? "trump" : best.cards.length === 1 && context.trump ? "singleton"
    : topRun(best.cards) >= 2 && value(best.cards[0]!) >= RANKS.indexOf("J") ? "sequence"
    : best.cards.length >= 4 ? "long" : "safe";
  return { card, suit: best.suit, why };
}

export function chooseLead(context: PlayContext, style: Style): Card | undefined {
  return leadChoice(context, style)?.card;
}
