// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { SUITS, applyAction, createDeck, createGameState, type Card, type GameState } from "@contractplay/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App.js";
import { defaultSoloSetup, saveSoloSetup } from "./soloSetup.js";

// A bot solver that gives declarer ten tricks whatever the layout.
vi.mock("./botSolver.js", () => ({
  browserDoubleDummy: () => ({ scoreCards: async (positions: readonly unknown[]) => positions.map(() => new Map([["any", 3]])) })
}));

/** South to call after 1H P 2H P 3H P, with a hand the rules pass. */
function invitedGame(): GameState {
  const south = "874.K952.Q63.J52".split(".").flatMap((ranks, suit) => [...ranks].map((rank) => ({ suit: SUITS[suit]!, rank }) as Card));
  const rest = createDeck().filter((card) => !south.some((own) => own.suit === card.suit && own.rank === card.rank));
  let game = createGameState({ deal: { south, north: rest.slice(0, 13), east: rest.slice(13, 26), west: rest.slice(26) }, dealer: "north", vulnerability: "None" });
  for (const bid of ["1hearts", "pass", "2hearts", "pass", "3hearts", "pass"] as const) {
    const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
    if (!result.ok) throw new Error(result.error.message);
    game = result.state;
  }
  return game;
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("contractplay.hints", "on");
  window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "test-hand", currentGame: invitedGame(), completedHands: [] }));
});
afterEach(cleanup);

it.each([
  ["sim", /^Suggested: 4♥ .*Makes on 20 of 20 likely layouts/],
  ["rules", /^Suggested: Pass (?!.*layouts)/]
] as const)("follows the Expert bots setting in a solo bid hint: %s", async (botEngine, expected) => {
  saveSoloSetup(window.localStorage, { ...defaultSoloSetup, opponents: "bots", seat: "south", botEngine });
  render(<App />);
  await waitFor(() => expect(document.querySelector(".hint-controls p")?.textContent).toMatch(expected));
});
