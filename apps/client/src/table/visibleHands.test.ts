import { describe, expect, it } from "vitest";
import { applyAction, createGameState, legalCards, type Bid, type GameState, type Seat } from "@contractplay/core";
import { withVisibleHands } from "./visibleHands.js";
import { seats } from "./labels.js";

const suits = { north: "spades", east: "hearts", south: "diamonds", west: "clubs" } as const;
const ranks = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"] as const;

/** North opens 1♠ and everyone passes; `cards` are then played, East leading. */
function game(calls: readonly Bid[] = ["1spades", "pass", "pass", "pass"], cards = 0): GameState {
  const deal = Object.fromEntries(seats.map((seat) => [seat, ranks.map((rank) => ({ suit: suits[seat], rank }))])) as unknown as GameState["hands"];
  let state = createGameState({ deal, dealer: "north", vulnerability: "None" });
  for (const bid of calls) { const next = applyAction(state, { type: "bid", seat: state.currentActor, bid }); if (!next.ok) throw new Error(next.error.message); state = next.state; }
  for (let index = 0; index < cards; index += 1) {
    const next = applyAction(state, { type: "play", seat: state.currentActor, card: legalCards(state.hands[state.currentActor], state.currentTrick[0]?.card.suit)[0]! });
    if (!next.ok) throw new Error(next.error.message);
    state = next.state;
  }
  return state;
}
const shown = (state: GameState, viewer: { bottomSeat: Seat; actingSeat?: Seat; showBottomHand: boolean }) =>
  seats.filter((seat) => withVisibleHands(state, viewer).hands[seat].length > 0);

describe("withVisibleHands", () => {
  it("shows only the player's own hand until the opening lead", () => {
    expect(shown(game(["1spades"]), { bottomSeat: "south", showBottomHand: true })).toEqual(["south"]);
    expect(shown(game(), { bottomSeat: "south", showBottomHand: true })).toEqual(["south"]);
  });

  it("adds dummy after the lead, and never the other hands", () => {
    // South is dummy to North.
    expect(shown(game(undefined, 1), { bottomSeat: "north", showBottomHand: true })).toEqual(["north", "south"]);
    expect(shown(game(undefined, 1), { bottomSeat: "east", showBottomHand: true })).toEqual(["east", "south"]);
  });

  it("at a manual table shows the hand to act, and declarer's own while dummy plays", () => {
    expect(shown(game(["1spades"]), { bottomSeat: "south", actingSeat: "east", showBottomHand: false })).toEqual(["east"]);
    expect(shown(game(undefined, 1), { bottomSeat: "north", actingSeat: "south", showBottomHand: false })).toEqual(["north", "south"]);
    expect(shown(game(undefined, 2), { bottomSeat: "north", actingSeat: "west", showBottomHand: false })).toEqual(["south", "west"]);
  });

  it("leaves the game itself untouched", () => {
    const state = game();
    withVisibleHands(state, { bottomSeat: "south", showBottomHand: true });
    expect(state.hands.east).toHaveLength(13);
  });
});
