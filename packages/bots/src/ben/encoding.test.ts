import { SEATS, applyAction, createDeck, createGameState, deal, legalCards, playContextFor, type Card, type GameState, type Hand, type PlayContext, type PublicBid, type Seat, type Suit } from "@contractplay/core";
import { describe, expect, it } from "vitest";
import { benAuction, benBidRequest, benHand, benPlayRequest, benSystems, parseBenBid, parseBenCard } from "./encoding.js";

const suitNames: Readonly<Record<string, Suit>> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
/** Cards written as "SA SK H2". */
const cards = (text: string): Hand => text.split(" ").map((value) => ({ suit: suitNames[value[0]!]!, rank: value[1]! }) as Card);
const calls = (first: Seat, ...bids: PublicBid["bid"][]): PublicBid[] => bids.map((bid, index) => ({ seat: SEATS[(SEATS.indexOf(first) + index) % 4]!, bid }));
const balanced = cards("C2 SA D7 HT S9 SK H8 C4 D6 SQ D5 C3 H9");

/** A deal in 3NT by south, with this many cards played: always the first legal one. */
function played(count: number): GameState {
  let state = createGameState({ deal: deal(createDeck()), dealer: "south", vulnerability: "EW" });
  for (const { seat, bid } of calls("south", "3notrump", "pass", "pass", "pass")) state = next(state, { type: "bid", seat, bid });
  for (let index = 0; index < count; index += 1) {
    const seat = state.currentActor;
    state = next(state, { type: "play", seat, card: legalCards(state.hands[seat], state.currentTrick[0]?.card.suit)[0]! });
  }
  return state;
}
function next(state: GameState, action: Parameters<typeof applyAction>[1]): GameState {
  const result = applyAction(state, action);
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
}
const dealt = deal(createDeck());

describe("BEN encoding", () => {
  it("writes a hand by suit, highest card first, with voids left empty", () => {
    expect(benHand(balanced)).toBe("AKQ9.T98.765.432");
    expect(benHand(createDeck().filter((card) => card.suit === "spades"))).toBe("AKQJT98765432...");
  });

  it("separates the calls with single dashes", () => {
    expect(benAuction(calls("north", "pass", "1spades", "double", "redouble", "1notrump"))).toBe("P-1S-Db-Rd-1N");
    expect(benAuction(calls("north", "pass", "pass"))).toBe("P-P");
    expect(benAuction([])).toBe("");
  });

  it("names the systems BEN knows", () => {
    expect(benSystems("SAYC")).toEqual({ ourSystem: "SAYC", theirSystem: "SAYC" });
    expect(benSystems("2/1")).toEqual({ ourSystem: "BEN-21GF", theirSystem: "BBA-21GF" });
  });

  it("encodes a bid request", () => {
    expect(benBidRequest(balanced, calls("west", "pass"), "north", "SAYC", "Both")).toEqual({ endpoint: "bid", params: {
      hand: "AKQ9.T98.765.432", seat: "N", dealer: "W", vul: "Both", ctx: "P", ourSystem: "SAYC", theirSystem: "SAYC" } });
    expect(benBidRequest(balanced, [], "east", "SAYC").params).toMatchObject({ seat: "E", dealer: "E", vul: "None", ctx: "" });
  });

  it("uses /lead before dummy is shown", () => {
    const request = benPlayRequest(playContextFor(played(0)), "SAYC");
    expect(request).toEqual({ endpoint: "lead", params: { hand: benHand(dealt.west), seat: "W", dealer: "S", vul: "EW", ctx: "3N-P-P-P", ourSystem: "SAYC", theirSystem: "SAYC" } });
  });

  it("encodes a defender's play with every card so far", () => {
    const state = played(2);
    expect(state.currentActor).toBe("east");
    const { endpoint, params } = benPlayRequest(playContextFor(state), "SAYC");
    expect(endpoint).toBe("play");
    expect(params).toMatchObject({ seat: "E", hand: benHand(dealt.east), dummy: benHand(dealt.north) });
    expect(params.played).toBe(state.currentTrick.map(({ card }) => card.suit[0]!.toUpperCase() + card.rank).join(""));
    expect(params.played).toHaveLength(4);
  });

  it("sends full hands late in the play, for every seat", () => {
    for (let count = 20; count < 28; count += 1) {
      const state = played(count), seat = state.currentActor;
      const asking = seat === "north" ? "south" : seat;
      const { params } = benPlayRequest(playContextFor(state), "SAYC");
      expect(params).toMatchObject({ seat: asking[0]!.toUpperCase(), hand: benHand(dealt[asking]), dummy: benHand(dealt.north) });
      expect(params.played).toHaveLength(count * 2);
    }
  });

  it("encodes dummy's turn as declarer", () => {
    const state = played(1);
    expect(state.currentActor).toBe("north");
    expect(benPlayRequest(playContextFor(state), "SAYC").params).toMatchObject({ seat: "S", hand: benHand(dealt.south), dummy: benHand(dealt.north) });
  });

  it("carries nothing about the hands the seat cannot see", () => {
    const context: PlayContext = playContextFor(played(2));
    const text = JSON.stringify(benPlayRequest(context, "SAYC"));
    expect(text).not.toContain(benHand(dealt.south));
    expect(text).not.toContain(benHand(dealt.west));
  });

  it("reads BEN's calls and cards, and nothing else", () => {
    expect(["PASS", "P", "--", "X", "Db", "XX", "Rd", "3N", "1c"].map(parseBenBid)).toEqual(["pass", "pass", "pass", "double", "double", "redouble", "redouble", "3notrump", "1clubs"]);
    expect(["8S", "0N", "", "1", 42, null, undefined, "1SS"].map(parseBenBid)).toEqual(Array(8).fill(undefined));
    expect(["S3", "HT"].map(parseBenCard)).toEqual([{ suit: "spades", rank: "3" }, { suit: "hearts", rank: "T" }]);
    expect(["S1", "Z3", "Sx", "", "S33", 3, null].map(parseBenCard)).toEqual(Array(7).fill(undefined));
  });
});
