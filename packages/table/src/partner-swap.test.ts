import { describe, expect, it } from "vitest";
import type { GameAction, Seat } from "@contractplay/core";
import { botToAct } from "./hand.js";
import { reduce } from "./reduce.js";
import { newTable, othersReady, playOut, seededRandom, send, sendOk, tableWithBots } from "./test-helpers.js";
import { viewFor } from "./view.js";
import type { TableState } from "./state.js";

/** Ann sits North and Ben South, partnered against two bots. */
function partners(): TableState {
  let t = sendOk(newTable(), "ann", { type: "sit", seat: "north" });
  t = sendOk(t, "ben", { type: "sit", seat: "south" });
  t = sendOk(t, "ann", { type: "setBot", seat: "east", skill: "advanced" });
  return sendOk(t, "ann", { type: "setBot", seat: "west", skill: "advanced" });
}

const dealNext = (t: TableState, by = "ann") => sendOk(othersReady(t, by), by, { type: "deal" }, 1, seededRandom(t.handNumber + 3));

function act(t: TableState, action: GameAction): TableState {
  const occupant = t.seats[action.seat];
  const out = botToAct(t) === action.seat
    ? reduce(t, { type: "bot", revision: t.revision, action, at: 5 }, seededRandom(1))
    : reduce(t, { type: "message", player: occupant.kind === "human" ? occupant.player : "", at: 5,
      message: { type: "act", handNumber: t.handNumber, revision: t.revision, action } }, seededRandom(1));
  if (out.refused || out.state === t) throw new Error(`refused ${out.refused} ${JSON.stringify(action)}`);
  return out.state;
}

/** Runs the auction so that `opener` bids 1NT and everyone else passes: `opener` declares. */
function auction(t: TableState, opener: Seat): TableState {
  let opened = false;
  while (t.game?.phase === "auction") {
    const seat = t.game.currentActor;
    const bid = seat === opener && !opened ? "1notrump" : "pass";
    if (bid !== "pass") opened = true;
    t = act(t, { type: "bid", seat, bid });
  }
  return t;
}

const occupant = (t: TableState, seat: Seat) => { const s = t.seats[seat]; return s.kind === "human" ? s.player : s.kind; };

describe("human partners take turns declaring", () => {
  it("swaps seats when the same human would declare twice in a row for the side", async () => {
    let t = auction(dealNext(partners()), "north");
    expect(occupant(t, "north")).toBe("ann");
    expect(t.declarers?.NS).toBe("ann");
    expect(viewFor(t, "ann").seatSwap).toBeUndefined();

    // An opponents' contract in between neither counts nor resets the turn.
    t = auction(dealNext(await playOut(t)), "east");
    expect(occupant(t, "north")).toBe("ann");

    t = auction(dealNext(await playOut(t)), "north");
    expect(t.game?.contract?.declarer).toBe("north");
    expect([occupant(t, "north"), occupant(t, "south")]).toEqual(["ben", "ann"]);
    expect(t.declarers?.NS).toBe("ben");
    expect(viewFor(t, "ben").yourSeat).toBe("north");
    expect(viewFor(t, "ann").seatSwap).toEqual({ reason: "turn", side: "NS" });
    // Nobody can take back a call their partner made from the seat before the swap.
    expect(send(t, "ann", { type: "takeBack" }).refused).toBe("not-allowed");
    expect(send(t, "ben", { type: "takeBack" }).refused).toBe("not-allowed");

    // Ann declares from South next: her turn again, so no swap.
    t = auction(dealNext(await playOut(t)), "south");
    expect([occupant(t, "north"), occupant(t, "south")]).toEqual(["ben", "ann"]);
    expect(t.declarers?.NS).toBe("ann");
    expect(viewFor(t, "ann").seatSwap).toBeUndefined();
  });

  it("forgets a declarer turn that is taken back or cancelled", () => {
    const t = auction(dealNext(partners()), "north");
    expect(t.declarers?.NS).toBe("ann");
    const rewound = sendOk(t, "ben", { type: "takeBack" });
    expect(rewound.game?.phase).toBe("auction");
    expect(rewound.declarers?.NS).toBeUndefined();
    expect(auction(rewound, "north").declarers?.NS).toBe("ann");
    expect(sendOk(t, "ann", { type: "cancelHand" }).declarers?.NS).toBeUndefined();
  });

  it("does not swap when either partner is a bot or a stand-in", async () => {
    let t = auction(dealNext(tableWithBots(), "alice"), "north");
    t = auction(dealNext(await playOut(t), "alice"), "north");
    expect(occupant(t, "north")).toBe("alice");
    expect(viewFor(t, "alice").seatSwap).toBeUndefined();

    let p = sendOk(dealNext(partners()), "ben", { type: "autoPlay" });
    p = auction(p, "north");
    p = auction(dealNext(await playOut(p)), "north");
    expect(occupant(p, "north")).toBe("ann");
  });
});

