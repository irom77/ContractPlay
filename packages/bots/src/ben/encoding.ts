import { RANKS, SEATS, SUITS, type Bid, type BiddingStyle, type Card, type Hand, type PlayContext, type PublicBid, type Seat, type Vulnerability } from "@contractplay/core";

/**
 * What BEN (`lorserker/ben`, a neural-network bridge engine run as a separate service) is asked, and how its answers are
 * read. A request holds only what the seat to act can see. See `docs/superpowers/plans/2026-11-27-ben-bot-engine.md`.
 */
export type BenEndpoint = "bid" | "lead" | "play";
export type BenRequest = Readonly<{ endpoint: BenEndpoint; params: Readonly<Record<string, string>> }>;

const strains = { C: "clubs", D: "diamonds", H: "hearts", S: "spades", N: "notrump" } as const;
const letter = (name: string): string => name[0]!.toUpperCase();
const ranksDown = [...RANKS].reverse();

/** A hand as `S.H.D.C`, highest card first: `AKQ.T98.765.432`. */
export const benHand = (hand: Hand): string => SUITS.map((suit) =>
  ranksDown.filter((rank) => hand.some((card) => card.suit === suit && card.rank === rank)).join("")).join(".");

const benCall = (bid: Bid): string => bid === "pass" ? "P" : bid === "double" ? "Db" : bid === "redouble" ? "Rd" : `${bid[0]}${letter(bid.slice(1))}`;
/** Single dashes only: BEN reads a double dash anywhere as another notation. */
export const benAuction = (auction: readonly PublicBid[]): string => auction.map(({ bid }) => benCall(bid)).join("-");
/** Cards in the order played, suit then rank: `DQD2D4`. */
export const benCards = (cards: readonly Card[]): string => cards.map((card) => letter(card.suit) + card.rank).join("");

/** BEN's names for the table's system: the one it bids, and the one it takes the other side to play. */
export const benSystems = (style: BiddingStyle): { ourSystem: string; theirSystem: string } =>
  style === "2/1" ? { ourSystem: "BEN-21GF", theirSystem: "BBA-21GF" } : { ourSystem: "SAYC", theirSystem: "SAYC" };

export function benBidRequest(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: BiddingStyle, vulnerability: Vulnerability = "None"): BenRequest {
  return { endpoint: "bid", params: { hand: benHand(hand), seat: letter(seat), dealer: letter(auction[0]?.seat ?? seat), vul: vulnerability, ctx: benAuction(auction), ...benSystems(style) } };
}

export function benPlayRequest(context: PlayContext, style: BiddingStyle): BenRequest {
  const { auction = [], declarer, currentTrick, tricks = [], visibleHand } = context;
  const plays = [...tricks.flat(), ...currentTrick];
  /** BEN wants hands as they were dealt, so a seat's cards already played go back in. */
  const dealt = (seat: Seat, held: Hand): string => benHand([...held, ...plays.filter((play) => play.seat === seat).map((play) => play.card)]);
  const table = { dealer: letter(context.dealer ?? auction[0]?.seat ?? context.seat), vul: context.vulnerability ?? "None", ctx: benAuction(auction), ...benSystems(style) };
  if (!visibleHand || !declarer) return { endpoint: "lead", params: { hand: dealt(context.seat, context.hand), seat: letter(context.seat), ...table } };
  const dummy = SEATS[(SEATS.indexOf(declarer) + 2) % 4]!;
  // Declarer plays dummy's cards, and BEN is asked as declarer for them.
  const [seat, own, shown] = context.seat === dummy ? [declarer, visibleHand, context.hand] : [context.seat, context.hand, visibleHand];
  return { endpoint: "play", params: { hand: dealt(seat, own), dummy: dealt(dummy, shown), seat: letter(seat), ...table, played: benCards(plays.map((play) => play.card)) } };
}

export function parseBenBid(value: unknown): Bid | undefined {
  if (typeof value !== "string") return undefined;
  const call = value.toUpperCase();
  if (call === "PASS" || call === "P" || call === "--") return "pass";
  if (call === "X" || call === "DB") return "double";
  if (call === "XX" || call === "RD") return "redouble";
  return /^[1-7][CDHSN]$/.test(call) ? `${call[0]}${strains[call[1] as keyof typeof strains]}` as Bid : undefined;
}

export function parseBenCard(value: unknown): Card | undefined {
  if (typeof value !== "string" || value.length !== 2) return undefined;
  const suit = SUITS.find((each) => letter(each) === value[0]), rank = RANKS.find((each) => each === value[1]);
  return suit && rank ? { suit, rank } : undefined;
}

