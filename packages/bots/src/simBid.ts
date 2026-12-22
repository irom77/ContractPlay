import { SEATS, impsFor, scoreContract, type Bid, type Contract, type DoubleDummySolver, type Hand, type PlayContext, type PublicBid, type Seat, type Suit, type Vulnerability } from "@contractplay/core";
import { createView, gameLevel, isGame, levelOf, partnerOf, rank, toBid, type Letter, type StrainLetter, type Style, type Token } from "./auction.js";
import { beliefFrom, sampleLayouts } from "./belief.js";
import type { Layout } from "./dd/layouts.js";
import { forcedToBid } from "./meaning.js";
import { seededRandom } from "./random.js";
import { keyCardAsk } from "./reading.js";
import { bidSeed, consistentLayouts, type RuleBidder } from "./replay.js";

/**
 * Game and slam decisions by simulation, for the `sim` engine. At the points where the rule bots most often lose
 * against double-dummy par (Phase 1 of the stronger-bots plan): passing partner's part-score short of game, and
 * passing partner's game short of slam. The bot deals the other three hands to fit the auction, keeping the layouts on
 * which the rules would have made the other players' calls (`replay.ts`), solves each double dummy in the contracts it
 * is choosing between, and changes the rules' call only when another is worth `margin` IMPs a board more on average.
 */

export type SimBidOptions = Readonly<{
  /** Layouts to decide on. */
  samples: number;
  /** Mean IMPs a board bidding on must gain over the rules' call. */
  margin: number;
  /** Layouts that may be dealt and checked against the auction to find them; 1200 by default. */
  deals?: number;
}>;
export const SIM_BID_DEFAULTS = { samples: 20, margin: 0.5, deals: 1200 } as const satisfies SimBidOptions;

export type SimBidSettings = Readonly<{
  options?: SimBidOptions | undefined;
  vulnerability?: Vulnerability | undefined;
  /** The rules the other players bid by; with them, only layouts on which they would have made their calls count. */
  rules?: RuleBidder | undefined;
}>;

export type SimBidChoice = Readonly<{
  call: Bid;
  /** Mean IMPs a board the call gains over the rules' call across the layouts. */
  gain: number;
  layouts: number;
  /** Layouts on which the contract the call leads to makes. */
  makes: number;
}>;

/** What the simulation found: the game or slam that did best against the rules' `over` call, and whether to bid it. */
export type SimBidVerdict = Readonly<{ over: Bid; best: SimBidChoice; worthwhile: boolean }>;

export const SUIT_OF: Readonly<Record<Letter, Suit>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades" };
const STRAIN: Readonly<Record<StrainLetter, Suit | "notrump">> = { ...SUIT_OF, N: "notrump" };

/** The contract a token names for our side: declared by whichever partner first bid the strain (the bidder if neither). */
function contractFor(token: Token, tokens: readonly Token[], seats: readonly Seat[], seat: Seat): Contract {
  const strain = token[1] as StrainLetter;
  const first = tokens.findIndex((other, at) => rank(other) > 0 && other[1] === strain && (seats[at] === seat || seats[at] === partnerOf(seat)));
  return { level: levelOf(token) as Contract["level"], strain: STRAIN[strain], declarer: first >= 0 ? seats[first]! : seat, doubled: 0 };
}

/** Layouts to judge on: those the rules would have bid the same way, or without `rules` any that fit the ranges shown. */
async function likelyLayouts(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, options: SimBidOptions, rules?: RuleBidder): Promise<readonly Layout[]> {
  const { samples, deals = SIM_BID_DEFAULTS.deals } = options;
  if (rules) return consistentLayouts(hand, auction, seat, style, rules, { samples, deals });
  const context: PlayContext = { seat, hand, auction, tricks: [], currentTrick: [], played: [] };
  const sample = sampleLayouts(context, beliefFrom(context, style), { count: samples, random: seededRandom(bidSeed(hand, auction, seat)), tries: 4000 });
  return sample && sample.loosened < 2 ? sample.layouts : [];
}

/** The call the simulation prefers to the rules' `chosen` call, or undefined to keep it. */
export async function simulatedBid(...decision: Parameters<typeof weighGame>): Promise<SimBidChoice | undefined> {
  const verdict = await weighGame(...decision);
  return verdict?.worthwhile ? verdict.best : undefined;
}

/**
 * Weighs game or slam against the rules' `chosen` call by simulation; undefined where it cannot judge. Only for auctions
 * where our side holds the last contract, the next opponent passed, and no one has doubled since.
 */
