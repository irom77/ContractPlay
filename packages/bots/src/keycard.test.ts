import { describe, expect, it } from "vitest";
import { SEATS, SUITS, type Bid, type DoubleDummySolver, type Hand, type PublicBid, type Rank, type Seat } from "@contractplay/core";
import { explainBid, suggestBid } from "./hints.js";
import { askBeforeSlam, keyCardCall } from "./keycard.js";
import { forcedToBid } from "./meaning.js";
import { createBot } from "./player.js";
import { askTrump } from "./reading.js";
import { simulatedBid } from "./simBid.js";

/** A hand written spades.hearts.diamonds.clubs, "-" for a void. */
const cards = (text: string): Hand => text.split(".").flatMap((ranks, suit) => [...ranks.replace("-", "")].map((rank) => ({ suit: SUITS[suit]!, rank: rank as Rank })));
const strain: Readonly<Record<string, string>> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades", N: "notrump" };
const calls = (text: string): PublicBid[] => text.split(" ").map((token, index) => ({
  seat: SEATS[index % 4]!, bid: (token === "P" ? "pass" : token === "X" ? "double" : `${token[0]}${strain[token[1]!]}`) as Bid
}));
const trump = (text: string) => askTrump(text.split(" "), text.split(" ").length - 1, "SAYC");
const call = (hand: string, text: string): Bid | undefined => {
  const auction = calls(text);
  expect(cards(hand)).toHaveLength(13);
  return keyCardCall(cards(hand), auction, SEATS[auction.length % 4]!, "SAYC");
};

/** North raised spades and South asked. */
const ASKED = "1D P 1S P 3S P 4N P";
/** North opened 1S, South raised with Jacoby 2NT and asked. */
const JACOBY = "1S P 2N P 3S P 4N P";

describe("the trump suit 4NT asks in", () => {
  it("is the agreed suit, not the last one named", () => {
    expect(trump("1D P 1S P 3S P 4N")).toBe("S");
    // A splinter and opener's shortness after Jacoby 2NT name no suit of their own.
    expect(trump("1S P 4C P 4N")).toBe("S");
    expect(trump("1H P 2N P 3C P 4N")).toBe("H");
    expect(trump("1H P 2N P 3N P 4N")).toBe("H");
    expect(trump("2H P 2N P 3D P 4N")).toBe("H");
    expect(trump("3H P 4N")).toBe("H");
  });

  it("is none for a quantitative raise of notrump", () => {
    expect(trump("1N P 4N")).toBeUndefined();
    expect(trump("1N P 2C P 2D P 4N")).toBeUndefined();
    expect(trump("1N P 2D P 2H P 4N")).toBeUndefined();
    expect(trump("2C P 2D P 4N")).toBeUndefined();
    expect(trump("1D P 1S P 1N P 4N")).toBeUndefined();
  });
});

describe("answering", () => {
  it("counts the trump king as a key card and shows the queen with two", () => {
    expect(call("AJ84.Q2.KQJ65.K4", ASKED)).toBe("5clubs");
    expect(call("QJ84.K2.KQJ65.K4", ASKED)).toBe("5diamonds");
    expect(call("AK84.Q2.KQJ65.J4", ASKED)).toBe("5hearts");
    expect(call("KQ84.A2.KQJ65.J4", ASKED)).toBe("5spades");
    expect(call("AK84.A2.QJ765.Q4", ASKED)).toBe("5diamonds");
    expect(call("AK84.A2.AJ765.J4", ASKED)).toBe("5clubs");
  });

  it("answers over a double, and leaves it once an opponent bids", () => {
    expect(call("AJ84.Q2.KQJ65.K4", "1D P 1S P 3S P 4N X")).toBe("5clubs");
    expect(call("AJ84.Q2.KQJ65.K4", "1D P 1S P 3S P 4N 5H")).toBeUndefined();
  });

  it("answers the queen ask, and shows a king with the queen", () => {
    expect(call("AJ84.Q2.KQJ65.K4", `${ASKED} 5C P 5D P`)).toBe("5spades");
    expect(call("AQ84.J2.KQJ65.Q4", `${ASKED} 5C P 5D P`)).toBe("6diamonds");
    expect(call("AQ84.K2.QJ765.Q4", `${ASKED} 5C P 5D P`)).toBe("5hearts");
    expect(call("AQ84.J2.QJ765.QJ", `${ASKED} 5C P 5D P`)).toBe("5notrump");
  });

  it("answers the king ask without counting the trump king", () => {
    expect(call("KQ84.A2.KQJ65.K4", `${ASKED} 5S P 5N P`)).toBe("6hearts");
    expect(call("KQ84.A2.QJ765.Q4", `${ASKED} 5S P 5N P`)).toBe("6clubs");
  });

  it("goes on over a sign-off with the higher count", () => {
    expect(call("AK84.A2.AJ765.J4", `${ASKED} 5C P 5S P`)).toBe("6spades");
    expect(call("AJ84.Q2.KQJ65.K4", `${ASKED} 5C P 5S P`)).toBe("pass");
  });

  it("accepts a quantitative 4NT with a maximum only", () => {
    expect(call("A84.K72.KQJ5.A94", "1N P 2C P 2D P 4N P")).toBe("6notrump");
    expect(call("A84.K72.KQ65.K94", "1N P 2C P 2D P 4N P")).toBe("pass");
  });
});

