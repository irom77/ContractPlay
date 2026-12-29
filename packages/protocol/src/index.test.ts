import { describe, expect, it } from "vitest";
import { TRAIT_PRESETS } from "@contractplay/core";
import { MAX_MESSAGE_BYTES, PROTOCOL_VERSION, cleanName, parseClientMessage, type ClientMessage } from "./index.js";

const secret = "a".repeat(32);
const valid: ClientMessage[] = [
  { type: "askAgreement", revision: 5, defender: "west" },
  { type: "askAgreement", revision: 5, defender: "west", card: { suit: "hearts", rank: "T" } },
  { type: "answerAgreement", revision: 6, answer: "Low encourages" },
  { type: "hello", version: PROTOCOL_VERSION, secret, name: "Ann" },
  { type: "hello", version: PROTOCOL_VERSION, name: "Ann" },
  { type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" },
  { type: "sit", seat: "north" },
  { type: "leave" },
  { type: "refresh" },
  { type: "setBot", seat: "east", skill: "expert" },
  { type: "clearSeat", seat: "west" },
  { type: "deal" },
  { type: "act", handNumber: 1, revision: 4, action: { type: "bid", seat: "south", bid: "1notrump" } },
  { type: "act", handNumber: 1, revision: 5, action: { type: "bid", seat: "south", bid: "pass" } },
  { type: "act", handNumber: 2, revision: 9, action: { type: "play", seat: "west", card: { suit: "hearts", rank: "T" } } },
  { type: "act", handNumber: 3, revision: 10, action: { type: "chooseContract", seat: "north", level: 4, strain: "spades" } },
  { type: "handToBot", seat: "south" },
  { type: "resume" },
  { type: "autoPlay" },
  { type: "takeBack" },
  { type: "cancelHand" },
  { type: "invalidateHand" },
  { type: "setRubberLimit", handNumber: 0, revision: 2, maxHands: 12 },
  { type: "setRubberLimit", handNumber: 1, revision: 3, maxHands: null },
  { type: "answerRubberLimit", id: 4, approve: true },
  { type: "proposeSeatSwap" },
  { type: "answerSeatSwap", id: 6, approve: false },
  { type: "claim", tricks: 0 },
  { type: "claim", tricks: 13 },
  { type: "answerClaim", accept: true, claimId: 7 },
  { type: "answerClaim", accept: false, claimId: 0 },
  { type: "withdrawClaim" },
  { type: "rename", name: "Friday game" }
];
const parse = (v: unknown) => parseClientMessage(JSON.stringify(v));

describe("parseClientMessage", () => {
  it("accepts only boolean hint settings and discards any target seat", () => {
    expect(parse({ type: "setHints", enabled: true, seat: "west" })).toEqual({ type: "setHints", enabled: true });
    expect(parse({ type: "setHints", enabled: "false" })).toBeUndefined();
  });
  it("accepts only an explicit observer hello role", () => {
    expect(parse({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Watching" }))
      .toEqual({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Watching" });
    for (const observer of [false, "true", 1]) {
      expect(parse({ type: "hello", version: PROTOCOL_VERSION, observer, name: "Watching" })).toBeUndefined();
    }
  });
  it("preserves a bounded expected account player ID in hello", () => {
    const hello = { type: "hello", version: PROTOCOL_VERSION, name: "Ann", expectedPlayerId: "account-player" };
    expect(parse(hello)).toEqual(hello);
    for (const expectedPlayerId of [null, 42, "", "x".repeat(129), "bad player"]) expect(parse({ ...hello, expectedPlayerId })).toBeUndefined();
  });
  it.each(valid)("round-trips %j", (m) => expect(parse(m)).toEqual(m));

  it("accepts fixed-cadence deal requests without client replay preferences", () => {
    expect(parse({ type: "deal" })).toEqual({ type: "deal" });
    expect(parse({ type: "deal", replayFrequency: 2 })).toEqual({ type: "deal" });
  });

  it("cleans a table rename and refuses an empty or overlong name", () => {
    expect(parse({ type: "rename", name: "  Friday \n game " })).toEqual({ type: "rename", name: "Friday game" });
    expect(parse({ type: "rename", name: "x".repeat(40) })).toEqual({ type: "rename", name: "x".repeat(40) });
    for (const name of ["", "   ", "x".repeat(41), 7, undefined]) expect(parse({ type: "rename", name })).toBeUndefined();
  });

  it("rejects non-JSON, arrays, and non-objects", () => {
    expect(parseClientMessage("nope")).toBeUndefined();
    expect(parse([])).toBeUndefined();
    expect(parse(null)).toBeUndefined();
    expect(parse("sit")).toBeUndefined();
  });

  it("rejects unknown types, missing fields and wrong field types", () => {
    expect(parse({ type: "explode" })).toBeUndefined();
    expect(parse({ type: "sit" })).toBeUndefined();
    expect(parse({ type: "sit", seat: 3 })).toBeUndefined();
    expect(parse({ type: "setBot", seat: "east", skill: "godlike" })).toBeUndefined();
    expect(parse({ type: "setBot", seat: "east", skill: "beginner", character: "nobody" })).toBeUndefined();
    expect(parse({ type: "setBot", seat: "east", skill: "beginner", character: 7 })).toBeUndefined();
    // A named bot plays at its own skill, whatever skill was sent.
    expect(parse({ type: "setBot", seat: "east", skill: "beginner", character: "kim" })).toEqual({ type: "setBot", seat: "east", skill: "expert", character: "kim" });
    // BEN is a choice of its own, always backed by an Expert.
    expect(parse({ type: "setBot", seat: "east", skill: "beginner", ben: true })).toEqual({ type: "setBot", seat: "east", skill: "expert", ben: true });
    for (const wrong of [{ ben: false }, { ben: "yes" }, { ben: true, character: "kim" }]) expect(parse({ type: "setBot", seat: "east", skill: "expert", ...wrong })).toBeUndefined();
    expect(parse({ type: "hello", version: "1", secret, name: "Ann" })).toBeUndefined();
    expect(parse({ type: "hello", version: 1, secret, name: 7 })).toBeUndefined();
    expect(parse({ type: "act", handNumber: "1", revision: 1, action: { type: "bid", seat: "north", bid: "pass" } })).toBeUndefined();
  });

  it("rejects claims outside 0-13 whole tricks and answers without a boolean and a claim id", () => {
    for (const tricks of [-1, 14, 1.5, "3", undefined]) expect(parse({ type: "claim", tricks })).toBeUndefined();
    for (const accept of ["yes", 1, undefined]) expect(parse({ type: "answerClaim", accept, claimId: 1 })).toBeUndefined();
    for (const claimId of [-1, 1.5, "1", undefined]) expect(parse({ type: "answerClaim", accept: true, claimId })).toBeUndefined();
    expect(parse({ type: "act", handNumber: 1, revision: 1, action: { type: "claim", seat: "north", tricks: 1 } })).toBeUndefined();
  });

  it("rejects bad seats, bids, cards and secrets", () => {
    expect(parse({ type: "sit", seat: "up" })).toBeUndefined();
    const act = (action: unknown) => parse({ type: "act", handNumber: 1, revision: 1, action });
    expect(act({ type: "bid", seat: "north", bid: "8clubs" })).toBeUndefined();
    expect(act({ type: "bid", seat: "north", bid: "0clubs" })).toBeUndefined();
    expect(act({ type: "play", seat: "north", card: { suit: "spades", rank: "1" } })).toBeUndefined();
    expect(act({ type: "play", seat: "north", card: { suit: "stars", rank: "A" } })).toBeUndefined();
    expect(act({ type: "play", seat: "up", card: { suit: "spades", rank: "A" } })).toBeUndefined();
    expect(act({ type: "chooseContract", seat: "north", level: 0, strain: "spades" })).toBeUndefined();
    expect(act({ type: "chooseContract", seat: "north", level: 8, strain: "spades" })).toBeUndefined();
    expect(act({ type: "chooseContract", seat: "north", level: 4, strain: "stars" })).toBeUndefined();
    expect(act({ type: "other", seat: "north" })).toBeUndefined();
    expect(parse({ type: "hello", version: 1, secret: "a".repeat(10), name: "Ann" })).toBeUndefined();
    expect(parse({ type: "hello", version: 1, secret: "a".repeat(129), name: "Ann" })).toBeUndefined();
    expect(parse({ type: "hello", version: 1, secret: "a".repeat(31) + "!", name: "Ann" })).toBeUndefined();
  });

  it("rejects an invalid player name in hello", () => {
    expect(parse({ type: "hello", version: 1, secret, name: "   " })).toBeUndefined();
    expect(parse({ type: "hello", version: 1, secret, name: "x".repeat(21) })).toBeUndefined();
  });

  it("rejects messages over the byte limit, counting UTF-8 bytes", () => {
    const pad = (s: string) => JSON.stringify({ type: "leave", pad: s });
    expect(parseClientMessage(pad("x".repeat(MAX_MESSAGE_BYTES)))).toBeUndefined();
    // 2000 two-byte characters: fewer than 4096 chars but more than 4096 bytes.
    const multi = pad("é".repeat(2100));
    expect(multi.length).toBeLessThan(MAX_MESSAGE_BYTES);
    expect(new TextEncoder().encode(multi).length).toBeGreaterThan(MAX_MESSAGE_BYTES);
    expect(parseClientMessage(multi)).toBeUndefined();
    expect(parseClientMessage(pad("x".repeat(100)))).toEqual({ type: "leave" });
  });
});

describe("setBot with your own character", () => {
  const custom = { id: "own-abc123", name: "  Gentle   Gina ", skill: "advanced", traits: TRAIT_PRESETS.conservative };

  it("parses one with a cleaned name and the character's skill", () => {
    expect(parse({ type: "setBot", seat: "east", skill: "beginner", custom })).toEqual({
      type: "setBot", seat: "east", skill: "advanced",
      custom: { ...custom, name: "Gentle Gina" }
    });
  });

  it("refuses invalid characters", () => {
    const invalid = [
      { ...custom, name: "x".repeat(25) },
      { ...custom, name: "\u0000" },
      { ...custom, traits: Object.fromEntries(Object.entries(TRAIT_PRESETS.normal).filter(([key]) => key !== "leads")) },
      { ...custom, traits: { ...TRAIT_PRESETS.normal, extra: "standard" } },
      { ...custom, traits: { ...TRAIT_PRESETS.normal, openings: "wild" } },
      { ...custom, id: "bea" },
      { ...custom, skill: "godlike" }
    ];
    for (const character of invalid) expect(parse({ type: "setBot", seat: "east", skill: "beginner", custom: character })).toBeUndefined();
    expect(parse({ type: "setBot", seat: "east", skill: "beginner", character: "bold-bea", custom })).toBeUndefined();
  });
});

describe("cleanName", () => {
  it("trims, strips control characters and collapses whitespace", () => {
    expect(cleanName("  Ann\u0000  B ", 20)).toBe("Ann B");
  });
  it("rejects empty, too long and non-string values", () => {
    expect(cleanName("", 20)).toBeUndefined();
    expect(cleanName(" \u0001 ", 20)).toBeUndefined();
    expect(cleanName("x".repeat(21), 20)).toBeUndefined();
    expect(cleanName("x".repeat(20), 20)).toBe("x".repeat(20));
    expect(cleanName(5, 20)).toBeUndefined();
  });
  it("removes zero-width and bidirectional format characters", () => {
    expect(cleanName("An\u200Bn \u202Eevil", 20)).toBe("Ann evil");
    expect(cleanName("\u200B\u202E\u2066\uFEFF", 20)).toBeUndefined();
    expect(cleanName(" \u200B \u202E ", 20)).toBeUndefined();
  });
  it("rejects lone surrogates", () => {
    expect(cleanName("Ann\uD83D", 20)).toBeUndefined();
    expect(cleanName("\uDE00Ann", 20)).toBeUndefined();
  });
  it("keeps non-Latin names and emoji; a zero-width joiner sequence loses its joiner", () => {
    expect(cleanName("Zoë Łukasz", 20)).toBe("Zoë Łukasz");
    expect(cleanName("Андрей 山田 أحمد", 20)).toBe("Андрей 山田 أحمد");
    expect(cleanName("Ann \u{1F642}\u{1F0CF}", 20)).toBe("Ann \u{1F642}\u{1F0CF}");
    expect(cleanName("\u{1F469}\u200D\u{1F4BB}", 20)).toBe("\u{1F469}\u{1F4BB}");
  });
});

it("rejects missing or invalid rubber limits and malformed answers", () => {
  for (const maxHands of [undefined, -1, 0, 1.5, 101, "12"]) {
    expect(parse({ type: "setRubberLimit", maxHands, revision: 3, handNumber: 1 })).toBeUndefined();
  }
  expect(parse({ type: "answerRubberLimit", id: 3, approve: 1 })).toBeUndefined();
});

it("rejects malformed seat swap answers", () => {
  expect(parse({ type: "answerSeatSwap", id: -1, approve: true })).toBeUndefined();
  expect(parse({ type: "answerSeatSwap", id: 2, approve: "yes" })).toBeUndefined();
});
