import { describe, expect, it } from "vitest";
import { SEATS } from "@contractplay/core";
import { activeTable } from "./play-again.js";
import { chooseBotAction, isReplayHand } from "./hand.js";
import { nextWake } from "./presence.js";
import { reduce } from "./reduce.js";
import { fourHumans, othersReady, playOut, send, sendOk, tableWithBots } from "./test-helpers.js";
import { withoutKeys, type TableState } from "./state.js";
import { summaryOf, viewFor } from "./view.js";

/** Two people, north and east, with bots south and west, and a finished hand that was not passed out. */
async function finished(): Promise<TableState> {
  let state = tableWithBots();
  state = sendOk(state, "alice", { type: "clearSeat", seat: "east" });
  state = sendOk(state, "bob", { type: "sit", seat: "east" });
  do state = await playOut(sendOk(othersReady(state, "alice"), "alice", { type: "deal" }));
  while (state.game?.phase !== "complete");
  return state;
}
/** Plays the replay to its end the way the server does: bot events and the player's messages go through the whole table. */
async function finishReplay(start: TableState, player: string): Promise<TableState> {
  let state = sendOk(start, player, { type: "autoPlay" }, 20);
  for (let at = 21; !["complete", "passed-out"].includes(activeTable(state).game!.phase); at++) {
    const table = activeTable(state);
    state = reduce(state, { type: "bot", revision: table.revision, action: (await chooseBotAction(table))!, at }, Math.random).state;
  }
  return state;
}
const original = (state: TableState) => withoutKeys(state, "playAgain", "seats", "nextHandReady", "revision");

