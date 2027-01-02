// @vitest-environment jsdom
import * as ben from "./benBots.js";
import { cleanup, render, waitFor } from "@testing-library/react";
import { SUITS, applyAction, createDeck, createGameState, type Card, type GameState } from "@contractplay/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App.js";
import { answerQuestion, type BotQuestion } from "./botQuestions.js";
import { defaultSoloSetup, saveSoloSetup } from "./soloSetup.js";

// A bot solver that gives declarer ten tricks whatever the layout, once `solving` is done.
let solving: Promise<void>;
vi.mock("./botWorker.js", () => ({
  askBot: (kind: string, details: object) => answerQuestion({ kind, ...details } as BotQuestion, { scoreCards: async (positions) => {
    await solving;
    return positions.map(() => new Map([["any", 3]]));
  } })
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
  solving = Promise.resolve();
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

it.each(["solved", "failed"] as const)("says it is thinking until a slow hint is %s", async (outcome) => {
  let finish!: () => void;
  solving = new Promise((resolve, reject) => { finish = outcome === "solved" ? resolve : () => reject(new Error("worker failed")); });
  saveSoloSetup(window.localStorage, { ...defaultSoloSetup, opponents: "bots", seat: "south", botEngine: "sim" });
  render(<App />);
  const note = () => document.querySelector(".hint-controls p")?.textContent;
  await waitFor(() => expect(note()).toBe("Thinking…"));
  finish();
  await waitFor(() => expect(note()).toMatch(outcome === "solved" ? /^Suggested: 4♥/ : /^Suggested: Pass/));
  expect(document.querySelectorAll(".hint-controls p")).toHaveLength(1);
});

it.each([
  ["4S", /Suggested: 4♠ .*Recommended by BEN/],
  ["1S", /Suggested: Pass .*Expert \(BEN unavailable\)/]
] as const)("asks BEN for a solo hint and rejects illegal calls (%s)", async (bid, expected) => {
  const ask = vi.spyOn(ben, "askBen").mockResolvedValue({ bid });
  try {
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "south", botEngine: "rules", customEngine: "ben" });
    render(<App />);
    await waitFor(() => expect(document.querySelector(".hint-controls p")?.textContent).toMatch(expected));
    expect(ask.mock.calls[0]?.[0].endpoint).toBe("bid");
  } finally {
    ask.mockRestore();
  }
});