describe("the asker", () => {
  it("signs off with three key cards missing and bids six with one missing", () => {
    // One key card, and one opposite.
    expect(call("AQJ75.KQJ.4.KQJ7", `${ASKED} 5C P`)).toBe("5spades");
    // Three key cards and the queen, one opposite.
    expect(call("AQJ75.AQ4.4.AQJ7", `${ASKED} 5C P`)).toBe("6spades");
  });

  it("asks for the queen when the slam depends on it", () => {
    expect(call("AJ75.AQ43.4.AQJ7", `${ASKED} 5C P`)).toBe("5diamonds");
    expect(call("AJ75.AQ43.4.AQJ7", `${ASKED} 5C P 5D P 5S P`)).toBe("pass");
    expect(call("AJ75.AQ43.4.AQJ7", `${ASKED} 5C P 5D P 5H P`)).toBe("6spades");
    expect(call("AJ75.KQ43.4.AQJ7", `${ASKED} 5H P`)).toBe("5spades");
  });

  it("looks for a grand slam with every key card and the queen", () => {
    expect(call("AK75.AK4.42.AKJ7", `${ASKED} 5C P`)).toBe("5diamonds");
    expect(call("AQ75.AK4.42.AKJ7", `${JACOBY} 5H P`)).toBe("5notrump");
    expect(call("AQ75.AK4.42.AKJ7", `${JACOBY} 5H P 5N P 6D P`)).toBe("7spades");
    expect(call("AQ75.AK4.42.AKJ7", `${JACOBY} 5H P 5N P 6C P`)).toBe("6spades");
  });
});

describe("the sim engine", () => {
  const partner = "AJ84.Q2.KQJ65.K4";
  it("plays key cards with an Expert partner and plain Blackwood otherwise", async () => {
    const auction = calls(ASKED), hand = cards("KQ84.A2.KQJ65.J4");
    const bid = (config: object) => createBot({ skill: "expert", biddingStyle: "SAYC", ...config }).chooseBid(hand, auction, "north");
    expect(await bid({ engine: "sim" })).toBe("5spades");
    expect(await bid({ engine: "sim", partnerSkill: "beginner" })).toBe("5diamonds");
    expect(await bid({})).toBe("5diamonds");
    expect(await bid({ keyCards: true })).toBe("5spades");
  });

  it("asks before a slam only when every reply is safe", () => {
    const auction = calls("1D P 1S P 4S P");
    expect(askBeforeSlam(cards("AJ753.AQ4.4.AQJ7"), auction, "south", "SAYC", "6spades")).toBe(true);
    // A void, another suit, or a game: no ask.
    expect(askBeforeSlam(cards("AJ7532.AQ4.-.AQJ7"), auction, "south", "SAYC", "6spades")).toBe(false);
    expect(askBeforeSlam(cards("AJ753.AQ4.4.AQJ7"), auction, "south", "SAYC", "6notrump")).toBe(false);
    // With hearts agreed a 5S reply is past the sign-off, so the asker needs two key cards.
    const hearts = calls("1D P 1H P 4H P");
    expect(askBeforeSlam(cards("KQ7.A7532.4.KQJ7"), hearts, "south", "SAYC", "6hearts")).toBe(false);
    expect(askBeforeSlam(cards("KQ7.A7532.4.AQJ7"), hearts, "south", "SAYC", "6hearts")).toBe(true);
  });

  it("does not raise the asker's sign-off by simulation", async () => {
    const solver: DoubleDummySolver = { scoreCards: async (positions) => positions.map(() => new Map([["any", 0]])) };
    const auction = calls(`${ASKED} 5C P 5S P`);
    expect(await simulatedBid(cards(partner), auction, "north", "SAYC", "pass", solver)).toBeUndefined();
  });

  it("makes the asks forcing", () => {
    expect(forcedToBid(calls(ASKED), "north", "SAYC")).toMatchObject({ call: "4notrump" });
    expect(forcedToBid(calls(`${ASKED} 5C P 5D P`), "north", "SAYC")).toMatchObject({ call: "5diamonds" });
    expect(forcedToBid(calls(`${ASKED} 5C P 5S P`), "north", "SAYC")).toBeUndefined();
  });
});

describe("explanations", () => {
  const meaning = (text: string, keyCards = true): string => {
    const auction = calls(text);
    return explainBid(auction, auction.length - 1, "SAYC", "expert", "expert", keyCards);
  };
  it("name the key-card calls for a pair that plays them", () => {
    expect(meaning("1D P 1S P 3S P 4N")).toContain("Key-card Blackwood, spades agreed");
    expect(meaning(`${ASKED} 5C`)).toContain("one or four key cards");
    expect(meaning(`${ASKED} 5C P 5D`)).toContain("Asks for the queen of spades");
    expect(meaning(`${ASKED} 5C P 5D P 5S`)).toBe("Denies the queen of spades.");
    expect(meaning(`${ASKED} 5C P 5D P 5H`)).toContain("king of hearts");
    expect(meaning(`${ASKED} 5S P 5N P 6D`)).toBe("Answers the king ask: one side-suit king.");
    expect(meaning("1N P 2C P 2D P 4N")).toContain("Quantitative");
  });

  it("keep plain Blackwood for everyone else", () => {
    expect(meaning("1D P 1S P 3S P 4N", false)).toBe("Blackwood: asks how many aces partner holds.");
    expect(meaning(`${ASKED} 5C`, false)).toContain("no aces");
  });

  it("match the hinted answer", async () => {
    const hint = await suggestBid(cards("KQ84.A2.KQJ65.J4"), calls(ASKED), "north" as Seat, "SAYC", "expert", true);
    expect(hint).toEqual({ bid: "5spades", reason: "Answers key-card Blackwood: two key cards and the queen of spades." });
  });
});
