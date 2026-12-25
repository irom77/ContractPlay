import { legalCards, type GameAction } from "@contractplay/core";
import type { TableState } from "./state.js";

export type Decision = Readonly<{ player: string; cursor: number; phase: "bid" | "play"; hinted: boolean; auto: boolean }>;

export function decisionsAfter(state: TableState, action: GameAction, controller: keyof TableState["seats"]) {
  const decisions = state.decisions ?? [];
  const seat = state.seats[controller];
  const game = state.game!;
  if (seat.kind !== "human" || (seat.standIn && !seat.autoPlay) || (action.type !== "bid" && action.type !== "play")) return decisions;
  if (action.type === "play" && legalCards(game.hands[action.seat], game.currentTrick[0]?.card.suit).length <= 1) return decisions;
  return [...decisions, { player: seat.player, cursor: game.history.cursor, phase: action.type,
    hinted: !seat.autoPlay && (!!seat.hints || state.hintSeen === seat.player), auto: !!seat.autoPlay }];
}

/** One player's running deal weights for a rubber. `lossSum` is absent on tallies begun before it was tracked. */
export type WeightTally = Readonly<{ sum: number; lossSum?: number; count: number }>;

/** The deal's weight for a rating gain: AutoPlay earns nothing unless the hand was weak. */
export function handWeight(decisions: readonly Decision[], points: number): number {
  return points > 5 && decisions.some(d => d.auto) ? 0 : hintWeight(decisions);
}

/** The deal's weight for a rating loss: AutoPlay never softens it, so only sustained Hints count. */
export function hintWeight(decisions: readonly Decision[]): number {
  const hints = decisions.filter(d => d.hinted);
  if (hints.length <= 2) return 1;
  const sustained = (["bid", "play"] as const).filter(phase => {
    const total = decisions.filter(d => d.phase === phase).length;
    return total > 0 && hints.filter(d => d.phase === phase).length >= total * 0.8;
  });
  return 1 - sustained.length * 0.25;
}

/** Average weights for the finished rubber, leaving out full weight and a loss weight that is no different. */
export function sessionWeights(tally: WeightTally | undefined): { weight?: number; lossWeight?: number } {
  if (!tally || tally.sum >= tally.count) return {};
  const { sum, lossSum = sum, count } = tally;
  return { weight: sum / count, ...(lossSum > sum ? { lossWeight: lossSum / count } : {}) };
}
