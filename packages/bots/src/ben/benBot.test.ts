import { type Card, type Hand, type PlayContext, type Suit } from "@contractplay/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEN_TIMEOUT_MS, benRest, createBenBot, type BenTransport } from "./benBot.js";

const suitNames: Readonly<Record<string, Suit>> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const cards = (text: string): Hand => text.split(" ").map((value) => ({ suit: suitNames[value[0]!]!, rank: value[1]! }) as Card);
const card = (text: string) => cards(text)[0]!;
const hand = cards("SA SK SQ S9 H8 H7 H6 D5 D4 D3 C4 C3 C2");
const config = { skill: "expert", biddingStyle: "SAYC" } as const;

const fallback = { chooseBid: vi.fn(async () => "7notrump" as const), chooseCard: vi.fn(async () => card("C2")) };
const bot = (reply: unknown) => {
  const transport = vi.fn<BenTransport>(async () => reply);
  return { transport, player: createBenBot(config, transport, fallback) };
};
/** East defends south's contract, a heart led by north (dummy). */
const following: PlayContext = { seat: "east", hand, visibleHand: cards("S2 S3 S4 H2 H3 H4 D6 D7 D8 C5 C6 C7"), declarer: "south", dealer: "south", vulnerability: "None",
  auction: [{ seat: "south", bid: "1notrump" }, { seat: "west", bid: "pass" }, { seat: "north", bid: "pass" }, { seat: "east", bid: "pass" }],
  currentTrick: [{ seat: "north", card: card("HA") }], ledSuit: "hearts", tricks: [], played: [] };

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("BEN bot", () => {
  it("plays BEN's legal bid, in the table's system", async () => {
    const { transport, player } = bot({ bid: "1S" });
    expect(await player.chooseBid(hand, [], "north", "NS")).toBe("1spades");
    expect(transport).toHaveBeenCalledWith({ endpoint: "bid", params: expect.objectContaining({ vul: "NS", ourSystem: "SAYC" }) }, expect.any(AbortSignal));
    expect(fallback.chooseBid).not.toHaveBeenCalled();
    expect(player.config).toEqual(config);
  });

  it("rejects an insufficient bid", async () => {
    const auction = [{ seat: "west", bid: "1notrump" }] as const;
    expect(await bot({ bid: "1S" }).player.chooseBid(hand, auction, "north", "NS")).toBe("7notrump");
    expect(fallback.chooseBid).toHaveBeenCalledWith(hand, auction, "north", "NS");
  });

  it("plays BEN's legal card", async () => {
    expect(await bot({ card: "H7" }).player.chooseCard(following)).toEqual(card("H7"));
    expect(fallback.chooseCard).not.toHaveBeenCalled();
  });

  it("rejects a revoke and a card not held", async () => {
    for (const wrong of ["SA", "H2"]) expect(await bot({ card: wrong }).player.chooseCard(following)).toEqual(card("C2"));
    expect(fallback.chooseCard).toHaveBeenCalledTimes(2);
    expect(fallback.chooseCard).toHaveBeenCalledWith(following);
  });

  it("accepts a dummy card on dummy's turn", async () => {
    const { transport, player } = bot({ card: "H8" });
    const dummyTurn: PlayContext = { ...following, seat: "north", declarer: "south", currentTrick: [{ seat: "west", card: card("HA") }] };
    expect(await player.chooseCard(dummyTurn)).toEqual(card("H8"));
    expect(transport.mock.calls[0]![0].params.seat).toBe("S");
  });

  it("plays a forced card without asking", async () => {
    const { transport, player } = bot({ card: "SA" });
    expect(await player.chooseCard({ ...following, hand: cards("SA H8") })).toEqual(card("H8"));
    expect(transport).not.toHaveBeenCalled();
    expect(fallback.chooseCard).not.toHaveBeenCalled();
  });

  it("falls back on a transport error and on answers that are not a call or card", async () => {
    const failing = createBenBot(config, async () => { throw new Error("offline"); }, fallback);
    expect(await failing.chooseBid(hand, [], "north")).toBe("7notrump");
    expect(await failing.chooseCard(following)).toEqual(card("C2"));
    for (const reply of [{ error: "x" }, { message: "Bidding is over" }, null, "1S", undefined]) {
      expect(await bot(reply).player.chooseBid(hand, [], "north")).toBe("7notrump");
      expect(await bot(reply).player.chooseCard(following)).toEqual(card("C2"));
    }
  });

  it("falls back on timeout, and tells the transport nobody is waiting", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const silent = createBenBot(config, (_request, given) => { signal = given; return new Promise(() => {}); }, fallback);
    const answer = silent.chooseBid(hand, [], "north");
    await vi.advanceTimersByTimeAsync(BEN_TIMEOUT_MS - 1);
    expect(fallback.chooseBid).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await answer).toBe("7notrump");
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toMatchObject({ name: "TimeoutError" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drops a turn nobody wants any more, without asking the fallback", async () => {
    vi.useFakeTimers();
    const turn = new AbortController();
    let given: AbortSignal | undefined;
    const player = createBenBot(config, (_request, signal) => { given = signal; return new Promise(() => {}); }, fallback, { signal: turn.signal });
    const dropped = [expect(player.chooseBid(hand, [], "north")).rejects.toBe("taken back"), expect(player.chooseCard(following)).rejects.toBe("taken back")];
    turn.abort("taken back");
    await Promise.all(dropped);
    expect(given?.aborted).toBe(true);
    expect(given?.reason).toBe("taken back");
    expect(fallback.chooseBid).not.toHaveBeenCalled();
    expect(fallback.chooseCard).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("resting BEN after failures", () => {
  const request = { endpoint: "bid", params: {} } as const;
  it("shares one rest between every connection it wraps", async () => {
    let now = 0;
    const rest = benRest(() => now), failing = vi.fn<BenTransport>(async () => { throw new Error("offline"); }), working = vi.fn<BenTransport>(async () => ({ bid: "P" }));
    const live = new AbortController().signal;
    await expect(rest(failing)(request, live)).rejects.toThrow("offline");
    await expect(rest(failing)(request, live)).rejects.toThrow("offline");
    await expect(rest(working)(request, live)).rejects.toThrow("resting");
    expect(working).not.toHaveBeenCalled();
    now = 60_000;
    expect(await rest(working)(request, live)).toEqual({ bid: "P" });
  });
});
