import { SEATS, applyAction, type Card, type GameAction, type Seat } from "@contractplay/core";
import type { BenTransport } from "@contractplay/bots";
import { BEN_AGREEMENTS, BOT_AGREEMENTS } from "@contractplay/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { benToAct, chooseBotAction } from "./hand.js";
import { reduce } from "./reduce.js";
import { createTable, type TableState } from "./state.js";
import { newTable, seededRandom, send, sendOk } from "./test-helpers.js";
import { summaryOf, viewFor } from "./view.js";

/** Alice at south and Bob at north, with BEN in the given seats and Intermediate bots elsewhere. */
function tableWith(ben: readonly Seat[]): TableState {
  let state = sendOk(newTable(), "alice", { type: "sit", seat: "south" });
  if (!ben.includes("north")) state = sendOk(state, "bob", { type: "sit", seat: "north" });
  for (const seat of SEATS) if (state.seats[seat].kind === "empty") {
    state = sendOk(state, "alice", ben.includes(seat) ? { type: "setBot", seat, skill: "beginner", ben: true } : { type: "setBot", seat, skill: "intermediate" });
  }
  return sendOk(state, "alice", { type: "deal" });
}
const act = (state: TableState, action: GameAction): TableState => {
  const result = applyAction(state.game!, action);
  if (!result.ok) throw new Error(result.error.message);
  return { ...state, game: result.state };
};
/** A 1NT contract by `declarer`, up to and including the opening lead: dummy is next. */
function declared(state: TableState, declarer: Seat): TableState {
  let bid = false;
  while (state.game!.phase === "auction") {
    const seat: Seat = state.game!.currentActor, opens: boolean = !bid && seat === declarer;
    bid ||= opens;
    state = act(state, { type: "bid", seat, bid: opens ? "1notrump" : "pass" });
  }
  const seat = state.game!.currentActor;
  return act(state, { type: "play", seat, card: state.game!.hands[seat][0]! });
}
const benCard = ({ suit, rank }: Card) => `${suit[0]!.toUpperCase()}${rank === "10" as string ? "T" : rank}`;
const asking = (reply: unknown) => vi.fn<BenTransport>(async () => reply);

afterEach(() => { vi.restoreAllMocks(); });

describe("BEN at an online table", () => {
  it("takes a seat as an Expert, and nobody is told who seated it", () => {
    const state = tableWith(["east"]);
    expect(state.seats.east).toEqual({ kind: "bot", skill: "expert", ben: { owner: "alice" } });
    expect(viewFor(state, "bob").seats.east).toEqual({ kind: "bot", skill: "expert", ben: true });
    expect(viewFor(state, "alice").seats.east).toEqual({ kind: "bot", skill: "expert", ben: true });
    expect(JSON.stringify(summaryOf(state))).not.toContain("alice");
  });

  it("is refused in MiniBridge, which has no auction", () => {
    const mini = createTable({ id: "t", name: "Table", style: "SAYC", mode: "minibridge", listed: true, at: 0 });
    expect(send(sendOk(mini, "alice", { type: "sit", seat: "south" }), "alice", { type: "setBot", seat: "east", skill: "expert", ben: true }).refused).toBe("not-allowed");
  });

  it("bids BEN's call from its own seat only", async () => {
    let state = tableWith(["east", "west"]);
    while (state.game!.currentActor !== "east") state = act(state, { type: "bid", seat: state.game!.currentActor, bid: "pass" });
    const ask = asking({ bid: "7N" });
    expect(benToAct(state)).toBe("alice");
    expect(await chooseBotAction(state, { ask })).toEqual({ type: "bid", seat: "east", bid: "7notrump" });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]![0]).toMatchObject({ endpoint: "bid", params: { seat: "E", ourSystem: "SAYC" } });
  });

  it("leaves other bots' turns to them, and BEN's too when there is no BEN to ask", async () => {
    const ask = asking({ bid: "7N" });
    let state = tableWith(["west"]);
    while (state.game!.currentActor !== "east") state = act(state, { type: "bid", seat: state.game!.currentActor, bid: "pass" });
    expect(benToAct(state)).toBeUndefined();
    expect(await chooseBotAction(state, { ask })).not.toMatchObject({ bid: "7notrump" });
    state = act(act(state, { type: "bid", seat: "east", bid: "pass" }), { type: "bid", seat: "south", bid: "pass" });
    if (state.game!.phase === "auction") expect(await chooseBotAction(state)).toMatchObject({ type: "bid", seat: "west" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("plays dummy when BEN declares, and not when another bot declares opposite it", async () => {
    const own = declared(tableWith(["east"]), "east");
    const west = own.game!.hands.west, wanted = west.filter(({ suit }) => suit === own.game!.currentTrick[0]!.card.suit).at(-1) ?? west.at(-1)!;
    const ask = asking({ card: benCard(wanted) });
    expect(own.game!.currentActor).toBe("west");
    expect(await chooseBotAction(own, { ask })).toEqual({ type: "play", seat: "west", card: wanted });
    expect(ask.mock.calls[0]![0].params.seat).toBe("E");
    ask.mockClear();
    const other = declared(tableWith(["west"]), "east");
    expect(benToAct(other)).toBeUndefined();
    await chooseBotAction(other, { ask });
    expect(ask).not.toHaveBeenCalled();
  });

  it("lets go of a turn that was dropped", async () => {
    let state = tableWith(["east"]);
    while (state.game!.currentActor !== "east") state = act(state, { type: "bid", seat: state.game!.currentActor, bid: "pass" });
    const turn = new AbortController();
    const choice = chooseBotAction(state, { ask: () => new Promise(() => {}), signal: turn.signal });
    turn.abort("stale");
    await expect(choice).rejects.toBe("stale");
  });

  it("answers for itself when asked about its agreements", () => {
    const state = declared(tableWith(["east", "west"]), "south");
    expect(state.game!.currentTrick[0]!.seat).toBe("west");
    const out = reduce(state, { type: "message", player: "alice", message: { type: "askAgreement", revision: state.revision, defender: "west" }, at: 5 }, seededRandom(1));
    expect(out.state.agreement?.answer).toBe(BEN_AGREEMENTS);
    // In a mixed pair, the bot whose card it is decides the answer.
    for (const [ben, answer] of [["west", BEN_AGREEMENTS], ["east", BOT_AGREEMENTS]] as const) {
      const mixed = declared(tableWith([ben]), "south");
      expect(reduce(mixed, { type: "message", player: "alice", message: { type: "askAgreement", revision: mixed.revision, defender: "west" }, at: 5 }, seededRandom(1)).state.agreement?.answer).toBe(answer);
    }
  });

  it("has nobody take BEN's turn when only BEN will do", async () => {
    let state = tableWith(["east"]);
    while (state.game!.currentActor !== "east") state = act(state, { type: "bid", seat: state.game!.currentActor, bid: "pass" });
    await expect(chooseBotAction(state, { ask: async () => { throw new Error("down"); }, only: true })).rejects.toThrow("BEN didn't answer");
    await expect(chooseBotAction(state, { ask: asking({ bid: "nonsense" }), only: true })).rejects.toThrow("BEN didn't answer");
    expect(await chooseBotAction(state, { ask: asking({ bid: "PASS" }), only: true })).toEqual({ type: "bid", seat: "east", bid: "pass" });
  });
});
