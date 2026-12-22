import { cardId, type Card, type Hand, type Seat, type Suit } from "./cards.js";
import type { Bid } from "./history.js";
import type { Contract } from "./game.js";
import type { TrickCard } from "./rules.js";
import type { Vulnerability } from "./types.js";

export type SkillLevel = "beginner" | "intermediate" | "advanced" | "expert";
export type BiddingStyle = "SAYC" | "2/1" | (string & {});
/** How readily a bot bids and how boldly it plays; Normal is the skill level's own rules. */
export type Aggression = "conservative" | "normal" | "aggressive";
export const AGGRESSIONS: readonly Aggression[] = ["conservative", "normal", "aggressive"];
/** How far one trait dial bends a bot's play from its skill's rules; Standard leaves them alone. */
export type TraitLevel = "cautious" | "standard" | "bold";
export const TRAIT_LEVELS: readonly TraitLevel[] = ["cautious", "standard", "bold"];
/**
 * A bot's style, one dial at a time: how lightly it opens, how hard it competes, how wildly it preempts, how often it
 * doubles for penalty, how it leads as a defender, and whether second hand plays high or low.
 */
export type BotTraits = Readonly<{
  openings: TraitLevel;
  competing: TraitLevel;
  preempts: TraitLevel;
  doubles: TraitLevel;
  leads: TraitLevel;
  secondHand: TraitLevel;
}>;
export const TRAIT_NAMES: readonly (keyof BotTraits)[] = ["openings", "competing", "preempts", "doubles", "leads", "secondHand"];
const dials = (levels: Partial<BotTraits>): BotTraits => ({ ...Object.fromEntries(TRAIT_NAMES.map((name) => [name, "standard"])) as BotTraits, ...levels });
/** Each aggressiveness is a setting of the dials, playing exactly as aggressiveness always has. */
export const TRAIT_PRESETS: Readonly<Record<Aggression, BotTraits>> = {
  conservative: dials({ openings: "cautious", competing: "cautious", preempts: "cautious", leads: "cautious", secondHand: "cautious" }),
  normal: dials({}),
  aggressive: dials({ openings: "bold", competing: "bold", leads: "bold", secondHand: "bold" })
};
/**
 * `aggression` is missing from callers that predate it, and then means Normal. `traits` sets single dials over the
 * aggressiveness preset.
 */
/**
 * How a bot chooses its cards. `rules` is the skill level's written rules. `sim` keeps them and adds double-dummy
 * analysis of every layout the play allows once few tricks are left (see `packages/bots/src/dd`). Missing means rules.
 */
export type BotEngine = "rules" | "sim";
export const BOT_ENGINES: readonly BotEngine[] = ["rules", "sim"];
/**
 * `keyCards` says whether this bot and its partner play Roman Key Card Blackwood instead of plain ace-asking
 * Blackwood. Missing means yes for a `sim` Expert whose partner is also Expert, and no otherwise.
 */
export type BotConfig = Readonly<{ skill: SkillLevel; partnerSkill?: SkillLevel; biddingStyle: BiddingStyle; aggression?: Aggression; traits?: Partial<BotTraits>; engine?: BotEngine; keyCards?: boolean }>;

/** The dials a bot plays with: its aggressiveness preset, then each dial its config sets. */
export function resolveTraits(config: Pick<BotConfig, "aggression" | "traits">): BotTraits {
  const set = Object.entries(config.traits ?? {}).filter(([, level]) => level !== undefined);
  return { ...TRAIT_PRESETS[config.aggression ?? "normal"], ...Object.fromEntries(set) };
}
export type PublicBid = Readonly<{ seat: Seat; bid: Bid }>;
export type PlayContext = Readonly<{
  readonly auction?: readonly PublicBid[];
  seat: Seat;
  hand: Hand;
  currentTrick: readonly Readonly<{ seat: Seat; card: Card }>[];
  ledSuit?: Suit;
  trump?: Suit;
  /** The declarer, once the contract is set. */
  declarer?: Seat;
  /**
   * The other hand this player can see: dummy's cards once the opening lead is made, or declarer's own cards when
   * declarer chooses a card from dummy.
   */
  visibleHand?: Hand;
  /** Every card played to the tricks already completed. */
  played?: readonly Card[];
  /** The tricks already completed, in order, each with the seat that played every card. */
  tricks?: readonly (readonly TrickCard[])[];
  /** The final contract, with its level and whether it is doubled, so a player knows how many tricks it needs. */
  contract?: Contract;
  dealer?: Seat;
  vulnerability?: Vulnerability;
}>;

export interface BotPlayer {
  readonly config: BotConfig;
  /** `vulnerability` is optional: only the `sim` engine reads it, for its competitive decisions. */
  chooseBid(hand: Hand, auction: readonly PublicBid[], seat: Seat, vulnerability?: Vulnerability): Promise<Bid>;
  chooseCard(context: PlayContext): Promise<Card>;
}

export interface Solver {
  recommendPlays(context: PlayContext): Promise<readonly Card[]>;
}

/** One complete layout of the remaining cards, with the trick in progress, for a double-dummy solver to score. */
export type DoubleDummyPosition = Readonly<{
  /** Every seat's remaining cards, without the cards already played to the trick in progress. */
  hands: Readonly<Record<Seat, Hand>>;
  trump?: Suit;
  /** The seat that led the trick in progress (or leads next when it is empty). */
  leader: Seat;
  currentTrick: readonly TrickCard[];
}>;

/**
 * A double-dummy solver the `sim` engine can be given: the bots package stays platform-neutral, and each host plugs in
 * what it has (WASM DDS in the browser or Node, or the pure-TS engine).
 */
export interface DoubleDummySolver {
  /**
   * For each position, the tricks the side to play takes from here, the trick in progress included, after each of its
   * legal cards, keyed by `cardId`. A position it could not solve (out of time or budget) is undefined. With `best`,
   * the solver may score only the best card (or cards), which is much faster for a full deal: enough for a caller that
   * needs only the most tricks the side to play can take.
   */
  scoreCards(positions: readonly DoubleDummyPosition[], options?: Readonly<{ best?: boolean }>): Promise<readonly (ReadonlyMap<string, number> | undefined)[]>;
}

export async function requestHint(context: PlayContext, solver?: Solver): Promise<readonly Card[]> {
  const legalCards = context.ledSuit && context.hand.some((card) => card.suit === context.ledSuit)
    ? context.hand.filter((card) => card.suit === context.ledSuit)
    : context.hand;
  if (!solver) return legalCards;
  const legalIds = new Set(legalCards.map(cardId));
  return (await solver.recommendPlays(context)).filter((card) => legalIds.has(cardId(card)));
}
