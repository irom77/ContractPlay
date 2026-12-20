import { SEATS, createDeck, createGameState, deal, shuffle, validatePlay } from "@contractplay/core";
import type { GameAction, Seat } from "@contractplay/core";
import { describe, expect, it } from "vitest";
import { botToAct, botWake, chooseBotAction, dealBotSessionHand, dealsNow, isReplayHand, readyNeeded, replayVulnerability } from "./hand.js";
import { viewFor } from "./view.js";
import { withoutGame } from "./state.js";
import { reduce } from "./reduce.js";
import { afterOnePassedOut, fourHumans, othersReady, newTable, playOut, replayRecord, seededRandom, send, sendOk, tableWithBots } from "./test-helpers.js";
import type { TableState } from "./state.js";

const act = (state: TableState, action: GameAction) =>
  ({ type: "act" as const, handNumber: state.handNumber, revision: state.revision, action });
const pass = (seat: Seat): GameAction => ({ type: "bid", seat, bid: "pass" });

function oppositeHumanPartnerships(): TableState {
  const table = fourHumans("rubber");
  return {
    ...table,
    mode: "minibridge",
    seats: {
      ...table.seats,
      south: { kind: "bot", skill: "advanced" },
      west: { kind: "bot", skill: "advanced" }
    }
  };
}


function expectTotals(done: TableState): void {
  const game = done.game!;
  if (game.phase === "passed-out") { expect(done.totals).toEqual({ ns: 0, ew: 0 }); return; }
  expect(game.phase).toBe("complete");
  const score = game.score!.score;
  expect(done.totals).toEqual(score >= 0 ? { ns: score, ew: 0 } : { ns: 0, ew: -score });
}

describe("replayed hands", () => {
  it("deals hand 4 from the replay board with its dealer and vulnerability, then hand 5 fresh", () => {
    const t = { ...afterOnePassedOut("duplicate"), handNumber: 3 };
    expect(isReplayHand(t)).toBe(true);
    expect(replayVulnerability(t)).toBeUndefined();
    const started = sendOk(othersReady({ ...t, replayBoard: { index: 3, dealId: "deal-1", record: replayRecord } }, "p1"), "p1", { type: "deal" });
    expect(started.handNumber).toBe(4);
    expect(started.game?.initialDeal).toEqual(replayRecord.deal);
    expect(started.game).toMatchObject({ dealer: "west", vulnerability: "Both" });
    expect(started.replay).toEqual({ dealId: "deal-1", record: replayRecord });
    expect("replayBoard" in started).toBe(false);

    let done = started;
    for (let k = 0; k < 4; k++) done = sendOk(done, `p${SEATS.indexOf(done.game!.currentActor)}`, act(done, pass(done.game!.currentActor)));
    expect(isReplayHand(done)).toBe(false);
    const fresh = sendOk(othersReady(done, "p2"), "p2", { type: "deal" }, 1, seededRandom(5));
    expect(fresh.handNumber).toBe(5);
    expect(fresh.game!.initialDeal).not.toEqual(replayRecord.deal);
    expect("replay" in fresh).toBe(false);
  });

  it("keeps the record's dealer but the rubber's vulnerability and dealer rotation at a rubber table", () => {
    const t = afterOnePassedOut("rubber");
    expect(replayVulnerability(t)).toBe("None");
    const started = sendOk(othersReady({ ...t, replayBoard: { index: 1, dealId: "deal-1", record: replayRecord } }, "p1"), "p1", { type: "deal" });
    expect(started.game?.initialDeal).toEqual(replayRecord.deal);
    expect(started.game).toMatchObject({ dealer: "west", vulnerability: "None" });
    expect(started.rubber).toMatchObject({ lastDealer: "east", activeHandId: "hand-2" });
    expect(started.replay?.dealId).toBe("deal-1");
    let done = started;
    for (let k = 0; k < 4; k++) done = sendOk(done, `p${SEATS.indexOf(done.game!.currentActor)}`, act(done, pass(done.game!.currentActor)));
    // The rotation carries on from East (hand 1's next dealer), not from the replay's West.
    expect(sendOk(othersReady(done, "p0"), "p0", { type: "deal" }, 1, seededRandom(5)).game!.dealer).toBe("south");
  });

  it("drops the replay when the host cancels the hand, so its results are never shown", () => {
    const t = afterOnePassedOut("duplicate");
    const started = sendOk(othersReady({ ...t, replayBoard: { index: 1, dealId: "deal-1", record: replayRecord } }, "p1"), "p1", { type: "deal" });
    const cancelled = sendOk(started, "p0", { type: "cancelHand" });
    expect("replay" in cancelled).toBe(false);
    expect(viewFor(cancelled, "p0").replay).toBeUndefined();
  });

  it("ignores a replay board for another hand", () => {
    const t = afterOnePassedOut("duplicate");
    const started = sendOk(othersReady({ ...t, replayBoard: { index: 0, dealId: "deal-1", record: replayRecord } }, "p1"), "p1", { type: "deal" });
    expect(started.game!.initialDeal).not.toEqual(replayRecord.deal);
    expect("replay" in started).toBe(false);
    expect("replayBoard" in started).toBe(false);
  });

  it("replays every fourth hand, never at a session table", () => {
    const t = fourHumans("duplicate");
    expect(isReplayHand(t)).toBe(false);
    expect(isReplayHand({ ...t, handNumber: 2 })).toBe(false);
    expect(isReplayHand({ ...t, handNumber: 3 })).toBe(true);
    expect(isReplayHand({ ...t, handNumber: 7 })).toBe(true);
    expect(isReplayHand({ ...t, handNumber: 3, sessionId: "session" })).toBe(false);
  });
});

