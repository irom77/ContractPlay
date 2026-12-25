import { highCardPoints } from "@contractplay/bots";
import { expect, it } from "vitest";
import { decisionsAfter, handWeight, hintWeight, sessionWeights, type Decision } from "./assistance.js";
import { playOut, sendOk, tableWithBots } from "./test-helpers.js";
import { viewFor } from "./view.js";

const bid: Decision = { player: "alice", cursor: 0, phase: "bid", hinted: true, auto: false };
const play: Decision = { ...bid, phase: "play" };
it("allows two hints, applies the inclusive 80% threshold independently and exempts weak AutoPlay", () => {
  expect(handWeight([bid, play], 10)).toBe(1);
  expect(handWeight([bid, bid, play], 10)).toBe(.5);
  const manual = { ...play, hinted: false };
  expect(handWeight([play, play, play, manual], 10)).toBe(1);
  expect(handWeight([play, play, play, play, manual], 10)).toBe(.75);
  const auto = { ...manual, auto: true };
  expect(handWeight([auto], 5)).toBe(1);
  expect(handWeight([auto], 6)).toBe(0);
});
it("records private decisions across a rubber deal and skips forced cards", async () => {
  const state = sendOk(sendOk(tableWithBots(), "alice", { type: "setHints", enabled: true }), "alice", { type: "deal" });
  const game = state.game!;
  const card = game.hands.north[0]!;
  expect(decisionsAfter({ ...state, game: { ...game, hands: { ...game.hands, north: [card] } } }, { type: "play", seat: "north", card }, "north")).toEqual([]);
  const end = await playOut(state);
  expect(end.decisions?.filter(d => d.hinted)).toHaveLength(1);
  expect(end.rubberWeights?.[0]?.sum).toBe(1);
  expect(viewFor(end, "alice").seats.north).not.toHaveProperty("hints");
  expect(viewFor(end, "alice").assistance).toBe("Hints");
  expect(viewFor(end, undefined).assistance).toBeUndefined();
});
it("ignores AutoPlay when weighing a loss, but still counts sustained hints", () => {
  const auto = { ...play, hinted: false, auto: true };
  expect(hintWeight([auto])).toBe(1);
  expect(hintWeight([bid, bid, bid, auto])).toBe(.75);
});
it("reports a separate loss weight only when AutoPlay lowered the session weight", () => {
  expect(sessionWeights(undefined)).toEqual({});
  expect(sessionWeights({ sum: 2, lossSum: 2, count: 2 })).toEqual({});
  expect(sessionWeights({ sum: 1.5, lossSum: 1.5, count: 2 })).toEqual({ weight: .75 });
  expect(sessionWeights({ sum: 1, lossSum: 2, count: 2 })).toEqual({ weight: .5, lossWeight: 1 });
  // A rubber already under way before loss weights were tracked.
  expect(sessionWeights({ sum: 1, count: 2 })).toEqual({ weight: .5 });
});
it("tallies an AutoPlay deal as no gain but a full loss", async () => {
  const state = sendOk(tableWithBots(), "alice", { type: "deal" });
  const points = highCardPoints(state.game!.initialDeal.north);
  const auto: Decision = { ...play, hinted: false, auto: true };
  const end = await playOut({ ...state, decisions: [auto] });
  expect(end.rubberWeights?.[0]).toMatchObject({ sum: points > 5 ? 0 : 1, lossSum: 1, count: 1 });
});
