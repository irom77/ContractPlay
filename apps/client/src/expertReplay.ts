import { createBot } from "@contractplay/bots";
import { applyAction, createGameState, playContextFor, type BiddingStyle, type GameAction, type GameState } from "@contractplay/core";

function advance(state: GameState, action: GameAction): GameState {
  const result = applyAction(state, action);
  if (!result.ok) throw Error(result.error.message);
  return result.state;
}

function expert(biddingStyle: BiddingStyle) {
  return createBot({ skill: "expert", partnerSkill: "expert", aggression: "normal", biddingStyle });
}

export async function buildExpertAuction(game: GameState, signal: AbortSignal, biddingStyle: BiddingStyle = "SAYC") {
  let state = createGameState({ deal: game.initialDeal, dealer: game.dealer, vulnerability: game.vulnerability });
  const bot = expert(biddingStyle);
  while (state.phase === "auction") {
    signal.throwIfAborted();
    const seat = state.currentActor;
    const bid = await bot.chooseBid(state.hands[seat], state.auction, seat);
    signal.throwIfAborted();
    state = advance(state, { type: "bid", seat, bid });
  }
  return state;
}

export async function buildExpertReplay(game: GameState, signal: AbortSignal, biddingStyle: BiddingStyle = "SAYC"): Promise<readonly GameState[]> {
  if (game.phase !== "complete" || !game.contract) throw Error("Expected a completed contract");
  let state = createGameState({ deal: game.initialDeal, dealer: game.dealer, vulnerability: game.vulnerability, mode: game.mode ?? "auction" });
  // Rebuild only the calls so the positions contain no future plays or claim.
  for (const action of game.history.actions) {
    if (action.type !== "bid" && action.type !== "chooseContract") break;
    state = advance(state, action);
  }
  return buildExpertPlay(state, signal, biddingStyle);
}

export async function buildExpertPlay(lead: GameState, signal: AbortSignal, biddingStyle: BiddingStyle = "SAYC") {
  let state = lead;
  const bot = expert(biddingStyle);
  const frames = [state];
  for (let i = 0; i < 52; i++) {
    if (state.phase !== "play") throw Error("Unexpected replay phase");
    if (i % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    const seat = state.currentActor;
    const card = await bot.chooseCard(playContextFor(state, seat));
    signal.throwIfAborted();
    state = advance(state, { type: "play", seat, card });
    frames.push(state);
  }
  return frames;
}