describe("dealing", () => {
  it("alternates the stronger HCP partnership and MiniBridge declarer across four fresh online hands", () => {
    let table = oppositeHumanPartnerships();
    const random = seededRandom(2026);

    for (let handNumber = 1; handNumber <= 4; handNumber++) {
      const started = sendOk(table, "p0", { type: "deal" }, handNumber, random);
      const game = started.game!;
      const hcp = game.highCardPoints!;
      const ns = hcp.north + hcp.south;
      const ew = hcp.east + hcp.west;
      const target = handNumber % 2 === 1 ? "NS" : "EW";
      expect(game.dealer).toBe(SEATS[(handNumber - 1) % 4]);
      expect(game.vulnerability).toBe("None");
      expect(ns === ew ? "tie" : ns > ew ? "NS" : "EW").toBe(target);
      expect(["north", "south"].includes(game.contract!.declarer)).toBe(target === "NS");

      // Model the next between-hands table state while retaining the same durable hand number.
      table = withoutGame(started);
    }
  });

  it("rejects a tied HCP deal and retries for the even-hand EW target", () => {
    const random = seededRandom(6);
    const first = createGameState({ deal: deal(shuffle(createDeck(), seededRandom(6))), dealer: "east", vulnerability: "None", mode: "minibridge" });
    expect(first.highCardPoints!.north + first.highCardPoints!.south).toBe(first.highCardPoints!.east + first.highCardPoints!.west);

    const started = sendOk({ ...oppositeHumanPartnerships(), handNumber: 1 }, "p0", { type: "deal" }, 1, random);
    const hcp = started.game!.highCardPoints!;
    expect(hcp.east + hcp.west).toBeGreaterThan(hcp.north + hcp.south);
    expect(["east", "west"].includes(started.game!.contract!.declarer)).toBe(true);
  });

  it("constrains a fresh MiniBridge deal when an injected replay is for another hand", () => {
    const staleReplay = { index: 99, dealId: "stale-deal", record: replayRecord };
    const started = sendOk({ ...oppositeHumanPartnerships(), replayBoard: staleReplay }, "p0", { type: "deal" }, 1, seededRandom(91));
    const hcp = started.game!.highCardPoints!;

    expect(started.replay).toBeUndefined();
    expect(hcp.north + hcp.south).toBeGreaterThan(hcp.east + hcp.west);
  });

  it("leaves ineligible online deals unconstrained and preserves injected boards", () => {
    const randomSeed = 91;
    const expectedFresh = deal(shuffle(createDeck(), seededRandom(randomSeed)));
    const oneHuman = { ...oppositeHumanPartnerships(), seats: { ...oppositeHumanPartnerships().seats, east: { kind: "bot" as const, skill: "advanced" as const } } };
    const threeHumans = { ...fourHumans("rubber"), mode: "minibridge" as const, seats: { ...fourHumans("rubber").seats, west: { kind: "bot" as const, skill: "advanced" as const } } };
    const sameSideHumans = { ...oppositeHumanPartnerships(), seats: { ...oppositeHumanPartnerships().seats, east: { kind: "bot" as const, skill: "advanced" as const }, south: { kind: "human" as const, player: "p1", name: "P1", since: 2 } } };
    const auction = { ...oppositeHumanPartnerships(), mode: "auction" as const };

    for (const state of [oneHuman, threeHumans, sameSideHumans, auction]) {
      const started = sendOk(state, "p0", { type: "deal" }, 1, seededRandom(randomSeed));
      expect(started.game!.initialDeal).toEqual(expectedFresh);
    }

    const replay = sendOk({ ...oppositeHumanPartnerships(), replayBoard: { index: 0, dealId: "deal-1", record: replayRecord } }, "p0", { type: "deal" }, 1, seededRandom(randomSeed));
    expect(replay.game!.initialDeal).toEqual(replayRecord.deal);

    const sharedDeal = deal(createDeck());
    const session = sendOk({ ...oppositeHumanPartnerships(), sessionId: "session", sessionBoard: { index: 0, number: 1, deal: sharedDeal, dealer: "east", vulnerability: "EW" } }, "p0", { type: "deal" }, 1, seededRandom(randomSeed));
    expect(session.game!.initialDeal).toEqual(sharedDeal);
  });

  it("automatically chooses a MiniBridge contract before showing the hand to players", () => {
    const started = sendOk({ ...fourHumans("rubber"), mode: "minibridge" }, "p0", { type: "deal" }, 1, seededRandom(4));
    expect(started.game?.phase).toBe("play");
    expect(started.game?.contract).toBeDefined();
    expect(started.game?.history.actions[0]?.type).toBe("chooseContract");
  });

  it("has a table bot choose the MiniBridge contract from declarer's hand and dummy", async () => {
    const table = tableWithBots();
    const game = createGameState({ deal: deal(createDeck()), dealer: "north", vulnerability: "None", mode: "minibridge" });
    const botsOnly = { ...table, seats: Object.fromEntries(SEATS.map((seat) => [seat, { kind: "bot" as const, skill: "advanced" as const }])) as TableState["seats"], game };

    expect(botToAct(botsOnly)).toBe(game.currentActor);
    expect(await chooseBotAction(botsOnly)).toMatchObject({ type: "chooseContract", seat: "north", level: 1, strain: "notrump" });
  });

  it("deals the released session board with its recorded dealer and vulnerability", () => {
    const t = fourHumans("duplicate");
    const sharedDeal = deal(createDeck());
    const sessionTable: TableState = { ...t, sessionId: "session", sessionBoard: { index: 0, number: 1, deal: sharedDeal, dealer: "east", vulnerability: "EW" } };
    const started = sendOk(sessionTable, "p0", { type: "deal" });
    expect(started.game?.initialDeal).toEqual(sharedDeal);
    expect(started.game).toMatchObject({ dealer: "east", vulnerability: "EW" });
    expect(send({ ...t, sessionId: "session" }, "p0", { type: "deal" }).refused).toBe("not-ready");
  });

  it("refuses with an empty seat or four bots", () => {
    const t = tableWithBots();
    const empty = sendOk(t, "alice", { type: "clearSeat", seat: "west" });
    expect(send(empty, "alice", { type: "deal" }).refused).toBe("not-ready");
    expect(send(empty, "zed", { type: "deal" }).refused).toBe("not-seated");
    const bots = { ...t, seats: { ...t.seats, north: { kind: "bot", skill: "expert" } } } as TableState;
    expect(viewFor(bots, "alice").canDeal).toBe(false);
  });

  it("rotates dealer and vulnerability by board at a running-totals table", () => {
    let t = fourHumans("duplicate");
    const random = seededRandom(1);
    const seen: [string, string][] = [];
    for (let i = 0; i < 5; i++) {
      t = sendOk(othersReady(t, "p0"), "p0", { type: "deal" }, 1, random);
      expect(t.handNumber).toBe(i + 1);
      seen.push([t.game!.dealer, t.game!.vulnerability]);
      // everyone passes: passed-out
      for (let k = 0; k < 4; k++) t = sendOk(t, `p${(i + k) % 4}`, act(t, pass(t.game!.currentActor)));
      expect(t.game!.phase).toBe("passed-out");
    }
    expect(seen).toEqual([["north", "None"], ["east", "NS"], ["south", "EW"], ["west", "Both"], ["north", "NS"]]);
    expect(t.totals).toEqual({ ns: 0, ew: 0 });
  });

  it("passes out, allows the next deal, and refuses seat changes during a hand", () => {
    let t = fourHumans();
    t = sendOk(t, "p0", { type: "deal" }, 1, seededRandom(2));
    expect(send(t, "p0", { type: "setBot", seat: "east", skill: "expert" }).refused).toBe("hand-in-progress");
    expect(send(t, "p0", { type: "clearSeat", seat: "east" }).refused).toBe("hand-in-progress");
    expect(send(t, "p0", { type: "deal" }).refused).toBe("not-ready");
    for (let k = 0; k < 4; k++) t = sendOk(t, `p${k}`, act(t, pass(t.game!.currentActor)));
    expect(t.game!.phase).toBe("passed-out");
    expect(viewFor(t, "p1").canDeal).toBe(true);
    t = sendOk(othersReady(t, "p1"), "p1", { type: "deal" }, 1, seededRandom(3));
    expect(t.handNumber).toBe(2);
    expect(t.game!.dealer).toBe("east");
  });
});