export async function weighGame(
  hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, chosen: Bid, solver: DoubleDummySolver,
  { options = SIM_BID_DEFAULTS, vulnerability = "None", rules }: SimBidSettings = {}
): Promise<SimBidVerdict | undefined> {
  const v = createView(auction, seat, style, "expert");
  const { tokens } = v;
  const turn = tokens.length;
  if (!v.last || !v.lastIsOurs || tokens[turn - 1] !== "P") return undefined;
  // After our 4NT ask the asker has placed the contract knowing the aces, which the sampled layouts do not.
  if (keyCardAsk(tokens, turn, style)) return undefined;
  const lastAt = tokens.lastIndexOf(v.last);
  if (tokens.slice(lastAt).some((token) => token === "X" || token === "R")) return undefined;
  // The partner whose call is last must be partner: my own last contract would already have been passed out.
  const first = v.auction.findIndex(({ bid }) => bid !== "pass");
  const seats = v.auction.slice(first).map((call) => call.seat);
  if (seats[lastAt] !== partnerOf(seat)) return undefined;
  const legal = (token: Token): boolean => v.legal(token);

  const current = v.last;
  const strain = current[1] as StrainLetter;
  // The contracts to compare: what the rules' call leads to, and the alternatives at this decision.
  let base: Token, alternatives: Token[];
  if (chosen === "pass") {
    base = current;
    if (forcedToBid(auction, seat, style)) return undefined;
    if (!isGame(current)) {
      alternatives = [`${gameLevel(strain)}${strain}`, ...(strain === "C" || strain === "D" ? ["3N"] : [])];
    } else if (levelOf(current) < 6) {
      alternatives = [`6${strain}`];
    } else return undefined;
  } else return undefined;
  // Stopping short of a game the rules chose is not tried: on 1200 Expert auctions the simulation would have stopped in
  // 64, predicting +2.0 IMPs each, but the games made 94% of the time and stopping lost 1.3 IMPs each. The rules read
  // partner's strength there better than the belief's widened minimums do.
  alternatives = alternatives.filter((token) => token === "P" || legal(token));
  if (alternatives.length === 0) return undefined;

  const layouts = await likelyLayouts(hand, auction, seat, style, options, rules);
  // An auction too few layouts fit is outside what the simulation can judge.
  if (layouts.length < Math.ceil(options.samples / 2)) return undefined;

  const contractOf = (token: Token): Contract => contractFor(token === "P" ? current : token, [...tokens, token === "P" ? current : token], [...seats, seat], seat);
  const contracts = [...new Map([base, ...alternatives].map((token) => {
    const contract = contractOf(token);
    return [`${contract.strain}:${contract.declarer}`, contract] as const;
  })).values()];
  const positions = contracts.flatMap((contract) => layouts.map((layout) => ({
    hands: layout, leader: SEATS[(SEATS.indexOf(contract.declarer) + 1) % 4]!, currentTrick: [],
    ...(contract.strain === "notrump" ? {} : { trump: contract.strain })
  })));
  const solved = await solver.scoreCards(positions, { best: true }).catch(() => undefined);
  if (!solved) return undefined;
  // Declarer's tricks in each strain on each layout: the defenders' best lead leaves declarer the rest.
  const tricks = (contract: Contract, layout: number): number | undefined => {
    const scores = solved[contracts.findIndex((other) => other.strain === contract.strain && other.declarer === contract.declarer) * layouts.length + layout];
    return scores && scores.size > 0 ? 13 - Math.max(...scores.values()) : undefined;
  };
  // Our side declares every contract compared, so only its own vulnerability matters: a vulnerable game is worth bidding
  // at slightly lower odds.
  const ours = (contract: Contract, taken: number): number => {
    const score = scoreContract(contract, taken, vulnerability).score;
    return contract.declarer === "north" || contract.declarer === "south" ? score : -score;
  };
  const baseContract = contractOf(base);
  let best: SimBidChoice | undefined;
  for (const token of alternatives) {
    const contract = contractOf(token);
    let total = 0, counted = 0, makes = 0;
    for (let layout = 0; layout < layouts.length; layout += 1) {
      const taken = tricks(contract, layout), baseTaken = tricks(baseContract, layout);
      if (taken === undefined || baseTaken === undefined) continue;
      counted += 1;
      if (taken >= contract.level + 6) makes += 1;
      total += impsFor(ours(contract, taken) - ours(baseContract, baseTaken));
    }
    if (counted < Math.ceil(options.samples / 2)) continue;
    const gain = total / counted;
    if (!best || gain > best.gain) best = { call: token === "P" ? "pass" : toBid(token), gain, layouts: counted, makes };
  }
  return best && { over: chosen, best, worthwhile: best.gain > options.margin };
}
