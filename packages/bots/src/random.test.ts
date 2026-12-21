import { describe, expect, it } from "vitest";
import { createDeck, deal, type PlayContext } from "@contractplay/core";
import { contextSeed, seededRandom } from "./random.js";

const hands = deal(createDeck());
const context: PlayContext = {
  seat: "east", hand: hands.east, currentTrick: [], declarer: "north", trump: "hearts",
  auction: [{ seat: "north", bid: "1hearts" }, { seat: "east", bid: "pass" }, { seat: "south", bid: "pass" }, { seat: "west", bid: "pass" }],
  tricks: [], played: []
};

describe("seededRandom", () => {
  it("repeats the same sequence for the same seed and stays in [0, 1)", () => {
    const first = seededRandom(42), second = seededRandom(42);
    const values = Array.from({ length: 100 }, () => first());
    expect(Array.from({ length: 100 }, () => second())).toEqual(values);
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(new Set(values).size).toBe(100);
  });
});

describe("contextSeed", () => {
  it("depends only on what the player can see, not on the order cards are listed in", () => {
    expect(contextSeed({ ...context, hand: [...context.hand].reverse() })).toBe(contextSeed(context));
  });

  it("changes when anything visible changes", () => {
    const seed = contextSeed(context);
    expect(contextSeed({ ...context, seat: "west", hand: hands.west })).not.toBe(seed);
    expect(contextSeed({ ...context, hand: context.hand.slice(1) })).not.toBe(seed);
    expect(contextSeed({ ...context, currentTrick: [{ seat: "east", card: context.hand[0]! }] })).not.toBe(seed);
    expect(contextSeed({ ...context, auction: context.auction!.slice(0, 3) })).not.toBe(seed);
    expect(contextSeed({ ...context, visibleHand: hands.south })).not.toBe(seed);
  });
});
