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

export function handWeight(decisions: readonly Decision[], points: number): number {
  if (points > 5 && decisions.some(d => d.auto)) return 0;
  const hints = decisions.filter(d => d.hinted);
  if (hints.length <= 2) return 1;
  const sustained = (["bid", "play"] as const).filter(phase => {
    const total = decisions.filter(d => d.phase === phase).length;
    return total > 0 && hints.filter(d => d.phase === phase).length >= total * 0.8;
  });
  return 1 - sustained.length * 0.25;
}
