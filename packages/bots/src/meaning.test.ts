import { describe, expect, it } from "vitest";
import { SEATS, SUITS, applyAction, cardId, createDeck, createGameState, deal, shuffle, type Bid, type DoubleDummySolver, type Hand, type PublicBid, type Seat, type Suit, type Vulnerability } from "@contractplay/core";
import { cardHcp } from "./belief.js";
import { forcedToBid, keepBidding, meaningOf } from "./meaning.js";
import { createBot } from "./player.js";
import { seededRandom } from "./random.js";
import type { RuleBidder } from "./replay.js";
import { simulatedBid } from "./simBid.js";
import { strongPass } from "./strongPass.js";

const suitNames: Readonly<Record<string, Suit>> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const cards = (text: string): Hand => text.split(" ").filter(Boolean).map((value) => ({ suit: suitNames[value[0]!]!, rank: value[1]! })) as unknown as Hand;
const strain: Readonly<Record<string, string>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades", N: "notrump" };
/** An auction written like "1H P 1S P", starting with the dealer. */
const calls = (dealer: Seat, text: string): PublicBid[] => text.split(" ").map((token, index) => ({
  seat: SEATS[(SEATS.indexOf(dealer) + index) % 4]!,
  bid: (token === "P" ? "pass" : token === "X" ? "double" : token === "XX" ? "redouble" : `${token[0]}${strain[token[1]!]}`) as Bid
}));
const last = (auction: readonly PublicBid[]) => meaningOf(auction, auction.length - 1, "SAYC");

describe("meaningOf", () => {
  it("reads ranges and forcing status from the system", () => {
    expect(last(calls("north", "1N"))).toMatchObject({ hcp: [15, 17], forcing: "none", artificial: false });
    expect(last(calls("north", "2C"))).toMatchObject({ forcing: "oneRound", artificial: true });
    // Stayman and transfers ask opener to bid; completing a transfer shows nothing about the suit.
    expect(last(calls("north", "1N P 2C"))).toMatchObject({ forcing: "oneRound", artificial: true });
    expect(last(calls("north", "1N P 2D"))).toMatchObject({ forcing: "oneRound", artificial: true });
    const completed = last(calls("north", "1N P 2D P 2H"));
    expect(completed).toMatchObject({ forcing: "none", artificial: true });
    expect(completed.len.hearts).toEqual([2, 5]);
    // A new suit by an unpassed responder forces one round; two over one forces game in 2/1 only.
    expect(last(calls("north", "1H P 1S"))).toMatchObject({ forcing: "oneRound" });
    expect(last(calls("north", "1S P 2C")).forcing).toBe("oneRound");
    expect(meaningOf(calls("north", "1S P 2C"), 2, "2/1").forcing).toBe("game");
    expect(last(calls("north", "P P 1S P 2C")).forcing).toBe("none");
    // Raises and notrump responses are not forcing; a jump shift forces game.
    expect(last(calls("north", "1H P 2H")).forcing).toBe("none");
    expect(last(calls("north", "1H P 2S")).forcing).toBe("game");
    // The fourth suit asks for more and shows nothing about itself.
    expect(last(calls("north", "1C P 1H P 1S P 2D"))).toMatchObject({ forcing: "oneRound", artificial: true });
    expect(last(calls("north", "1H P 1S P 3S P 4N"))).toMatchObject({ forcing: "oneRound", artificial: true });
    expect(last(calls("north", "1H P 1S P 3S P 4N P 5D"))).toMatchObject({ artificial: true });
  });
});

