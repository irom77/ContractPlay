import { createBot } from "@contractplay/bots";
import { applyAction, createGameState, playContextFor, type BiddingStyle, type GameAction, type GameState } from "@contractplay/core";

export async function buildExpertReplay(game: GameState, signal: AbortSignal, biddingStyle: BiddingStyle = "SAYC"): Promise<readonly GameState[]> {
  if (game.phase !== "complete" || !game.contract) throw Error("Expected a completed contract");
  let state = createGameState({ deal: game.initialDeal, dealer: game.dealer, vulnerability: game.vulnerability, mode: game.mode ?? "auction" });
  function advance(action: GameAction): GameState {
    const result = applyAction(state, action);
    if (!result.ok) throw Error(result.error.message);
    return result.state;
  }

  // Rebuild only the calls so the positions contain no future plays or claim.
  for (const action of game.history.actions) {
    if (action.type !== "bid" && action.type !== "chooseContract") break;
    state = advance(action);
  }
  const bot = createBot({ skill: "expert", partnerSkill: "expert", aggression: "normal", biddingStyle });
  const frames = [state];
  for (let i = 0; i < 52; i++) {
    if (state.phase !== "play") throw Error("Unexpected replay phase");
    if (i % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    const seat = state.currentActor;
    const card = await bot.chooseCard(playContextFor(state, seat));
    signal.throwIfAborted();
    state = advance({ type: "play", seat, card });
    frames.push(state);
  }
  return frames;
}