describe("acting", () => {
  it("checks turn, legality, and staleness", () => {
    const t = sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(4));
    expect(send(t, "p1", act(t, pass("east"))).refused).toBe("not-your-turn");
    expect(send(t, "p1", act(t, pass("north"))).refused).toBe("not-your-turn");
    expect(send(t, "p0", { ...act(t, pass("north")), revision: 99 }).refused).toBe("stale");
    const opened = sendOk(t, "p0", act(t, { type: "bid", seat: "north", bid: "2hearts" }));
    expect(opened.game!.auction).toHaveLength(1);
    const again = send(opened, "p0", act(t, { type: "bid", seat: "north", bid: "2hearts" }));
    expect(again.refused).toBe("stale");
    expect(again.state.game!.auction).toHaveLength(1);
    const low = send(opened, "p1", act(opened, { type: "bid", seat: "east", bid: "1clubs" }));
    expect(low.refused).toBe("illegal");
    expect(low.state).toBe(opened);
  });

  it("lets a human declarer play dummy but not a human dummy", () => {
    let t = sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(5));
    t = sendOk(t, "p0", act(t, { type: "bid", seat: "north", bid: "1spades" }));
    for (const [p, seat] of [["p1", "east"], ["p2", "south"], ["p3", "west"]] as const) t = sendOk(t, p, act(t, pass(seat)));
    expect(t.game!.contract!.declarer).toBe("north");
    expect(t.game!.currentActor).toBe("east");
    const lead = t.game!.hands.east[0]!;
    t = sendOk(t, "p1", act(t, { type: "play", seat: "east", card: lead }));
    expect(t.game!.currentActor).toBe("south");
    const card = t.game!.hands.south.find((c) => c.suit === lead.suit) ?? t.game!.hands.south[0]!;
    const play: GameAction = { type: "play", seat: "south", card };
    expect(send(t, "p2", act(t, play)).refused).toBe("not-your-turn");
    expect(send(t, "p1", act(t, play)).refused).toBe("not-your-turn");
    const next = sendOk(t, "p0", act(t, play));
    expect(next.game!.currentTrick).toHaveLength(2);
  });
});

