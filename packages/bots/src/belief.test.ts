import { describe, expect, it } from "vitest";
import { SEATS, SUITS, applyAction, createDeck, createGameState, deal, playContextFor, shuffle, type Card, type Hand, type PlayContext, type PublicBid, type Seat, type Suit } from "@contractplay/core";
import { auctionBounds, beliefFrom, cardHcp, fits, sampleLayouts } from "./belief.js";
import { createBot } from "./player.js";
import { seededRandom } from "./random.js";

const suitNames: Readonly<Record<string, Suit>> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const cards = (text: string): Hand => text.split(" ").filter(Boolean).map((value) => ({ suit: suitNames[value[0]!]!, rank: value[1]! })) as unknown as Hand;
const calls = (dealer: Seat, text: string): PublicBid[] => text.split(" ").map((bid, index) => ({ seat: SEATS[(SEATS.indexOf(dealer) + index) % 4]!, bid: bid as PublicBid["bid"] }));
const hcp = (hand: readonly Card[]) => hand.reduce((total, card) => total + cardHcp(card), 0);
const length = (hand: readonly Card[], suit: Suit) => hand.filter((card) => card.suit === suit).length;

/** West to lead against South's 3NT after 1NT – 3NT. */
function leadAgainst3nt(): PlayContext {
  return {
    seat: "west", declarer: "south", currentTrick: [], played: [], tricks: [],
    contract: { level: 3, strain: "notrump", doubled: 0, declarer: "south" },
    auction: calls("south", "1notrump pass 3notrump pass pass pass"),
    hand: cards("SK S9 S7 S5 S2 HJ H4 D8 D6 D3 C9 C7 C4")
  };
}

describe("beliefFrom", () => {
  it("reads ranges and denials from the auction", () => {
    const belief = beliefFrom(leadAgainst3nt(), "SAYC");
    expect(belief.south.hcp).toEqual([15, 17]);
    for (const suit of SUITS) expect(belief.south.len[suit]).toEqual([2, 5]);
    expect(belief.north.hcp[1]).toBeLessThanOrEqual(15);
    // East never bid over the opponents: a cap, not a point count.
    expect(belief.east.hcp[1]).toBeLessThanOrEqual(16);
    // The leader's own hand is known exactly.
    expect(belief.west.hcp).toEqual([4, 4]);
    expect(belief.west.len.spades).toEqual([5, 5]);
  });

  it("caps a passed hand and records show-outs from the play", () => {
    const context: PlayContext = {
      ...leadAgainst3nt(), auction: calls("east", "pass 1notrump pass 3notrump pass pass pass"),
      hand: cards("S9 S7 S5 S2 HJ H4 D8 D6 D3 C9 C7 C4"),
      visibleHand: cards("SA SQ H9 H8 H7 D7 D5 D4 C8 C6 C5 C3"),
      tricks: [[
        { seat: "west", card: cards("SK")[0]! }, { seat: "north", card: cards("S3")[0]! },
        { seat: "east", card: cards("H2")[0]! }, { seat: "south", card: cards("S4")[0]! }
      ]]
    };
    const belief = beliefFrom(context, "SAYC");
    expect(belief.east.hcp[1]).toBeLessThanOrEqual(12);
    expect(belief.east.voids).toEqual(["spades"]);
    expect(belief.east.len.spades).toEqual([0, 0]);
    expect(belief.east.played).toEqual(cards("H2"));
  });

  it("holds for the hands of bot auctions, call by call", async () => {
    const random = seededRandom(20261221);
    let checked = 0, missed = 0;
    for (let board = 0; board < 300; board += 1) {
      const style = board % 2 ? "2/1" : "SAYC";
      const bot = createBot({ skill: "expert", biddingStyle: style });
      let state = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[board % 4]!, vulnerability: "None" });
      while (state.phase === "auction") {
        const seat = state.currentActor!;
        const result = applyAction(state, { type: "bid", seat, bid: await bot.chooseBid(state.hands[seat], state.auction, seat) });
        if (!result.ok) throw Error(result.error.message);
        state = result.state;
      }
      for (const seat of SEATS) {
        for (const bound of auctionBounds(state.auction, seat, style)) {
          checked += 1;
          const hand = state.hands[seat];
          const outside = (bound.hcp && (hcp(hand) < bound.hcp[0] || hcp(hand) > bound.hcp[1])) ||
            SUITS.some((suit) => bound.len?.[suit] && (length(hand, suit) < bound.len[suit]![0] || length(hand, suit) > bound.len[suit]![1]));
          if (outside) missed += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);
    expect(missed / checked).toBeLessThan(0.02);
  });
});

describe("sampleLayouts", () => {
  it("deals the unseen cards to fit the auction, repeatably", () => {
    const context = leadAgainst3nt();
    const belief = beliefFrom(context, "SAYC");
    const sample = sampleLayouts(context, belief, { count: 40, random: seededRandom(5) })!;
    expect(sample.layouts).toHaveLength(40);
    expect(sample.loosened).toBe(0);
    for (const layout of sample.layouts) {
      expect(layout.west).toEqual(context.hand);
      expect([...layout.north, ...layout.east, ...layout.south, ...layout.west]).toHaveLength(52);
      for (const seat of ["north", "east", "south"] as const) expect(fits(belief[seat], layout[seat])).toBe(true);
    }
    expect(sampleLayouts(context, belief, { count: 40, random: seededRandom(5) })).toEqual(sample);
  });

  it("widens the auction's ranges rather than return nothing", () => {
    const context = leadAgainst3nt();
    const belief = beliefFrom(context, "SAYC");
    // An impossible belief: South with 30 points and North with 30.
    const impossible = { ...belief, south: { ...belief.south, hcp: [30, 30] as const }, north: { ...belief.north, hcp: [30, 30] as const } };
    const sample = sampleLayouts(context, impossible, { count: 10, random: seededRandom(1), tries: 400 })!;
    expect(sample.loosened).toBeGreaterThan(0);
    expect(sample.layouts.length).toBeGreaterThan(0);
  });

  it("never depends on the hidden hands", () => {
    // Two deals that differ only in the hands East cannot see give East the same belief and sample.
    const first = deal(shuffle(createDeck(), seededRandom(9)));
    const auction = calls("north", "1clubs pass 1spades pass 1notrump pass pass pass");
    const leaderContext = (dealt: typeof first) => {
      let state = createGameState({ deal: dealt, dealer: "north", vulnerability: "None" });
      for (const call of auction) {
        const result = applyAction(state, { type: "bid", seat: call.seat, bid: call.bid });
        if (!result.ok) throw Error(result.error.message);
        state = result.state;
      }
      return playContextFor(state);
    };
    const a = leaderContext(first), b = leaderContext({ ...first, south: first.west, west: first.south });
    expect(a.seat).toBe("east");
    const sample = (context: PlayContext) => sampleLayouts(context, beliefFrom(context, "SAYC"), { count: 20, random: seededRandom(3) });
    expect(sample(b)).toEqual(sample(a));
  });
});
