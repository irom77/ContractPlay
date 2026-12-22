import { SEATS, applyAction, createGameState, impsFor, scoreContract, type Bid, type Contract, type DoubleDummySolver, type Hand, type PlayContext, type PublicBid, type Seat, type Vulnerability } from "@contractplay/core";
import { LETTERS, createView, evaluate, gameLevel, isGame, levelOf, partnerOf, rank, toBid, toToken, type Eval, type Letter, type StrainLetter, type Style, type Token, type View } from "./auction.js";
import { auctionBounds, beliefFrom, fits, sampleLayouts, type Range } from "./belief.js";
import type { Layout } from "./dd/layouts.js";
import { forcedToBid, meaningOf } from "./meaning.js";
import { seededRandom } from "./random.js";
import { keyCardAsk } from "./reading.js";
import { SUIT_OF, bidSeed } from "./simBid.js";

/**
 * Competitive decisions by simulation, for the `sim` engine: when the opponents hold the last contract and our side
 * has bid, whether to pass, double or bid on.
 *
 * The bot deals the unseen hands to fit the auction and keeps the layouts on which the bidding rules would have made
 * every call the other players made. (The ranges alone are too loose here: without that check the gains it predicted
 * came out half as large.) On each layout it makes each candidate call, lets the rules finish the auction, and scores the
 * final contract double dummy, so what partner makes of a double, and what the opponents do next, are simulated too.
 */

export type ContestedOptions = Readonly<{
  /** Layouts to decide on. */
  samples: number;
  /** Mean IMPs a board another call must gain over the rules' call. */
  margin: number;
  /** Layouts that may be dealt and checked against the auction to find them. */
  deals: number;
}>;
export const CONTESTED_DEFAULTS: ContestedOptions = { samples: 20, margin: 1, deals: 1200 };

/** The bidding rules without simulation: the call a seat makes with a hand after an auction. */
export type RuleBidder = (hand: Hand, auction: readonly PublicBid[], seat: Seat) => Promise<Bid>;
export type ContestedChoice = Readonly<{
  call: Bid;
  /** Mean IMPs a board gained over the rules' call. */
  gain: number;
  layouts: number;
  /** Layouts on which the call scores better than the rules' call. */
  better: number;
}>;
/** What the simulation found: the call it prefers to the rules' `over` call, if any, on how many layouts. */
export type ContestedVerdict = Readonly<{ over: Bid; layouts: number; choice?: ContestedChoice }>;

export type ContestedSettings = Readonly<{
  options?: ContestedOptions | undefined;
  vulnerability?: Vulnerability | undefined;
  /** Calls the bot's temperament permits; all of them by default. */
  allowed?: ((call: Bid) => boolean) | undefined;
}>;

/** Whether the hand is inside the points and lengths the call would show partner, so a simulated call never misdescribes. */
function honest(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, call: Token): boolean {
  const { hcp, len } = meaningOf([...auction, { seat, bid: toBid(call) }], auction.length, style);
  return fits({ hcp, len, played: [], voids: [] }, hand);
}

/** The cards partner has promised in a suit. */
const promised = (auction: readonly PublicBid[], seat: Seat, style: Style, suit: Letter): number =>
  Math.max(0, ...auctionBounds(auction, partnerOf(seat), style).map((bound) => (bound.len?.[SUIT_OF[suit]] as Range | undefined)?.[0] ?? 0));

/** The calls worth comparing with the rules' call. */
function candidates(hand: Hand, h: Eval, v: View, auction: readonly PublicBid[], seat: Seat, style: Style): Token[] {
  const { tokens } = v;
  const turn = tokens.length;
  const calls: Token[] = [];
  if (!forcedToBid(auction, seat, style)) calls.push("P");
  // A double only in the pass-out seat, where partner has already had a say; sooner, a double is conventional. Never of
  // a suit our side bid first: that is their cue-bid, not a place they mean to play.
  const strain = v.last![1] as StrainLetter;
  const named = tokens.findIndex((token) => rank(token) > 0 && token[1] === strain);
  if (tokens[turn - 1] === "P" && tokens[turn - 2] === "P" && v.legal("X") && named % 2 !== turn % 2) calls.push("X");
  for (const suit of LETTERS) {
    if (v.theirSuits.includes(suit)) continue;
    const shown = promised(auction, seat, style, suit);
    if (h[suit] < 6 && !(shown >= 3 && h[suit] + shown >= 8)) continue;
    calls.push(v.cheapest(suit), `${gameLevel(suit)}${suit}`);
  }
  if (v.theirSuits.every((suit) => h.stopper(suit))) calls.push(v.cheapest("N"), "3N");
  return [...new Set(calls)].filter((token) => token === "P" || (v.legal(token) && (token === "X" || levelOf(token) <= 5) && honest(hand, auction, seat, style, token)));
}

/** The contract the auction reaches on a layout once `call` is made and the rules bid the rest; undefined when passed out. */
async function finish(layout: Layout, auction: readonly PublicBid[], seat: Seat, call: Bid, rules: RuleBidder): Promise<Contract | undefined> {
  let state = createGameState({ deal: layout, dealer: auction[0]!.seat, vulnerability: "None" });
  for (const next of [...auction, { seat, bid: call }]) {
    const result = applyAction(state, { type: "bid", seat: next.seat, bid: next.bid });
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
  }
  while (state.phase === "auction") {
    const actor = state.currentActor!;
    const result = applyAction(state, { type: "bid", seat: actor, bid: await rules(state.hands[actor], state.auction, actor) });
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
  }
  return state.contract ?? undefined;
}