describe("bots", () => {
  it("transfers both declaring-side plays to a human dummy when declarer is a bot", async () => {
    let t = sendOk(newTable(), "alice", { type: "sit", seat: "south" });
    for (const seat of ["north", "east", "west"] as const) t = sendOk(t, "alice", { type: "setBot", seat, skill: "advanced" });
    t = sendOk(t, "alice", { type: "deal" }, 1, seededRandom(7));
    // Model both declaring-side turns after the opening lead.
    const game = {
      ...t.game!, phase: "play" as const,
      contract: { level: 1 as const, strain: "spades" as const, declarer: "north" as const, doubled: 0 as const },
      currentActor: "north" as const,
      currentTrick: [
        { seat: "east" as const, card: t.game!.hands.east[0]! },
        { seat: "south" as const, card: t.game!.hands.south[0]! },
        { seat: "west" as const, card: t.game!.hands.west[0]! }
      ]
    };
    const declarerTurn: TableState = { ...t, game };
    expect(botToAct(declarerTurn)).toBeUndefined();
    const ledSuit = game.currentTrick[0]!.card.suit;
    const declarerCard = game.hands.north.find((card) => validatePlay(game.hands.north, card, ledSuit).legal)!;
    expect(send(declarerTurn, "alice", act(declarerTurn, { type: "play", seat: "north", card: declarerCard })).refused).toBeUndefined();

    const dummyTurn: TableState = { ...t, game: { ...game, currentActor: "south", currentTrick: [game.currentTrick[0]!] } };
    expect(botToAct(dummyTurn)).toBeUndefined();
    const dummyLedSuit = dummyTurn.game!.currentTrick[0]!.card.suit;
    const dummyCard = dummyTurn.game!.hands.south.find((card) => validatePlay(dummyTurn.game!.hands.south, card, dummyLedSuit).legal)!;
    expect(send(dummyTurn, "alice", act(dummyTurn, { type: "play", seat: "south", card: dummyCard })).refused).toBeUndefined();
  });

  it("plays a full hand with one human and three bots and credits the side that scored", async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const t = sendOk(tableWithBots("duplicate"), "alice", { type: "deal" }, 1, seededRandom(seed));
      const done = await playOut(t);
      expectTotals(done);
    }
  });

  it("credits totals correctly for north-south and east-west declarers, made and failed", async () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40 && seen.size < 4; seed++) {
      const done = await playOut(sendOk(fourHumans("duplicate"), "p0", { type: "deal" }, 1, seededRandom(seed)));
      expectTotals(done);
      const game = done.game!;
      if (game.phase !== "complete") continue;
      const ns = ["north", "south"].includes(game.contract!.declarer);
      seen.add(`${ns ? "ns" : "ew"}-${game.score!.undertricks > 0 ? "failed" : "made"}`);
    }
    expect([...seen].sort()).toEqual(["ew-failed", "ew-made", "ns-failed", "ns-made"]);
  });

  it("schedules the next bot decision", async () => {
    let t = tableWithBots();
    t = sendOk(t, "alice", { type: "deal" }, 100, seededRandom(1));
    // dealer north is the human; after alice's bid east (a bot) is to act
    expect(botToAct(t)).toBeUndefined();
    expect(botWake(t)).toBeUndefined();
    t = sendOk(t, "alice", act(t, pass("north")), 500);
    expect(botToAct(t)).toBe("east");
    expect(botWake(t)).toBe(500 + 1000);
    // stale bot events are ignored
    const ignored = reduce(t, { type: "bot", revision: t.revision - 1, action: pass("east"), at: 600 }, seededRandom(1));
    expect(ignored.state).toBe(t);
    expect(reduce(t, { type: "bot", revision: t.revision, action: pass("south"), at: 600 }, seededRandom(1)).state).toBe(t);
    const done = await playOut(t);
    expect(["complete", "passed-out"]).toContain(done.game!.phase);
  });

  it("adds the trick pause right after a completed trick", async () => {
    const t = sendOk(tableWithBots(), "alice", { type: "deal" }, 1, seededRandom(1));
    let sawTrick = false;
    await playOut(t, (s, action) => {
      if (s.trickJustCompleted && botToAct(s)) {
        sawTrick = true;
        expect(botWake(s)).toBe(s.turnSince + 3000);
      } else if (action.type === "play" && botToAct(s) && !s.trickJustCompleted) {
        expect(botWake(s)).toBe(s.turnSince + 1000);
      }
    });
    expect(sawTrick).toBe(true);
  });
});