describe("forcedToBid", () => {
  it("finds the passes that break a forcing call", () => {
    expect(forcedToBid(calls("north", "1H P 1S P"), "north", "SAYC")).toEqual({ call: "1spades", forcing: "oneRound" });
    expect(forcedToBid(calls("north", "1H P 1N P"), "north", "SAYC")).toBeUndefined();
    // The next opponent's bid releases a one-round force.
    expect(forcedToBid(calls("north", "1H P 1S 2C"), "north", "SAYC")).toBeUndefined();
    // A game force lasts until game.
    expect(forcedToBid(calls("north", "1H P 2S P 3C P 3D P"), "south", "SAYC")).toMatchObject({ forcing: "game" });
    expect(forcedToBid(calls("north", "1H P 2S P 3C P 4H P"), "north", "SAYC")).toBeUndefined();
  });

  it("gives a call where the rules would pass", () => {
    const auction = calls("north", "1H P 2S P 3C P 3S P");
    const bid = keepBidding(cards("SA SK SQ ST S9 S2 HQ H3 D7 D4 C8 C5 C2"), auction, "north", "SAYC");
    expect(bid).toBeDefined();
    expect(bid).not.toBe("pass");
    expect(keepBidding(cards("SA SK SQ ST S9 S2 HQ H3 D7 D4 C8 C5 C2"), calls("north", "1H P 1N P"), "north", "SAYC")).toBeUndefined();
  });

  it("holds for the sim engine's auctions: no forcing pass, and calls inside their ranges", async () => {
    const random = seededRandom(20261223);
    let checked = 0, outside = 0, forced = 0;
    for (let board = 0; board < 300; board += 1) {
      const style = board % 2 ? "2/1" : "SAYC";
      const bot = createBot({ skill: "expert", biddingStyle: style, engine: "sim" });
      let state = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[board % 4]!, vulnerability: "None" });
      while (state.phase === "auction") {
        const seat = state.currentActor!;
        const bid = await bot.chooseBid(state.hands[seat], state.auction, seat);
        if (bid === "pass" && forcedToBid(state.auction, seat, style)) forced += 1;
        const result = applyAction(state, { type: "bid", seat, bid });
        if (!result.ok) throw Error(result.error.message);
        state = result.state;
        const meaning = meaningOf(state.auction, state.auction.length - 1, style);
        const hand = state.hands[seat];
        const points = hand.reduce((total, card) => total + cardHcp(card), 0);
        checked += 1;
        if (points < meaning.hcp[0] || points > meaning.hcp[1] || SUITS.some((suit) => {
          const length = hand.filter((card) => card.suit === suit).length;
          return length < meaning.len[suit][0] || length > meaning.len[suit][1];
        })) outside += 1;
      }
    }
    expect(forced).toBe(0);
    expect(checked).toBeGreaterThan(2000);
    // Counted per call, a hand outside its ranges stays outside for the rest of the auction: about 2.5% of calls.
    expect(outside / checked).toBeLessThan(0.04);
  });
});

describe("strongPass", () => {
  it("acts with a strong hand over a one-level opening", () => {
    expect(strongPass(cards("SA SK S4 HA HQ H5 DK D6 D3 CA CJ C7 C2"), calls("east", "1D"), "south", "SAYC")).toBe("double");
    expect(strongPass(cards("SA SK S4 HA HQ H5 DK DQ D3 C9 C8 C7 C2"), calls("east", "1D"), "south", "SAYC")).toBe("1notrump");
    expect(strongPass(cards("SA S4 S3 HQ H5 H2 DK D6 D3 C9 C8 C7 C2"), calls("east", "1D"), "south", "SAYC")).toBeUndefined();
  });

  it("raises partner's 1NT response with 18 or more", () => {
    expect(strongPass(cards("SA SK S4 HA HQ H5 D6 D3 D2 CA CJ C7 C2"), calls("north", "1C P 1N P"), "north", "SAYC")).toBe("2notrump");
    expect(strongPass(cards("SA SK S4 HA HQ H5 DK D6 D3 CA CJ C7 C2"), calls("north", "1C P 1N P"), "north", "SAYC")).toBe("3notrump");
  });
});

