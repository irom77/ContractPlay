import { RANKS, SEATS, SUITS, cardId, type Card, type PlayContext, type Seat } from "@contractplay/core";
import { contextSeed, seededRandom } from "../random.js";
import { hiddenLayouts } from "./layouts.js";
import { scoreMoves, type DdPosition } from "./solver.js";

/**
 * Endgame card play for the `sim` engine: with few tricks left, solve every layout of the unseen cards double dummy
 * and play the card that makes (or beats) the contract on the most layouts, then the one that takes the most tricks on
 * average. It answers only when it can list every layout, and solve them within budget; otherwise the rules card
 * stands. With `minSolved` it also answers when the budget runs out, from the layouts it solved by then.
 */

export const ENDGAME_TRICKS = 5;
export const ENDGAME_MAX_LAYOUTS = 300;
/** Search nodes for one decision across all layouts; a fixed budget keeps the choice the same on every device. */
export const ENDGAME_MAX_NODES = 1_500_000;

export type EndgameOptions = Readonly<{
  /** Search nodes for one decision; missing means `ENDGAME_MAX_NODES`. */
  maxNodes?: number;
  /** Layouts, solved in a random order, that are enough to answer from when the nodes run out; missing means all of them. */
  minSolved?: number;
}>;

/** The card chosen, and how it did on the layouts solved. */
export type EndgameChoice = Readonly<{ card: Card; layouts: number; makes: number; tricks: number }>;

const sideOf = (seat: Seat): number => SEATS.indexOf(seat) % 2;
const code = (card: Card): number => RANKS.indexOf(card.rank) * 4 + SUITS.indexOf(card.suit);

export function legal(context: PlayContext): Card[] {
  const led = context.currentTrick[0]?.card.suit;
  const following = led ? context.hand.filter((card) => card.suit === led) : [];
  return following.length ? following : [...context.hand];
}

/** The layouts in a random order that is always the same for this position, so the first ones are a fair sample. */
function shuffled<T>(layouts: readonly T[], context: PlayContext): T[] {
  const random = seededRandom(contextSeed(context));
  const order = [...layouts];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

function trickWinner(trick: readonly Readonly<{ seat: Seat; card: Card }>[], trump: Card["suit"] | undefined): Seat {
  let best = trick[0]!;
  for (const play of trick) {
    const beatsSuit = play.card.suit === best.card.suit && RANKS.indexOf(play.card.rank) > RANKS.indexOf(best.card.rank);
    if (beatsSuit || (play.card.suit === trump && best.card.suit !== trump)) best = play;
  }
  return best.seat;
}

/**
 * Tricks the player's side still needs from here, counting the trick in progress: to make the contract when declaring,
 * to beat it when defending. Undefined without the contract.
 */
export function tricksNeeded(context: PlayContext): number | undefined {
  const level = context.contract?.level;
  if (level === undefined || !context.declarer || !context.tricks) return undefined;
  const mySide = sideOf(context.seat);
  const won = context.tricks.filter((trick) => sideOf(trickWinner(trick, context.trump)) === mySide).length;
  return (sideOf(context.declarer) === mySide ? level + 6 : 8 - level) - won;
}

/** The endgame card with how it scored, or undefined when the position is outside the endgame or the budget. */
export function endgameChoice(context: PlayContext, preferred?: Card, options: EndgameOptions = {}): EndgameChoice | undefined {
  const { maxNodes = ENDGAME_MAX_NODES, minSolved } = options;
  if (!context.tricks || !context.declarer || context.hand.length === 0 || context.hand.length > ENDGAME_TRICKS) return undefined;
  const choices = legal(context);
  const found = hiddenLayouts(context, { max: ENDGAME_MAX_LAYOUTS });
  if (!found?.complete || !found.layouts.length) return undefined;

  const trump = context.trump;
  const need = tricksNeeded(context);

  const leader = context.currentTrick[0]?.seat ?? context.seat;
  const trick = context.currentTrick.map(({ seat, card }) => ({ seat: SEATS.indexOf(seat), suit: SUITS.indexOf(card.suit), rank: RANKS.indexOf(card.rank) }));
  const makes = new Map(choices.map((card) => [cardId(card), 0]));
  const tricks = new Map(choices.map((card) => [cardId(card), 0]));
  const stats = { nodes: 0 };
  let solved = 0;
  for (const layout of minSolved === undefined ? found.layouts : shuffled(found.layouts, context)) {
    const hands = new Array<number>(16).fill(0);
    SEATS.forEach((seat, index) => { for (const card of layout[seat]) hands[index * 4 + SUITS.indexOf(card.suit)]! |= 1 << RANKS.indexOf(card.rank); });
    const position: DdPosition = { hands, trump: trump ? SUITS.indexOf(trump) : -1, leader: SEATS.indexOf(leader), trick };
    const scores = scoreMoves(position, { maxNodes: maxNodes - stats.nodes, stats });
    if (!scores) {
      if (minSolved === undefined || solved < minSolved) return undefined;
      break;
    }
    solved += 1;
    for (const card of choices) {
      const score = scores.get(code(card));
      if (score === undefined) return undefined;
      tricks.set(cardId(card), tricks.get(cardId(card))! + score);
      if (need !== undefined && score >= need) makes.set(cardId(card), makes.get(cardId(card))! + 1);
    }
  }
  // Most layouts made, then most tricks; ties keep the rules card, else the lowest card in a fixed order.
  const ordered = [...choices].sort((a, b) => cardId(a).localeCompare(cardId(b)));
  const better = (a: Card, b: Card): number => makes.get(cardId(b))! - makes.get(cardId(a))! || tricks.get(cardId(b))! - tricks.get(cardId(a))!;
  const best = ordered.reduce((top, card) => better(card, top) < 0 ? card : top);
  const card = preferred && choices.some((other) => cardId(other) === cardId(preferred)) && better(preferred, best) === 0 ? preferred : best;
  return { card, layouts: solved, makes: makes.get(cardId(card))!, tricks: tricks.get(cardId(card))! / solved };
}

/** The endgame card, or undefined to leave the choice to the rules. */
export function endgameCard(context: PlayContext, preferred?: Card, options?: EndgameOptions): Card | undefined {
  return endgameChoice(context, preferred, options)?.card;
}