/** Plays bots until a human is to act, so the table rests on a human decision. */
async function botsUntilHuman(state: TableState): Promise<TableState> {
  let t = state;
  for (let seat = botToAct(t); seat !== undefined; seat = botToAct(t)) {
    const { chooseBotAction } = await import("./hand.js");
    t = reduce(t, { type: "bot", revision: t.revision, action: (await chooseBotAction(t))!, at: 5 }, seededRandom(1)).state;
  }
  return t;
}

describe("completed hand invalidation", () => {
  it("requires every captured human participant and keeps the hand visible after invalidation", async () => {
    let done: TableState | undefined;
    for (let seed = 1; seed <= 8 && !done; seed++) {
      let started = sendOk(fourHumans("rubber"), "p0", { type: "deal" }, 1, seededRandom(seed));
      started = sendOk(started, "p3", { type: "leave" });
      const candidate = await playOut(started);
      if (candidate.game?.phase === "complete") done = candidate;
    }
    expect(done?.game?.phase).toBe("complete");
    let table = done!;
    expect(table.invalidation?.participants).toHaveLength(4);
    expect(send(table, "spectator", { type: "invalidateHand" }).refused).toBe("not-allowed");
    table = sendOk(table, "p0", { type: "invalidateHand" });
    expect(table.invalidation).toMatchObject({ votes: ["p0"], invalidated: false });
    table = sendOk(table, "p1", { type: "invalidateHand" });
    table = sendOk(table, "p2", { type: "invalidateHand" });
    expect(table.invalidation?.invalidated).toBe(false);
    expect(viewFor(table, "p3")).toMatchObject({ invalidation: { eligible: true, voted: false }, revealed: table.game?.initialDeal });
    table = sendOk(table, "p3", { type: "invalidateHand" });
    expect(table.invalidation?.invalidated).toBe(true);
    expect(table.rubber?.hands.at(-1)?.invalidated).toBe(true);
    expect(viewFor(table, "p0")).toMatchObject({ invalidation: { votes: 4, required: 4, eligible: true, voted: true, invalidated: true }, revealed: table.game?.initialDeal });
    expect(send(table, "p0", { type: "invalidateHand" }).state).toBe(table);
  });

  it("allows a solo human to invalidate a completed hand against bots", async () => {
    let done: TableState | undefined;
    for (let seed = 1; seed <= 8 && !done; seed++) {
      const candidate = await playOut(sendOk(tableWithBots("rubber"), "alice", { type: "deal" }, 1, seededRandom(seed)));
      if (candidate.game?.phase === "complete") done = candidate;
    }
    expect(done?.game?.phase).toBe("complete");
    const invalidated = sendOk(done!, "alice", { type: "invalidateHand" });
    expect(invalidated.invalidation).toMatchObject({ invalidated: true, participants: ["alice"] });
    expect(invalidated.rubber?.hands.at(-1)?.invalidated).toBe(true);
  });
});