describe("simulatedBid", () => {
  /** A solver that gives declarer `tricks(trump)` tricks whatever the layout. */
  const fixed = (tricks: (trump: Suit | undefined) => number): DoubleDummySolver => ({
    async scoreCards(positions) {
      return positions.map((position) => new Map(position.hands[position.leader].map((card) => [cardId(card), 13 - tricks(position.trump)])));
    }
  });
  const hand = cards("SA S7 S4 HK HJ H9 H5 DQ D6 D3 C8 C5 C2");
  const auction = calls("north", "1H P 2H P 3H P");

  it("bids game when the layouts make it", async () => {
    const choice = await simulatedBid(hand, auction, "south", "SAYC", "pass", fixed(() => 10));
    expect(choice).toMatchObject({ call: "4hearts", makes: 20 });
    expect(choice!.gain).toBeGreaterThan(5);
    expect(await simulatedBid(hand, auction, "south", "SAYC", "pass", fixed(() => 10))).toEqual(choice);
  });

  it("keeps the rules' call when game fails, and never stops short of the rules' game", async () => {
    expect(await simulatedBid(hand, auction, "south", "SAYC", "pass", fixed(() => 9))).toBeUndefined();
    expect(await simulatedBid(hand, auction, "south", "SAYC", "4hearts", fixed(() => 9))).toBeUndefined();
  });

  it("bids a game that makes a little under half the time only when our side is vulnerable", async () => {
    // Game makes on 9 of the 20 layouts and is one down on the rest.
    const close: DoubleDummySolver = { scoreCards: async (positions) => positions.map((_, index) => new Map([["any", index % 20 < 9 ? 3 : 4]])) };
    const at = (vulnerability?: Vulnerability) => simulatedBid(hand, auction, "south", "SAYC", "pass", close, { vulnerability });
    for (const vulnerability of ["NS", "Both"] as const) expect(await at(vulnerability)).toMatchObject({ call: "4hearts", makes: 9 });
    for (const vulnerability of ["None", "EW", undefined] as const) expect(await at(vulnerability)).toBeUndefined();
    // The bot passes its table's vulnerability on. The rules decline the invitation with this weaker raise.
    const sim = createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }, { doubleDummy: close });
    const raise = cards("S8 S7 S4 HK H9 H5 H2 DQ D6 D3 CJ C5 C2");
    expect(await sim.chooseBid(raise, auction, "south", "NS")).toBe("4hearts");
    expect(await sim.chooseBid(raise, auction, "south", "EW")).toBe("pass");
  });

  it("judges only layouts on which the rules would have made the other players' calls", async () => {
    const expert = createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" });
    const rules: RuleBidder = (held, prior, seat) => expert.chooseBid(held, prior, seat);
    const dealt = new Set<Readonly<Record<Seat, Hand>>>();
    const watching: DoubleDummySolver = { scoreCards: async (positions) => {
      for (const { hands } of positions) dealt.add(hands);
      return positions.map(() => new Map([["any", 3]]));
    } };
    expect(await simulatedBid(hand, auction, "south", "SAYC", "pass", watching, { rules })).toMatchObject({ call: "4hearts", makes: 20 });
    expect(dealt.size).toBe(20);
    for (const layout of dealt) for (const [at, { seat, bid }] of auction.entries()) {
      if (seat !== "south") expect(await rules(layout[seat], auction.slice(0, at), seat)).toBe(bid);
    }
  });

  it("keeps the rules' call when too few layouts fit the auction", async () => {
    const never: RuleBidder = async () => "7notrump";
    expect(await simulatedBid(hand, auction, "south", "SAYC", "pass", fixed(() => 10), { rules: never })).toBeUndefined();
  });

  it("leaves doubled and opponents' contracts alone", async () => {
    expect(await simulatedBid(hand, calls("north", "1H P 2H P 3H X"), "south", "SAYC", "pass", fixed(() => 10))).toBeUndefined();
    expect(await simulatedBid(hand, calls("east", "1H P 2H P P"), "south", "SAYC", "pass", fixed(() => 10))).toBeUndefined();
  });
});
