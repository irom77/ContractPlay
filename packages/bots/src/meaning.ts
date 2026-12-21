import { SUITS, type Bid, type Hand, type PublicBid, type Seat, type Suit } from "@contractplay/core";
import { LETTERS, createView, evaluate, gameLevel, isGame, isMajor, isSuit, levelOf, rank, toBid, toToken, type Letter, type Style, type Token } from "./auction.js";
import { auctionBounds, type Range } from "./belief.js";
import { shownBy } from "./inference.js";
import { natural, readCall, type Forcing, type Reading } from "./reading.js";

export { readCall, type Forcing } from "./reading.js";

/**
 * What a call means in the bots' system: the points and suit lengths the caller has shown with it (together with the
 * calls before it), and whether partner may pass it. The ranges are the same ones the belief state reads
 * (`auctionBounds`), so bidding, sampling and the conformance check share one reading of the auction.
 */

export type BidMeaning = Readonly<{
  call: Bid;
  seat: Seat;
  /** Points and suit lengths the caller has shown by now, this call included. */
  hcp: Range;
  len: Readonly<Record<Suit, Range>>;
  forcing: Forcing;
  /** Says nothing about the suit named (an ask, a transfer, a cue-bid or a conventional reply). */
  artificial: boolean;
  /** Names of the bound rules that apply, for the conformance report. */
  rules: readonly string[];
}>;

/** The live tokens (from the opening on) for the auction up to and including `index`, plus where `index` falls. */
function liveTokens(auction: readonly PublicBid[], index: number): Readonly<{ tokens: readonly Token[]; at: number; passedHand: boolean }> | undefined {
  const seat = auction[index]!.seat;
  const view = createView(auction.slice(0, index), seat, "SAYC", "expert");
  if (view.tokens.length === 0) return undefined;
  return { tokens: [...view.tokens, toToken(auction[index]!.bid)], at: view.tokens.length, passedHand: view.iPassed };
}

/** The meaning of the call at `index` of a recorded auction. */
export function meaningOf(auction: readonly PublicBid[], index: number, style: Style): BidMeaning {
  const { seat, bid } = auction[index]!;
  const bounds = auctionBounds(auction.slice(0, index + 1), seat, style);
  let low = 0, high = 37;
  const len = Object.fromEntries(SUITS.map((suit) => [suit, [0, 13]])) as unknown as Record<Suit, [number, number]>;
  for (const bound of bounds) {
    if (bound.hcp) { low = Math.max(low, bound.hcp[0]); high = Math.min(high, bound.hcp[1]); }
    for (const suit of SUITS) {
      const range = bound.len?.[suit];
      if (range) { len[suit][0] = Math.max(len[suit][0], range[0]); len[suit][1] = Math.min(len[suit][1], range[1]); }
    }
  }
  const live = liveTokens(auction, index);
  const read = live ? readCall(live.tokens, live.at, style, live.passedHand) : bid === "pass" ? natural() : readCall([toToken(bid)], 0, style, false);
  return { call: bid, seat, hcp: [low, Math.max(low, high)], len, ...read, rules: bounds.map((bound) => bound.rule) };
}

/**
 * Whether `seat` may pass now. Returns the forcing call that obliges it to bid, or undefined when a pass is allowed:
 * partner's last call forces one round and the next opponent passed, or the partnership is in a game force below
 * game and the opponents are silent since.
 */
export function forcedToBid(auction: readonly PublicBid[], seat: Seat, style: Style): Readonly<{ call: Bid; forcing: Forcing }> | undefined {
  const view = createView(auction, seat, style, "expert");
  const { tokens } = view;
  const turn = tokens.length;
  if (turn < 2 || tokens[turn - 1] !== "P") return undefined;
  // The other passes that close an auction: if partner's call was the last bid and both opponents and I would pass, it ends.
  const read = (at: number): Reading => readCall(tokens, at, style, at % 4 === turn % 4 ? view.iPassed : view.partnerPassed);
  const partnerCall = tokens[turn - 2]!;
  if (partnerCall !== "P" && read(turn - 2).forcing !== "none") return { call: toBid(partnerCall), forcing: read(turn - 2).forcing };
  // A game force still running: the last contract is ours, below game, and the opponents have not bid since it began.
  const last = [...tokens].map((token, at) => ({ token, at })).reverse().find(({ token }) => rank(token) > 0);
  if (!last || last.at % 2 !== turn % 2 || isGame(last.token) || tokens.some((token) => token === "X" || token === "R")) return undefined;
  for (let at = turn % 2; at < turn; at += 2) {
    if (tokens[at] === "P" || read(at).forcing !== "game") continue;
    if (tokens.slice(at + 1).some((token, offset) => (at + 1 + offset) % 2 !== turn % 2 && token !== "P")) continue;
    return { call: toBid(tokens[at]!), forcing: "game" };
  }
  return undefined;
}

/**
 * A call for a bot that is about to pass a forcing call (see `forcedToBid`): game in a known fit or notrump in a game
 * force; otherwise the cheapest natural description (a long suit, support for partner's suit, notrump, the longest
 * suit). Undefined when a pass is allowed.
 */
export function keepBidding(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style): Bid | undefined {
  const forced = forcedToBid(auction, seat, style);
  if (!forced) return undefined;
  const h = evaluate(hand);
  const v = createView(auction, seat, style, "expert");
  const partner = shownBy(v, "partner");
  const legal = (token: Token): Bid | undefined => token !== "P" && v.legal(token) ? toBid(token) : undefined;
  const fits = LETTERS.filter((suit) => h[suit] + partner.len[suit] >= 8 && partner.len[suit] > 0)
    .sort((a, b) => (isMajor(b) ? 1 : 0) - (isMajor(a) ? 1 : 0) || h[b] + partner.len[b] - h[a] - partner.len[a]);
  if (forced.forcing === "game") {
    for (const suit of fits.filter(isMajor)) { const game = legal(`${gameLevel(suit)}${suit}`); if (game) return game; }
    const notrump = legal("3N");
    if (notrump) return notrump;
    for (const suit of fits) { const game = legal(`${gameLevel(suit)}${suit}`); if (game) return game; }
  }
  const partnerSuit = [...v.partners].reverse().map((token) => token[1]).find((strain): strain is Letter => isSuit(strain) && !v.theirSuits.includes(strain));
  const long = h.byLength.find((suit) => h[suit] >= 5 && !v.theirSuits.includes(suit));
  const support = partnerSuit && h[partnerSuit] >= 3 ? partnerSuit : undefined;
  const candidates = [long && v.cheapest(long), support && v.cheapest(support), v.cheapest("N"), v.cheapest(h.byLength[0]!)];
  for (const token of candidates) {
    if (!token) continue;
    const bid = legal(token);
    if (bid && levelOf(token) <= 5) return bid;
  }
  return undefined;
}