describe("taking back", () => {
  it("rewinds the sender's last call along with every bot action since", async () => {
    let t = await botsUntilHuman(sendOk(tableWithBots(), "alice", { type: "deal" }, 1, seededRandom(7)));
    const before = t;
    const seat = t.game!.currentActor;
    expect(seat).toBe("north");
    t = sendOk(t, "alice", act(t, pass("north")));
    t = await botsUntilHuman(t);
    expect(t.game!.auction.length).toBeGreaterThan(before.game!.auction.length + 1);
    const back = sendOk(t, "alice", { type: "takeBack" }, 9);
    expect(back.game!.auction).toEqual(before.game!.auction);
    expect(back.game!.currentActor).toBe("north");
    expect(back.revision).toBe(t.revision + 1);
    expect(botToAct(back)).toBeUndefined();
    // the new call replaces the taken-back one
    const again = sendOk(back, "alice", act(back, { type: "bid", seat: "north", bid: "7notrump" }));
    expect(again.game!.auction.at(-1)!.bid).toBe("7notrump");
  });

  it("takes back a card played to a trick", async () => {
    let t = sendOk(tableWithBots(), "alice", { type: "deal" }, 1, seededRandom(7));
    t = await playOut(t, undefined, (state) => state.game!.phase === "play" && state.game!.currentTrick.length > 0 && botToAct(state) === undefined);
    const before = t;
    const seat = t.game!.currentActor;
    const card = before.game!.hands[seat].find((c) => validatePlay(before.game!.hands[seat], c, before.game!.currentTrick[0]?.card.suit).legal)!;
    t = sendOk(t, "alice", act(t, { type: "play", seat, card }));
    const back = sendOk(t, "alice", { type: "takeBack" });
    expect(back.game!.currentTrick).toEqual(before.game!.currentTrick);
    expect(back.game!.hands[seat]).toEqual(before.game!.hands[seat]);
  });

  it("never undoes another human's decision, and refuses with nothing of yours to take back", () => {
    let t = sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(4));
    expect(send(t, "p0", { type: "takeBack" }).refused).toBe("not-allowed");
    t = sendOk(t, "p0", act(t, pass("north")));
    t = sendOk(t, "p1", act(t, pass("east")));
    expect(send(t, "p0", { type: "takeBack" }).refused).toBe("not-allowed");
    expect(send(t, "zed", { type: "takeBack" }).refused).toBe("not-seated");
    const back = sendOk(t, "p1", { type: "takeBack" });
    expect(back.game!.auction).toHaveLength(1);
    expect(back.game!.currentActor).toBe("east");
  });
});

describe("cancelling and leaving a hand", () => {
  it("lets only the host cancel the hand in progress, unscored", () => {
    let t = sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(4));
    t = sendOk(t, "p0", act(t, { type: "bid", seat: "north", bid: "1clubs" }));
    expect(send(t, "p1", { type: "cancelHand" }).refused).toBe("not-allowed");
    const cancelled = sendOk(t, "p0", { type: "cancelHand" });
    expect(cancelled.game).toBeUndefined();
    expect(cancelled.totals).toEqual({ ns: 0, ew: 0 });
    expect(viewFor(cancelled, "p0").canDeal).toBe(true);
    expect(send(cancelled, "p0", { type: "cancelHand" }).refused).toBe("not-allowed");
    expect(sendOk(cancelled, "p2", { type: "deal" }, 1, seededRandom(5)).handNumber).toBe(2);
  });

  it("hands a leaving player's seat to a bot mid-hand and passes host on", () => {
    const t = sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(4));
    const left = sendOk(t, "p0", { type: "leave" });
    expect(left.seats.north).toEqual({ kind: "bot", skill: "intermediate" });
    expect(left.host).toBe("p1");
    expect(left.game).toBe(t.game);
    expect(botToAct(left)).toBe("north");
  });

  it("abandons the hand when the last human leaves it", () => {
    const t = sendOk(tableWithBots(), "alice", { type: "deal" }, 1, seededRandom(4));
    const left = sendOk(t, "alice", { type: "leave" });
    expect(left.game).toBeUndefined();
    expect(left.seats.north).toEqual({ kind: "empty" });
    expect(botToAct(left)).toBeUndefined();
  });
});