/** Layouts that fit the auction and on which the rules would have made every call the other three seats made. */
async function consistentLayouts(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, rules: RuleBidder, options: ContestedOptions): Promise<Layout[]> {
  const context: PlayContext = { seat, hand, auction, tricks: [], currentTrick: [], played: [] };
  const belief = beliefFrom(context, style);
  const random = seededRandom(bidSeed(hand, auction, seat));
  const found: Layout[] = [];
  const batch = 100;
  for (let dealt = 0; dealt < options.deals && found.length < options.samples; dealt += batch) {
    const sample = sampleLayouts(context, belief, { count: batch, random, tries: 4000 });
    if (!sample || sample.loosened >= 2) break;
    for (const layout of sample.layouts) {
      let agrees = true;
      // The latest calls say the most about the hands, so they rule a layout out soonest.
      for (let at = auction.length - 1; at >= 0 && agrees; at -= 1) {
        const { seat: caller, bid } = auction[at]!;
        if (caller !== seat) agrees = await rules(layout[caller], auction.slice(0, at), caller) === bid;
      }
      if (agrees && found.push(layout) >= options.samples) break;
    }
  }
  return found;
}

/** The call the simulation prefers to the rules' `chosen` call, or undefined to keep it. */
export async function contestedBid(...decision: Parameters<typeof weighContested>): Promise<ContestedChoice | undefined> {
  return (await weighContested(...decision))?.choice;
}

/**
 * Weighs the rules' `chosen` call against the others by simulation; undefined where it cannot judge. Only where the
 * opponents hold the last contract and our side has already bid or doubled.
 */
export async function weighContested(
  hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, chosen: Bid, solver: DoubleDummySolver, rules: RuleBidder,
  { options = CONTESTED_DEFAULTS, vulnerability = "None", allowed = () => true }: ContestedSettings = {}
): Promise<ContestedVerdict | undefined> {
  const v = createView(auction, seat, style, "expert");
  // Every call must be on record: the auction is replayed from the dealer.
  if (!v.last || v.lastIsOurs || v.auction.length !== auction.length || v.ours.every((token) => token === "P")) return undefined;
  if (keyCardAsk(v.tokens, v.tokens.length, style)) return undefined;
  const base = toToken(chosen);
  if (rank(base) > 0 && levelOf(base) >= 5 && !isGame(v.last)) return undefined;
  const calls = candidates(hand, evaluate(hand), v, auction, seat, style).filter((token) => token !== base && allowed(toBid(token)));
  if (calls.length === 0) return undefined;

  const layouts = await consistentLayouts(hand, auction, seat, style, rules, options);
  const needed = Math.ceil(options.samples / 2);
  if (layouts.length < needed) return undefined;

  // Every position to solve, a layout at a time, so a solver that runs out of time still leaves whole layouts.
  const all = [base, ...calls];
  const positions: Parameters<DoubleDummySolver["scoreCards"]>[0][number][] = [];
  const ends: (Readonly<{ contract: Contract; at: number }> | undefined)[][] = [];
  for (const layout of layouts) {
    const solvedAt = new Map<string, number>();
    const row: (Readonly<{ contract: Contract; at: number }> | undefined)[] = [];
    for (const token of all) {
      const contract = await finish(layout, auction, seat, toBid(token), rules);
      if (!contract) { row.push(undefined); continue; }
      const key = `${contract.strain}:${contract.declarer}`;
      let at = solvedAt.get(key);
      if (at === undefined) {
        at = positions.length;
        solvedAt.set(key, at);
        positions.push({ hands: layout, leader: SEATS[(SEATS.indexOf(contract.declarer) + 1) % 4]!, currentTrick: [], ...(contract.strain === "notrump" ? {} : { trump: contract.strain }) });
      }
      row.push({ contract, at });
    }
    ends.push(row);
  }
  const solved = await solver.scoreCards(positions, { best: true }).catch(() => undefined);
  if (!solved) return undefined;

  const northSouth = seat === "north" || seat === "south";
  const score = (end: Readonly<{ contract: Contract; at: number }> | undefined): number | undefined => {
    if (!end) return 0;
    const scores = solved[end.at];
    if (!scores || scores.size === 0) return undefined;
    // The defenders' best lead leaves declarer the rest.
    const result = scoreContract(end.contract, 13 - Math.max(...scores.values()), vulnerability).score;
    return northSouth ? result : -result;
  };
  const whole = ends.map((row) => row.map(score)).filter((row): row is number[] => row.every((value) => value !== undefined));
  if (whole.length < needed) return undefined;
  let best: ContestedChoice | undefined;
  calls.forEach((token, index) => {
    const gain = whole.reduce((total, row) => total + impsFor(row[index + 1]! - row[0]!), 0) / whole.length;
    const better = whole.filter((row) => row[index + 1]! > row[0]!).length;
    if (gain > options.margin && (!best || gain > best.gain)) best = { call: toBid(token), gain, layouts: whole.length, better };
  });
  return { over: chosen, layouts: whole.length, ...(best ? { choice: best } : {}) };
}
