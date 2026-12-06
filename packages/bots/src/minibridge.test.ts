import { describe, expect, it } from "vitest";
import type { Card, Hand } from "@contractplay/core";
import { chooseMiniBridgeContract } from "./minibridge.js";

const cards = (suit: Card["suit"], count: number): Card[] =>
  ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"].slice(0, count).map((rank) => ({ suit, rank: rank as Card["rank"] }));
const hand = (lengths: readonly [number, number, number, number]): Hand => [
  ...cards("spades", lengths[0]), ...cards("hearts", lengths[1]), ...cards("diamonds", lengths[2]), ...cards("clubs", lengths[3])
];

describe("MiniBridge bot contract choice", () => {
  it("prefers an eight-card major fit over a minor fit", () => {
    expect(chooseMiniBridgeContract(hand([5, 2, 2, 4]), hand([3, 2, 3, 5]), 20)).toEqual({ level: 1, strain: "spades" });
  });

  it("uses no-trump when neither partnership has an eight-card fit", () => {
    expect(chooseMiniBridgeContract(hand([4, 4, 3, 2]), hand([3, 3, 3, 4]), 20)).toEqual({ level: 1, strain: "notrump" });
  });

  it("chooses game at 25 partnership HCP and part-score below it", () => {
    const declarer = hand([5, 2, 2, 4]);
    const dummy = hand([3, 2, 3, 5]);
    expect(chooseMiniBridgeContract(declarer, dummy, 24)).toEqual({ level: 1, strain: "spades" });
    expect(chooseMiniBridgeContract(declarer, dummy, 25)).toEqual({ level: 4, strain: "spades" });
  });
});