describe("rubber scoring", () => {
  const passOut = (start: TableState): TableState => {
    let t = start;
    for (let k = 0; k < 4; k++) {
      const seat = t.game!.currentActor;
      const s = t.seats[seat];
      t = sendOk(t, s.kind === "human" ? s.player : "", act(t, pass(seat)));
    }
    return t;
  };
  const game = (side: "NS" | "EW", id: string) => ({ handId: id, below: { NS: side === "NS" ? 120 : 0, EW: side === "EW" ? 120 : 0 }, above: { NS: 0, EW: 0 } });

  it("scores rubbers at new tables: dealer from North, vulnerability from games won, passed-out hands unscored", () => {
    let t = fourHumans();
    expect(t.scoring).toBe("rubber");
    const seen: [string, string][] = [];
    for (let i = 0; i < 3; i++) {
      t = sendOk(othersReady(t, "p0"), "p0", { type: "deal" }, 1, seededRandom(i + 1));
      seen.push([t.game!.dealer, t.game!.vulnerability]);
      expect(t.rubber!.activeHandId).toBe(`hand-${i + 1}`);
      t = passOut(t);
    }
    expect(seen).toEqual([["north", "None"], ["east", "None"], ["south", "None"]]);
    expect(t.rubber!.hands.map(hand => hand.passedOut)).toEqual([true, true, true]);
    expect(t.totals).toEqual({ ns: 0, ew: 0 });
    expect(viewFor(t, "p0")).toMatchObject({ scoring: "rubber", rubber: t.rubber });
  });

  it("deals vulnerable after a game, and starts a new rubber once one is won", () => {
    const t = fourHumans();
    const oneGame = { ...t, rubber: { hands: [game("NS", "hand-1")], lastDealer: "north" as const, activeHandId: "hand-1" } };
    const dealt = sendOk(oneGame, "p0", { type: "deal" });
    expect([dealt.game!.dealer, dealt.game!.vulnerability]).toEqual(["east", "NS"]);
    expect(dealt.rubber!.hands).toHaveLength(1);
    const won = { ...t, rubber: { hands: [game("NS", "hand-1"), game("NS", "hand-2")], lastDealer: "east" as const, activeHandId: "hand-2" } };
    const fresh = sendOk(won, "p0", { type: "deal" });
    expect([fresh.game!.dealer, fresh.game!.vulnerability]).toEqual(["north", "None"]);
    expect(fresh.rubber).toEqual({ hands: [], lastDealer: "north", activeHandId: "hand-1" });
    expect(fresh.rubberParticipants).toEqual([]);
    expect(fresh.rubberHandParticipants).toEqual([
      { player: "p0", side: "NS" }, { player: "p1", side: "EW" }, { player: "p2", side: "NS" }, { player: "p3", side: "EW" }
    ]);
    expect(fresh.rubberTracking).toBe(true);
  });

  it("records unique human participants and sides through seat replacement for the current rubber", () => {
    const first = sendOk(fourHumans(), "p0", { type: "deal" });
    expect(first.rubberParticipants).toEqual([]);
    expect(first.rubberHandParticipants).toEqual([
      { player: "p0", side: "NS" }, { player: "p1", side: "EW" }, { player: "p2", side: "NS" }, { player: "p3", side: "EW" }
    ]);
    const completed = passOut(first);
    expect(completed.rubberParticipants).toEqual(first.rubberHandParticipants);
    expect(completed.rubberHandParticipants).toBeUndefined();
    const betweenHandBase = withoutGame(completed);
    const betweenHands: TableState = { ...betweenHandBase, seats: { ...completed.seats, east: { kind: "human", player: "replacement", name: "R", since: 5 } } };
    const next = sendOk(betweenHands, "p0", { type: "deal" });
    expect(next.rubberParticipants).toEqual(completed.rubberParticipants);
    expect(next.rubberHandParticipants).toContainEqual({ player: "replacement", side: "EW" });
  });

  it("drops current-hand participants when a hand is canceled before completion", () => {
    const first = sendOk(fourHumans(), "p0", { type: "deal" });
    const canceled = sendOk(first, "p0", { type: "cancelHand" });
    expect(canceled.rubberParticipants).toEqual([]);
    expect(canceled.rubberHandParticipants).toBeUndefined();
    const replacement: TableState = { ...canceled, seats: { ...canceled.seats, east: { kind: "human", player: "replacement", name: "R", since: 5 } } };
    const next = sendOk(replacement, "p0", { type: "deal" });
    expect(next.rubberHandParticipants).not.toContainEqual({ player: "p1", side: "EW" });
    expect(next.rubberHandParticipants).toContainEqual({ player: "replacement", side: "EW" });
  });

  it("does not start rating participation tracking partway through a legacy rubber", () => {
    const legacyBase = withoutGame(fourHumans());
    const legacy: TableState = { ...legacyBase, handNumber: 5, rubber: { hands: [], activeHandId: "hand-5" } };
    const next = sendOk(legacy, "p0", { type: "deal" });
    expect(next.rubberTracking).toBeUndefined();
    expect(next.rubberParticipants).toBeUndefined();
    expect(next.rubberHandParticipants).toBeUndefined();
  });

  it("records a played hand on the rubber and leaves the running totals alone", async () => {
    for (const seed of [1, 2, 3]) {
      const done = await playOut(sendOk(tableWithBots(), "alice", { type: "deal" }, 1, seededRandom(seed)));
      expect(done.totals).toEqual({ ns: 0, ew: 0 });
      expect(done.rubber!.hands.map((hand) => hand.handId)).toEqual(done.game!.phase === "complete" ? ["hand-1"] : []);
    }
  });

  it("keeps running totals at a table stored before rubber scoring", () => {
    const legacy = Object.fromEntries(Object.entries(fourHumans()).filter(([key]) => key !== "scoring")) as TableState;
    const dealt = sendOk(legacy, "p0", { type: "deal" });
    expect(dealt.rubber).toBeUndefined();
    expect(viewFor(dealt, "p0").scoring).toBe("duplicate");
    expect(viewFor(dealt, "p0").rubber).toBeUndefined();
  });
});