describe("playing a finished hand again", () => {
  it("replays the same deal without touching the hand, its score or the table's summary", async () => {
    const before = await finished();
    let state = sendOk(before, "alice", { type: "playAgain" });
    expect(state.playAgain?.table.game).toMatchObject({ phase: "auction", initialDeal: before.game!.initialDeal, dealer: before.game!.dealer, vulnerability: before.game!.vulnerability });
    // The table's own bots stay; an Expert takes the other person's seat.
    expect(state.playAgain?.table.seats).toMatchObject({ north: { player: "alice" }, east: { kind: "bot", skill: "expert" }, south: { kind: "bot", skill: "advanced" } });
    state = await finishReplay(state, "alice");
    expect(original(state)).toEqual(original(before));
    expect(summaryOf(state)).toEqual(summaryOf(before));
    // Auto play in the replay is no stand-in at the table.
    expect(state.seats.north).not.toHaveProperty("standIn");
  });

  it("shows the player their hand and those watching all four", async () => {
    const before = await finished();
    const state = sendOk(before, "alice", { type: "playAgain" });
    const mine = viewFor(state, "alice"), theirs = viewFor(state, "bob");
    expect(mine).toMatchObject({ yourSeat: "north", handInProgress: true, totals: before.totals, playAgain: { by: { seat: "north", name: "Player" }, original: { contract: before.game!.contract } } });
    expect(mine.game!.hands.north).toHaveLength(13);
    expect(mine.game!.hands.east).toEqual([]);
    expect(mine.revealed).toBeUndefined();
    expect(mine.playAgain!.watch).toBeUndefined();
    expect(mine.rubber).toBeUndefined();
    expect(theirs).toMatchObject({ handInProgress: false, game: { phase: "complete" }, revealed: before.game!.initialDeal, rubber: before.rubber });
    expect(SEATS.map((seat) => theirs.playAgain!.watch!.game.hands[seat].length)).toEqual([13, 13, 13, 13]);
    // Someone who is not at the table sees neither.
    expect(viewFor(state, "carol").playAgain).toBeUndefined();
  });

  it("lets only its player act, one replay at a time", async () => {
    const state = sendOk(await finished(), "alice", { type: "playAgain" });
    const act = (player: string) => { const { handNumber, revision, game } = activeTable(state); return send(state, player, { type: "act", handNumber, revision, action: { type: "bid", seat: game!.currentActor, bid: "pass" } }); };
    expect(act("bob").refused).toBeDefined();
    expect(viewFor(state, "bob").canPlayAgain).toBeUndefined();
    expect(send(state, "bob", { type: "playAgain" }).refused).toBe("not-allowed");
    expect(send(state, "bob", { type: "stopPlayAgain" }).refused).toBe("not-allowed");
    const over = await finishReplay(state, "alice");
    expect(viewFor(over, "alice").canPlayAgain).toBe(true);
    expect(sendOk(over, "bob", { type: "playAgain" }).playAgain?.player).toBe("bob");
  });

  it("wakes the table for the replay's bots", async () => {
    let state = sendOk(await finished(), "alice", { type: "playAgain" }, 5000);
    while (state.playAgain!.table.game!.currentActor === "north") {
      const { handNumber, revision } = activeTable(state);
      state = sendOk(state, "alice", { type: "act", handNumber, revision, action: { type: "bid", seat: "north", bid: "pass" } }, 6000);
    }
    expect(nextWake({ ...state, connections: { alice: 1 } })).toBe(state.playAgain!.table.turnSince + 1000);
  });

  it("holds the next deal for its player, whose deal then ends the replay and goes on with the rubber", async () => {
    const before = await finished();
    let state = sendOk(before, "alice", { type: "deal" });
    state = sendOk(state, "alice", { type: "playAgain" });
    state = sendOk(state, "bob", { type: "deal" });
    expect(state.handNumber).toBe(before.handNumber);
    expect(state.playAgain).toBeDefined();
    expect(viewFor(state, "alice").nextHand).toEqual({ ready: ["east"], waitingOn: ["north"] });
    const replayRevision = activeTable(state).revision;
    state = sendOk(state, "alice", { type: "deal" });
    expect(state.playAgain).toBeUndefined();
    expect(state.handNumber).toBe(before.handNumber + 1);
    expect(state.revision).toBeGreaterThan(replayRevision);
    expect(state.rubber?.hands).toEqual(before.rubber?.hands);
    expect(isReplayHand(before)).toBe((before.handNumber + 1) % 4 === 0);
  });

  it("ends when its player stops or leaves the table", async () => {
    const state = sendOk(await finished(), "alice", { type: "playAgain" });
    const stopped = sendOk(state, "alice", { type: "stopPlayAgain" });
    expect(stopped.playAgain).toBeUndefined();
    expect(viewFor(stopped, "alice").game?.phase).toBe("complete");
    expect(sendOk(state, "alice", { type: "leave" }).playAgain).toBeUndefined();
    // Someone else leaving does not disturb it.
    expect(sendOk(state, "bob", { type: "leave" }).playAgain).toBeDefined();
  });

  it("keeps the table's Hints switch in step with the replay's", async () => {
    let state = sendOk(await finished(), "alice", { type: "playAgain" });
    state = sendOk(state, "alice", { type: "setHints", enabled: true });
    expect(state.seats.north).toMatchObject({ hints: true });
    const table = activeTable(state);
    const action = table.game!.currentActor === "north" ? { type: "bid" as const, seat: "north" as const, bid: "pass" as const } : (await chooseBotAction(table))!;
    state = table.game!.currentActor === "north"
      ? sendOk(state, "alice", { type: "act", handNumber: table.handNumber, revision: table.revision, action })
      : reduce(state, { type: "bot", revision: table.revision, action, at: 9 }, Math.random).state;
    expect(state.seats.north).not.toHaveProperty("hints", true);
  });

  it("is refused before a hand is finished", () => {
    let state = fourHumans();
    expect(send(state, "p0", { type: "playAgain" }).refused).toBe("not-allowed");
    state = sendOk(state, "p0", { type: "deal" });
    expect(send(state, "p0", { type: "playAgain" }).refused).toBe("not-allowed");
    expect(send(state, "stranger", { type: "playAgain" }).refused).toBe("not-seated");
  });
});
