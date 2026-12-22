import { describe, expect, it } from "vitest";
import { SEATS, SUITS, type Bid, type DoubleDummySolver, type Hand, type PublicBid, type Rank, type Suit } from "@contractplay/core";
import { contestedBid, type ContestedOptions } from "./contested.js";
import { createBot } from "./player.js";

/** A hand written spades.hearts.diamonds.clubs. */
const cards = (text: string): Hand => text.split(".").flatMap((ranks, suit) => [...ranks].map((rank) => ({ suit: SUITS[suit]!, rank: rank as Rank })));
const strain: Readonly<Record<string, string>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades", N: "notrump" };
const calls = (text: string): PublicBid[] => text.split(" ").map((token, index) => ({
  seat: SEATS[index % 4]!, bid: (token === "P" ? "pass" : token === "X" ? "double" : `${token[0]}${strain[token[1]!]}`) as Bid
}));
/** A solver that gives declarer the same tricks in a trump suit on every layout. */
const taking = (tricks: Partial<Record<Suit | "notrump", number>>): DoubleDummySolver => ({
  scoreCards: async (positions) => positions.map(({ trump }) => new Map([["any", 13 - (tricks[trump ?? "notrump"] ?? 0)]]))
});
const expert = createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" });
const rules = (hand: Hand, auction: readonly PublicBid[], seat: PublicBid["seat"]) => expert.chooseBid(hand, auction, seat);
const decide = (hand: string, text: string, solver: DoubleDummySolver, options?: ContestedOptions, vulnerability?: "None" | "NS") => {
  expect(cards(hand)).toHaveLength(13);
  const auction = calls(text);
  return contestedBid(cards(hand), auction, SEATS[auction.length % 4]!, "SAYC", "pass", solver, rules, { options, vulnerability });
};

/** South raised North's hearts with a cue-bid, and the opponents competed to 3S. */
const RAISED = "1H 1S 2S 3S P P";
const RAISER = "72.K853.A4.KJ762";

describe("contestedBid", () => {
  it("bids on in the known fit when that scores better than defending", async () => {
    const choice = await decide(RAISER, RAISED, taking({ spades: 9, hearts: 10 }));
    expect(choice?.call).toBe("4hearts");
    expect(choice!.gain).toBeGreaterThan(5);
    // The same position always gives the same answer.
    expect(await decide(RAISER, RAISED, taking({ spades: 9, hearts: 10 }))).toEqual(choice);
  });

  it("doubles in the pass-out seat when the opponents are too high", async () => {
    expect((await decide(RAISER, RAISED, taking({ spades: 6, hearts: 7 })))?.call).toBe("double");
  });

  it("keeps the rules' pass when nothing gains", async () => {
    expect(await decide(RAISER, RAISED, taking({ spades: 9, hearts: 7 }))).toBeUndefined();
  });

  it("weighs a sacrifice by the vulnerability", async () => {
    const options = { samples: 20, margin: 0.5, deals: 1200 };
    const solver = taking({ spades: 9, hearts: 8 });
    expect((await decide(RAISER, RAISED, solver, options, "None"))?.call).toBe("4hearts");
    expect(await decide(RAISER, RAISED, solver, options, "NS")).toBeUndefined();
  });

  it("never doubles a cue-bid, or doubles before the pass-out seat", async () => {
    const hopeless = taking({ hearts: 2, clubs: 2, spades: 2 });
    expect((await decide("K5.AQJ84.Q73.K62", "1H 2C 2H 3H", hopeless))?.call).not.toBe("double");
    expect((await decide("K5.AQJ84.Q73.K62", "1H 1S 2H 2S", hopeless))?.call).not.toBe("double");
  });

  it("leaves other auctions, and failed solving, to the rules", async () => {
    const solver = taking({ spades: 9, hearts: 13 });
    expect(await decide(RAISER, "P P 1H P P 1S", solver)).toBeUndefined();
    expect(await decide(RAISER, "1H P", solver)).toBeUndefined();
    expect(await decide(RAISER, "P 1S", solver)).toBeUndefined();
    expect(await decide(RAISER, RAISED, { scoreCards: async () => { throw new Error("worker failed"); } })).toBeUndefined();
    expect(await decide(RAISER, RAISED, { scoreCards: async (positions) => positions.map(() => undefined) })).toBeUndefined();
  });
});

describe("the sim Expert in a contested auction", () => {
  const solver = taking({ spades: 9, hearts: 10 });
  const auction = calls(RAISED);
  const bid = (config: Parameters<typeof createBot>[0], services: Parameters<typeof createBot>[1]) => createBot(config, services).chooseBid(cards(RAISER), auction, "south");

  it("simulates only with a solver, and only for an Expert", async () => {
    const sim = { skill: "expert", biddingStyle: "SAYC", engine: "sim" } as const;
    expect(await bid(sim, { doubleDummy: solver })).toBe("4hearts");
    expect(await bid(sim, {})).toBe("pass");
    expect(await bid(sim, { doubleDummy: solver, contested: false })).toBe("pass");
    expect(await bid({ ...sim, engine: "rules" }, { doubleDummy: solver })).toBe("pass");
    expect(await bid({ ...sim, skill: "advanced" }, { doubleDummy: solver })).toBe("pass");
  });

  it("keeps to the bot's temperament", async () => {
    const sim = { skill: "expert", biddingStyle: "SAYC", engine: "sim" } as const;
    expect(await bid({ ...sim, traits: { competing: "cautious" } }, { doubleDummy: solver })).toBe("pass");
    expect(await bid({ ...sim, traits: { doubles: "cautious" } }, { doubleDummy: taking({ spades: 6, hearts: 7 }) })).not.toBe("double");
  });

  it("does not pass out partner's doubled cue-bid", async () => {
    const overcaller = cards("Q5.72.K64.AKJ853"), doubled = calls("1H 2C 2H 3H X");
    expect(await expert.chooseBid(overcaller, doubled, "east")).toBe("4clubs");
    expect(await createBot({ skill: "expert", biddingStyle: "SAYC" }).chooseBid(overcaller, doubled, "east")).toBe("pass");
  });
});