describe("ready for the next hand", () => {
  const passedOut = (start: TableState): TableState => {
    let t = start;
    for (let k = 0; k < 4; k++) {
      const s = t.seats[t.game!.currentActor];
      t = sendOk(t, s.kind === "human" ? s.player : "", act(t, pass(t.game!.currentActor)));
    }
    return t;
  };

  it("deals the first hand at once, then waits for every seated human to confirm the next", () => {
    const first = sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(2));
    expect(first.handNumber).toBe(1);
    let t = passedOut(first);
    expect(readyNeeded(t)).toEqual(["p0", "p1", "p2", "p3"]);
    t = sendOk(t, "p2", { type: "deal" });
    expect(t.handNumber).toBe(1);
    expect(t.nextHandReady).toEqual(["p2"]);
    expect(viewFor(t, "p0").nextHand).toEqual({ ready: ["south"], waitingOn: ["north", "east", "west"] });
    // A second confirmation changes nothing.
    const again = send(t, "p2", { type: "deal" });
    expect(again.refused).toBeUndefined();
    expect(again.state).toBe(t);
    t = sendOk(sendOk(t, "p0", { type: "deal" }), "p3", { type: "deal" });
    expect(t.handNumber).toBe(1);
    expect(dealsNow(t, "p1")).toBe(true);
    t = sendOk(t, "p1", { type: "deal" }, 1, seededRandom(3));
    expect(t.handNumber).toBe(2);
    expect("nextHandReady" in t).toBe(false);
    expect(viewFor(t, "p0").nextHand).toBeUndefined();
  });

  it("does not wait for bots, away players, or seats a bot is standing in for", async () => {
    let t = await playOut(sendOk(tableWithBots(), "alice", { type: "deal" }, 1, seededRandom(4)));
    expect(readyNeeded(t)).toEqual(["alice"]);
    expect(sendOk(t, "alice", { type: "deal" }, 1, seededRandom(5)).handNumber).toBe(2);

    t = passedOut(sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(2)));
    t = { ...t, awaySince: { p3: 5 }, seats: { ...t.seats, east: { kind: "human", player: "p1", name: "P1", since: 1, standIn: "advanced" } } };
    expect(readyNeeded(t)).toEqual(["p0", "p2"]);
    t = sendOk(t, "p0", { type: "deal" });
    expect(viewFor(t, "p0").nextHand).toEqual({ ready: ["north"], waitingOn: ["south"] });
    expect(sendOk(t, "p2", { type: "deal" }, 1, seededRandom(3)).handNumber).toBe(2);
  });

  it("deals on a repeated confirmation once the players it waited for have gone away", () => {
    let t = passedOut(sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(2)));
    t = sendOk(t, "p0", { type: "deal" });
    t = { ...t, awaySince: { p1: 5, p2: 5, p3: 5 } };
    expect(viewFor(t, "p0").nextHand).toEqual({ ready: ["north"], waitingOn: [] });
    expect(sendOk(t, "p0", { type: "deal" }, 1, seededRandom(3)).handNumber).toBe(2);
  });

  it("forgets confirmations when the hand is cancelled", () => {
    let t = passedOut(sendOk(fourHumans(), "p0", { type: "deal" }, 1, seededRandom(2)));
    t = sendOk(t, "p1", { type: "deal" });
    t = sendOk(othersReady(t, "p0"), "p0", { type: "deal" }, 1, seededRandom(3));
    const cancelled = sendOk(t, "p0", { type: "cancelHand" });
    expect("nextHandReady" in cancelled).toBe(false);
    // With no hand on the table there is nothing to look over, so the next deal is immediate.
    expect(sendOk(cancelled, "p1", { type: "deal" }, 1, seededRandom(4)).handNumber).toBe(3);
  });
});

describe("trusted all-bot session starts", () => {
  it("requires four built-in bots and the matching duplicate board; players cannot trigger it", () => {
    const board = { index: 0, number: 8, dealer: "west", vulnerability: "Both", deal: deal(createDeck()) } as const;
    const seats = Object.fromEntries(SEATS.map((seat) => [seat, { kind: "bot", skill: "beginner", character: "ray" }])) as TableState["seats"];
    const state = { ...newTable(), scoring: "duplicate", sessionId: "round", seats } as const;
    expect(send(state, "observer", { type: "deal" }).refused).toBe("not-seated");
    expect(dealBotSessionHand(state, board, 10).state.game).toMatchObject({ dealer: "west", vulnerability: "Both", initialDeal: board.deal });
    expect(dealBotSessionHand({ ...state, seats: { ...seats, east: { kind: "empty" } } }, board, 10).refused).toBe("not-ready");
    expect(dealBotSessionHand(state, { ...board, index: 1 }, 10).refused).toBe("not-ready");
    expect(dealBotSessionHand(dealBotSessionHand(state, board, 10).state, { ...board, index: 1 }, 11).refused).toBe("not-ready");
  });
});

it("counts a passed-out deal and starts a new rubber after a draw", () => {
  const table = { ...fourHumans(), rubber: { maxHands: 1, hands: [] } };
  let state = sendOk(table, "p0", { type: "deal" }, 1, seededRandom(2));
  for (let i = 0; i < 4; i++) {
    const seat = state.game!.currentActor;
    state = sendOk(state, `p${SEATS.indexOf(seat)}`, act(state, pass(seat)));
  }
  expect(state.rubber?.hands).toMatchObject([{ passedOut: true }]);
  const next = sendOk(othersReady(state, "p0"), "p0", { type: "deal" }, 2, seededRandom(3));
  expect(next.rubber).toMatchObject({ maxHands: 1, lastDealer: "north", hands: [] });
});