/** The opening lead's seat plays its first card. */
const lead = (t: TableState) => act(t, { type: "play", seat: t.game!.currentActor, card: t.game!.hands[t.game!.currentActor][0]! });

describe("agreed seat swaps between human partners", () => {
  it("swaps seats only when the partner accepts", () => {
    let t = partners();
    expect(viewFor(t, "ann").canProposeSwap).toBe(true);
    t = sendOk(t, "ann", { type: "proposeSeatSwap" });
    const id = t.swapProposal!.id;
    expect(viewFor(t, "ben").swapProposal).toEqual({ id, from: "north", to: "south" });
    expect(viewFor(t, "ann").canProposeSwap).toBeFalsy();
    expect(send(t, "ann", { type: "proposeSeatSwap" }).refused).toBe("not-allowed");
    expect(send(t, "ann", { type: "answerSeatSwap", id, approve: true }).refused).toBe("not-allowed");
    expect(send(t, "ben", { type: "answerSeatSwap", id: id + 1, approve: true }).refused).toBe("stale");

    t = sendOk(t, "ben", { type: "answerSeatSwap", id, approve: true });
    expect([occupant(t, "north"), occupant(t, "south")]).toEqual(["ben", "ann"]);
    expect(t.swapProposal).toBeUndefined();
    expect(viewFor(t, "ann").seatSwap).toEqual({ reason: "agreed", side: "NS" });
  });

  it("refuses swaps that would show a partner hidden cards", () => {
    // A proposal made between hands lapses when the next hand is dealt.
    expect(dealNext(sendOk(partners(), "ann", { type: "proposeSeatSwap" })).swapProposal).toBeUndefined();

    let t = dealNext(partners());
    expect(viewFor(t, "ann").canProposeSwap).toBeFalsy();
    expect(send(t, "ann", { type: "proposeSeatSwap" }).refused).toBe("not-allowed");
    t = auction(t, "north");
    expect(send(t, "ann", { type: "proposeSeatSwap" }).refused).toBe("not-allowed");
    // Once dummy is face up, the declaring partners have nothing left to hide from each other.
    t = lead(t);
    expect(viewFor(t, "ben").canProposeSwap).toBe(true);

    const defending = lead(auction(dealNext(partners()), "east"));
    expect(send(defending, "ann", { type: "proposeSeatSwap" }).refused).toBe("not-allowed");
  });

  it("leaves a hint seen for the pending decision with the seat", () => {
    let t = lead(auction(dealNext(partners()), "north"));
    t = sendOk(t, "ann", { type: "setHints", enabled: true });
    t = sendOk(t, "ann", { type: "proposeSeatSwap" });
    t = sendOk(t, "ben", { type: "answerSeatSwap", id: t.swapProposal!.id, approve: true });
    expect(occupant(t, "north")).toBe("ben");
    expect(t.hintSeen).toBe("ben");
  });

  it("lets the partner decline and the proposer withdraw", () => {
    const t = sendOk(partners(), "ann", { type: "proposeSeatSwap" });
    const id = t.swapProposal!.id;
    for (const player of ["ann", "ben"]) {
      const after = sendOk(t, player, { type: "answerSeatSwap", id, approve: false });
      expect(after.swapProposal).toBeUndefined();
      expect(occupant(after, "north")).toBe("ann");
    }
  });

  it("is only offered between two human partners and lapses when one leaves", () => {
    const solo = tableWithBots();
    expect(viewFor(solo, "alice").canProposeSwap).toBeFalsy();
    expect(send(solo, "alice", { type: "proposeSeatSwap" }).refused).toBe("not-allowed");

    const proposed = sendOk(partners(), "ann", { type: "proposeSeatSwap" });
    expect(sendOk(proposed, "ben", { type: "leave" }).swapProposal).toBeUndefined();
  });

  it("keeps a pending hand limit vote through the swap", () => {
    let t = lead(auction(dealNext(partners()), "north"));
    t = sendOk(t, "ann", { type: "setRubberLimit", maxHands: 6, handNumber: t.handNumber, revision: t.revision });
    expect(t.limitVote).toBeDefined();
    t = sendOk(t, "ann", { type: "proposeSeatSwap" });
    t = sendOk(t, "ben", { type: "answerSeatSwap", id: t.swapProposal!.id, approve: true });
    expect(occupant(t, "north")).toBe("ben");
    expect(t.limitVote).toBeDefined();
  });
});
