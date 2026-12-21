import { RANKS, SEATS, cardId, type Card, type DoubleDummyPosition, type DoubleDummySolver, type PlayContext } from "@contractplay/core";
import { beliefFrom, sampleLayouts } from "./belief.js";
import { legal, tricksNeeded } from "./dd/endgame.js";
import { contextSeed, seededRandom } from "./random.js";

/**
 * Card play by sampling (PIMC) for the `sim` engine: deal the unseen cards in ways that fit the auction and the play so
 * far (`belief.ts`), solve every layout double dummy, and play the card that makes or beats the contract most often,
 * then the one that takes the most tricks. Built only from the player's own `PlayContext`.
 *
 * Its known flaws: it assumes it will always guess right later in the hand, and a defender plays as if it could see
 * partner's cards. So the rules card stands unless another card is clearly better on the sample.
 */

export type PimcOptions = Readonly<{
  /** Layouts to sample for each decision. */
  samples: number;
  /** Extra value, in tricks, of making (or beating) the contract on a layout. */
  contractWeight: number;
  /** How much better than the rules card, in that value, another card must be to replace it. */
  margin: Readonly<{ declarer: number; defender: number }>;
}>;

export const PIMC_DEFAULTS: PimcOptions = { samples: 20, contractWeight: 2, margin: { declarer: 0.1, defender: 0.25 } };

export type PimcChoice = Readonly<{
  card: Card;
  /** Layouts solved. */
  layouts: number;
  /** Layouts on which the card makes (or beats) the contract. */
  makes: number;
  /** Mean tricks the card takes from here. */
  tricks: number;
  /** Whether the card replaces the rules card. */
  overrides: boolean;
  /** How far the sample had to loosen the auction's ranges (see `sampleLayouts`). */
  loosened: number;
}>;

const rankOf = (card: Card): number => RANKS.indexOf(card.rank);
const sideOf = (seat: PlayContext["seat"]): number => SEATS.indexOf(seat) % 2;

/**
 * The legal cards that play differently: two cards of a suit are the same when every card ranked between them is in
 * the player's hand or already played. The lowest of each group stands for it.
 */
export function distinctCards(context: PlayContext): Card[] {
  const cards = legal(context);
  const gone = new Set([...(context.tricks ?? []).flat(), ...context.currentTrick].map(({ card }) => cardId(card)));
  const mine = new Set(context.hand.map(cardId));
  const sorted = [...cards].sort((a, b) => a.suit.localeCompare(b.suit) || rankOf(a) - rankOf(b));
  const distinct: Card[] = [];
  for (const card of sorted) {
    const last = distinct.at(-1);
    const between = last?.suit === card.suit
      ? RANKS.slice(rankOf(last) + 1, rankOf(card)).every((rank) => gone.has(cardId({ suit: card.suit, rank })) || mine.has(cardId({ suit: card.suit, rank })))
      : false;
    // `last` stays the group's lowest card only while every card between is the player's own or gone.
    if (between) continue;
    distinct.push(card);
  }
  return distinct;
}

/** Whether `a` and `b` lie in the same group of `distinctCards`. */
function sameGroup(context: PlayContext, a: Card, b: Card): boolean {
  if (a.suit !== b.suit) return false;
  const gone = new Set([...(context.tricks ?? []).flat(), ...context.currentTrick].map(({ card }) => cardId(card)));
  const mine = new Set(context.hand.map(cardId));
  const [low, high] = rankOf(a) < rankOf(b) ? [a, b] : [b, a];
  return RANKS.slice(rankOf(low) + 1, rankOf(high)).every((rank) => gone.has(cardId({ suit: a.suit, rank })) || mine.has(cardId({ suit: a.suit, rank })));
}

/**
 * The sampled card with how it scored, or undefined to leave the choice to the rules: at the opening lead, with only
 * one distinct card, without the contract, or when the sample or the solver fails.
 */
export async function pimcChoice(
  context: PlayContext,
  solver: DoubleDummySolver,
  rulesCard: Card,
  style: "SAYC" | "2/1",
  options: PimcOptions = PIMC_DEFAULTS
): Promise<PimcChoice | undefined> {
  if (!context.tricks || !context.declarer || !context.contract) return undefined;
  if (!context.tricks.length && !context.currentTrick.length) return undefined;
  const need = tricksNeeded(context);
  if (need === undefined) return undefined;
  const choices = distinctCards(context);
  if (choices.length < 2) return undefined;

  const sample = sampleLayouts(context, beliefFrom(context, style), { count: options.samples, random: seededRandom(contextSeed(context)), tries: 20_000 });
  if (!sample?.layouts.length) return undefined;
  const leader = context.currentTrick[0]?.seat ?? context.seat;
  const positions: DoubleDummyPosition[] = sample.layouts.map((hands) => ({ hands, leader, currentTrick: context.currentTrick, ...(context.trump ? { trump: context.trump } : {}) }));
  // A solver that fails (its worker died, say) leaves the turn to the rules rather than stalling the table.
  const solved = await solver.scoreCards(positions).catch(() => undefined);
  if (!solved) return undefined;
  const scored = solved.filter((scores): scores is ReadonlyMap<string, number> => scores !== undefined);
  if (scored.length < Math.ceil(positions.length / 2)) return undefined;

  const stats = new Map<string, { makes: number; tricks: number; value: number }>();
  for (const card of choices) {
    let makes = 0, tricks = 0;
    for (const scores of scored) {
      const score = scores.get(cardId(card));
      if (score === undefined) return undefined;
      tricks += score;
      if (score >= need) makes += 1;
    }
    stats.set(cardId(card), { makes, tricks: tricks / scored.length, value: (tricks + options.contractWeight * makes) / scored.length });
  }
  const rules = choices.find((card) => sameGroup(context, card, rulesCard));
  const best = choices.reduce((top, card) => stats.get(cardId(card))!.value > stats.get(cardId(top))!.value ? card : top);
  const declaring = sideOf(context.seat) === sideOf(context.declarer);
  const margin = declaring ? options.margin.declarer : options.margin.defender;
  const overrides = !rules || stats.get(cardId(best))!.value - stats.get(cardId(rules))!.value > margin;
  // Keep the rules card itself (not just its group's lowest), so play stays natural when nothing is gained.
  const card = overrides ? best : rulesCard;
  const chosen = stats.get(cardId(overrides ? best : rules!))!;
  return { card, layouts: scored.length, makes: chosen.makes, tricks: chosen.tricks, overrides, loosened: sample.loosened };
}
