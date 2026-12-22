import { describe, expect, it } from "vitest";
import { SEATS, cardId, type Card, type Contract, type Hand, type PlayContext, type PublicBid, type Seat, type Suit } from "@contractplay/core";
import { cardToLead, chooseLead, leadChoice, readLeadAuction } from "./lead.js";
import { suggestPlay } from "./hints.js";
import { createBot, ONLINE_BOT } from "./player.js";

const suitNames: Readonly<Record<string, Suit>> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const cards = (text: string): Hand => text.split(" ").filter(Boolean).map((value) => ({ suit: suitNames[value[0]!]!, rank: value[1]! })) as unknown as Hand;
const card = (text: string): Card => cards(text)[0]!;
const calls = (dealer: Seat, text: string): PublicBid[] => text.split(" ").map((bid, index) => ({ seat: SEATS[(SEATS.indexOf(dealer) + index) % 4]!, bid: bid as PublicBid["bid"] }));

/** The opening leader's view: `seat` leads against `contract` after `auction`. */
function leading(seat: Seat, hand: string, dealer: Seat, auction: string, contract: Contract): PlayContext {
  return {
    seat, hand: cards(hand), currentTrick: [], played: [], tricks: [], declarer: contract.declarer, contract,
    ...(contract.strain === "notrump" ? {} : { trump: contract.strain }), auction: calls(dealer, auction)
  };
}
const contract = (level: Contract["level"], strain: Contract["strain"], declarer: Seat): Contract => ({ level, strain, doubled: 0, declarer });

describe("reading the auction for the lead", () => {
  it("finds partner's suit and the suits declarer and dummy bid", () => {
    const context = leading("west", "S8 S4 S2 HQ H7 H5 D9 D7 D3 CJ C8 C6 C2", "north",
      "1diamonds 1hearts 1spades pass 2spades pass 4spades pass pass pass", contract(4, "spades", "south"));
    // Dummy's 1♦ opening promised only three diamonds; its raise showed four spades.
    expect(readLeadAuction(context, "SAYC")).toMatchObject({ partner: ["hearts"], declarer: ["spades"], dummy: ["spades"] });
  });

  it("notices a double of an artificial bid asking for a lead", () => {
    // West doubles South's Stayman 2♣; East leads against North's 3NT.
    const context = leading("east", "S8 S4 S2 HQ H7 H5 D9 D7 D3 CJ C8 C6 C2", "north",
      "1notrump pass 2clubs double 2spades pass 3notrump pass pass pass", contract(3, "notrump", "north"));
    expect(readLeadAuction(context, "SAYC")?.directed).toBe("clubs");
    expect(chooseLead(context, "SAYC")).toEqual(card("C2"));
  });
});

describe("chooseLead", () => {
  it("leads partner's overcalled suit, top of a doubleton", () => {
    const context = leading("west", "S8 S4 S2 HQ H7 D9 D7 D5 D3 CJ C8 C6 C2", "north",
      "1diamonds 1hearts pass pass 2diamonds pass pass pass", contract(2, "diamonds", "north"));
    expect(chooseLead(context, "SAYC")).toEqual(card("HQ"));
    expect(leadChoice(context, "SAYC")?.why).toBe("partner");
  });

  it("leads the top of a sequence against notrump", () => {
    const context = leading("west", "SK SQ SJ S5 S2 H7 H4 D8 D6 D3 C9 C7 C4", "south",
      "1notrump pass 3notrump pass pass pass", contract(3, "notrump", "south"));
    expect(chooseLead(context, "SAYC")).toEqual(card("SK"));
  });

  it("never underleads an ace against a suit contract", () => {
    const context = leading("west", "S7 S3 HA H9 H6 H4 DQ D8 D5 C9 C7 C6 C2", "south",
      "1spades pass 2spades pass 4spades pass pass pass", contract(4, "spades", "south"));
    const lead = chooseLead(context, "SAYC")!;
    expect(lead.suit === "hearts" ? lead.rank : "A").toBe("A");
  });

  it("chooses cards by standard leads", () => {
    expect(cardToLead(cards("SK SQ ST S4"), true, false)).toEqual(card("SK"));
    expect(cardToLead(cards("SK SJ ST S4"), true, false)).toEqual(card("SJ"));
    expect(cardToLead(cards("SK S9 S7 S4 S2"), true, false)).toEqual(card("S4"));
    expect(cardToLead(cards("SA S9 S7 S4"), false, false)).toEqual(card("SA"));
    expect(cardToLead(cards("SK S7 S4"), false, true)).toEqual(card("S4"));
    expect(cardToLead(cards("S8 S7 S4"), false, false)).toEqual(card("S8"));
    expect(cardToLead(cards("SQ S2"), false, false)).toEqual(card("SQ"));
  });

  it("only makes the opening lead, and only with the auction", () => {
    const context = leading("west", "SK SQ SJ S5 S2 H7 H4 D8 D6 D3 C9 C7 C4", "south",
      "1notrump pass 3notrump pass pass pass", contract(3, "notrump", "south"));
    expect(chooseLead(Object.fromEntries(Object.entries(context).filter(([key]) => key !== "auction")) as PlayContext, "SAYC")).toBeUndefined();
    expect(chooseLead({ ...context, currentTrick: [{ seat: "north", card: card("H2") }] }, "SAYC")).toBeUndefined();
  });

  it("is the sim engine's lead, and repeats exactly; the rules engine keeps its own", async () => {
    const context = leading("east", "S9 S8 S4 HK HJ H7 H3 D9 D6 CQ C8 C7 C2", "west",
      "pass 1spades pass 2spades pass 4spades pass pass pass", contract(4, "spades", "north"));
    const lead = chooseLead(context, "SAYC")!;
    expect(await createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }).chooseCard(context)).toEqual(lead);
    expect(cardId(chooseLead(context, "SAYC")!)).toBe(cardId(lead));
    const rules = await createBot({ skill: "expert", biddingStyle: "SAYC" }).chooseCard(context);
    // Online Experts keep the rules lead: reading the auction takes too long there.
    expect(rules).not.toEqual(lead);
    expect(await createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }, ONLINE_BOT).chooseCard(context)).toEqual(rules);
    expect((await suggestPlay(context, { style: "SAYC", ...ONLINE_BOT })).card).toEqual(rules);
    expect((await suggestPlay(context, { style: "SAYC" })).card).toEqual(lead);
    const blind = Object.fromEntries(Object.entries(context).filter(([key]) => key !== "auction")) as PlayContext;
    expect(rules).toEqual(await createBot({ skill: "expert", biddingStyle: "SAYC" }).chooseCard(blind));
  });
});
