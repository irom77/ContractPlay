import { describe, expect, it } from "vitest";
import { createDeck, deal, type Card, type Seat } from "./cards.js";
import { applyAction, claimSeatFor, createGameState, playContextFor, remainingTricks, tricksWonBySide, redoAction, replayActions, rewindTo, undoAction } from "./game.js";
import { trickWinner } from "./rules.js";

const initial = () => createGameState({ deal: deal(createDeck()), dealer: "north", vulnerability: "None" });
const eastWestHighPointDeal = () => {
  const cards = createDeck();
  const honors = cards.filter((card) => ["A", "K", "Q", "J"].includes(card.rank));
  const fillers = cards.filter((card) => !["A", "K", "Q", "J"].includes(card.rank));
  const hands: Record<Seat, Card[]> = { north: [], east: [], south: [], west: [] };
  honors.forEach((card, index) => hands[index < 8 ? "east" : "west"].push(card));
  for (const seat of ["north", "east", "south", "west"] as const) {
    while (hands[seat].length < 13) hands[seat].push(fillers.shift()!);
  }
  return hands;
};
const bid = (state: ReturnType<typeof initial>, seat: Seat, call: "pass" | "double" | "redouble" | "1hearts" | "1clubs") => {
  const result = applyAction(state, { type: "bid", seat, bid: call });
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
};
const play = (state: ReturnType<typeof initial>, seat: Seat, card: Card) => {
  const result = applyAction(state, { type: "play", seat, card });
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
};

describe("immutable bridge game transitions", () => {
  it("starts MiniBridge with automatic HCP totals and resolves partnership and declarer ties", () => {
    const state = createGameState({ deal: deal(createDeck()), dealer: "east", vulnerability: "None", mode: "minibridge" });

    expect(state.phase).toBe("contract-choice");
    expect(state.currentActor).toBe("south");
    expect(state.highCardPoints).toEqual({ north: 10, east: 10, south: 10, west: 10 });
  });

  it("makes the higher-point partnership declarer", () => {
    const state = createGameState({ deal: eastWestHighPointDeal(), dealer: "west", vulnerability: "None", mode: "minibridge" });
    expect(state.highCardPoints).toEqual({ north: 0, east: 20, south: 0, west: 20 });
    expect(state.currentActor).toBe("west");
  });

  it("lets only the MiniBridge declarer choose a valid contract and records it for replay", () => {
    const state = createGameState({ deal: deal(createDeck()), dealer: "north", vulnerability: "None", mode: "minibridge" });
    const rejected = applyAction(state, { type: "chooseContract", seat: "south", level: 1, strain: "notrump" });
    expect(rejected).toMatchObject({ ok: false, error: { code: "wrong-actor" } });

    const invalid = applyAction(state, { type: "chooseContract", seat: "north", level: 8 as 1, strain: "notrump" });
    expect(invalid).toMatchObject({ ok: false, error: { code: "invalid-contract" } });
    expect(state.phase).toBe("contract-choice");

    const chosen = applyAction(state, { type: "chooseContract", seat: "north", level: 3, strain: "notrump" });
    expect(chosen).toMatchObject({ ok: true, state: { phase: "play", currentActor: "east", contract: { level: 3, strain: "notrump", declarer: "north", doubled: 0 } } });
    if (!chosen.ok) throw new Error("Expected a legal MiniBridge contract");
    expect(rewindTo(chosen.state, 0).phase).toBe("contract-choice");
    expect(redoAction(rewindTo(chosen.state, 0)).contract).toEqual(chosen.state.contract);
  });

  it("ends a passed-out auction after four passes", () => {
    const start = initial();
    const end = bid(bid(bid(bid(start, "north", "pass"), "east", "pass"), "south", "pass"), "west", "pass");
    expect(end.phase).toBe("passed-out");
    expect(end.contract).toBeUndefined();
    expect(start.auction).toHaveLength(0);
  });

  it("resolves the first bidder in the declaring partnership as declarer", () => {
    const state = [
      ["north", "1hearts"], ["east", "pass"], ["south", "pass"], ["west", "pass"]
    ].reduce((current, [seat, call]) => bid(current, seat as Seat, call as "1hearts" | "pass"), initial());
    expect(state.phase).toBe("play");
    expect(state.contract).toMatchObject({ level: 1, strain: "hearts", declarer: "north", doubled: 0 });
    expect(state.currentActor).toBe("east");
  });

  it("accepts a double and redouble, while rejecting a contract bid that does not outrank", () => {
    const first = bid(initial(), "north", "1hearts");
    const doubled = bid(first, "east", "double");
    const redoubled = bid(doubled, "south", "redouble");
    const invalid = applyAction(redoubled, { type: "bid", seat: "west", bid: "1clubs" });
    expect(invalid).toMatchObject({ ok: false, error: { code: "invalid-bid" } });
    expect(redoubled.auction).toHaveLength(3);
    const final = bid(bid(bid(redoubled, "west", "pass"), "north", "pass"), "east", "pass");
    expect(final.contract?.doubled).toBe(2);
  });

  it("rejects doubles and redoubles without the required opposing call", () => {
    const start = initial();
    expect(applyAction(start, { type: "bid", seat: "north", bid: "double" })).toMatchObject({
      ok: false, error: { code: "illegal-double" }
    });
    const contract = bid(start, "north", "1hearts");
    expect(applyAction(contract, { type: "bid", seat: "east", bid: "redouble" })).toMatchObject({
      ok: false, error: { code: "illegal-redouble" }
    });
    expect(contract.auction).toHaveLength(1);
  });

  it("rejects a play by the wrong actor without changing the prior state", () => {
    const auctioned = ["pass", "pass", "1clubs", "pass", "pass", "pass"].reduce(
      (current, call, index) => bid(current, (["north", "east", "south", "west", "north", "east"] as Seat[])[index]!, call as "pass" | "1clubs"), initial()
    );
    const result = applyAction(auctioned, { type: "play", seat: "north", card: auctioned.hands.north[0]! });
    expect(result).toMatchObject({ ok: false, error: { code: "wrong-actor" } });
    expect(auctioned.currentTrick).toHaveLength(0);
  });

  it("undoes and redoes actions, then discards the abandoned future on a new action", () => {
    const start = initial();
    const afterOne = bid(start, "north", "1clubs");
    const afterTwo = bid(afterOne, "east", "pass");
    const undone = undoAction(afterTwo);
    expect(undone.currentActor).toBe("east");
    expect(redoAction(undone).auction).toEqual(afterTwo.auction);
    const branched = bid(undone, "east", "double");
    expect(replayActions(branched).map((action) => action.type === "bid" ? action.bid : "play")).toEqual(["1clubs", "double"]);
  });

  it("rewinds several actions at once, keeping them redoable", () => {
    const afterThree = bid(bid(bid(initial(), "north", "1clubs"), "east", "pass"), "south", "1hearts");
    const rewound = rewindTo(afterThree, 1);
    expect(rewound.auction).toEqual(bid(initial(), "north", "1clubs").auction);
    expect(rewound.history).toEqual({ actions: afterThree.history.actions, cursor: 1 });
    expect(redoAction(redoAction(rewound)).auction).toEqual(afterThree.auction);
    expect(rewindTo(afterThree, 9).history.cursor).toBe(3);
  });

  it("allows a discard only when a player is void in the led suit", () => {
    const auctioned = ["pass", "pass", "1clubs", "pass", "pass", "pass"].reduce(
      (current, call, index) => bid(current, (["north", "east", "south", "west", "north", "east"] as Seat[])[index]!, call as "pass" | "1clubs"), initial()
    );
    const leader = auctioned.currentActor;
    const leadCard = auctioned.hands[leader].find((card) => card.suit === "clubs")!;
    const led = play(auctioned, leader, leadCard);
    const next = led.currentActor;
    const hasClubs = led.hands[next].some((card) => card.suit === "clubs");
    const wrongSuit = led.hands[next].find((card) => card.suit !== "clubs")!;
    const illegal = applyAction(led, { type: "play", seat: next, card: wrongSuit });
    expect(illegal).toMatchObject({ ok: false, error: { code: "must-follow-suit" } });
    expect(hasClubs).toBe(true);
  });

  it("completes all 13 tricks and scores the contract", () => {
    let state = ["pass", "pass", "1clubs", "pass", "pass", "pass"].reduce(
      (current, call, index) => bid(current, (["north", "east", "south", "west", "north", "east"] as Seat[])[index]!, call as "pass" | "1clubs"), initial()
    );
    while (state.phase === "play") {
      const ledSuit = state.currentTrick[0]?.card.suit;
      const hand = state.hands[state.currentActor];
      const card = (ledSuit ? hand.find((candidate) => candidate.suit === ledSuit) : undefined) ?? hand[0]!;
      state = play(state, state.currentActor, card);
    }
    expect(state.phase).toBe("complete");
    expect(state.completedTricks).toHaveLength(13);
    const declaringTricks = state.completedTricks.filter((trick) => {
      const winner = trickWinner(trick, "clubs");
      return winner === "north" || winner === "south";
    }).length;
    expect(state.score?.tricksTaken).toBe(declaringTricks);
    expect(Object.values(state.hands).flat()).toHaveLength(0);
  });
});

describe("playContextFor", () => {
  it("shows dummy only after the opening lead, and declarer's hand when dummy is to play", () => {
    let state = bid(initial(), "north", "1hearts");
    for (const seat of ["east", "south", "west"] as const) state = bid(state, seat, "pass");
    expect(state.phase).toBe("play");

    const beforeLead = playContextFor(state);
    expect(beforeLead).toMatchObject({ seat: "east", declarer: "north", played: [] });
    expect(beforeLead.visibleHand).toBeUndefined();
    expect(beforeLead.trump).toBe("hearts");

    const lead = state.hands.east[0]!;
    const afterLead = play(state, "east", lead);
    const dummyToPlay = playContextFor(afterLead);
    expect(dummyToPlay.seat).toBe("south");
    expect(dummyToPlay.hand).toEqual(afterLead.hands.south);
    expect(dummyToPlay.visibleHand).toEqual(afterLead.hands.north);
    expect(dummyToPlay.ledSuit).toBe(lead.suit);
    expect(playContextFor(afterLead, "west").visibleHand).toEqual(afterLead.hands.south);
  });

  it("never reveals the hands the player cannot see", () => {
    let state = bid(initial(), "north", "1hearts");
    for (const seat of ["east", "south", "west"] as const) state = bid(state, seat, "pass");
    const swapHidden = (game: typeof state): typeof state | undefined => {
      const actor = game.currentActor;
      const { visibleHand } = playContextFor(game, actor);
      const visible = Object.entries(game.hands).find(([, hand]) => hand === visibleHand)?.[0];
      const [first, second] = (["north", "east", "south", "west"] as const).filter((seat) => seat !== actor && seat !== visible && game.hands[seat].length);
      if (!first || !second) return undefined;
      const a = game.hands[first][0]!, b = game.hands[second][0]!;
      const swap = (hand: readonly Card[], from: Card, to: Card) => hand.map((card) => card === from ? to : card);
      const hands = { ...game.hands, [first]: swap(game.hands[first], a, b), [second]: swap(game.hands[second], b, a) };
      const initialDeal = { ...game.initialDeal, [first]: swap(game.initialDeal[first], a, b), [second]: swap(game.initialDeal[second], b, a) };
      return { ...game, hands, initialDeal };
    };
    let checked = 0;
    for (let step = 0; step < 52; step += 1) {
      const swapped = swapHidden(state);
      if (swapped) {
        checked += 1;
        expect(swapped).not.toEqual(state);
        expect(playContextFor(swapped)).toEqual(playContextFor(state));
      }
      const seat = state.currentActor;
      const led = state.currentTrick[0]?.card.suit;
      state = play(state, seat, state.hands[seat].find((held) => held.suit === led) ?? state.hands[seat][0]!);
      if (state.phase !== "play") break;
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("carries the board, the contract, and each completed trick with the seat that played every card", () => {
    let state = bid(initial(), "north", "1hearts");
    for (const seat of ["east", "south", "west"] as const) state = bid(state, seat, "pass");
    const before = playContextFor(state);
    expect(before).toMatchObject({ dealer: state.dealer, vulnerability: state.vulnerability, contract: state.contract, tricks: [] });

    for (let index = 0; index < 4; index += 1) {
      const seat = state.currentActor;
      const led = state.currentTrick[0]?.card.suit;
      const card = state.hands[seat].find((held) => held.suit === led) ?? state.hands[seat][0]!;
      state = play(state, seat, card);
    }
    const after = playContextFor(state);
    expect(after.tricks).toEqual(state.completedTricks);
    expect(after.tricks?.[0]?.map(({ seat }) => seat)).toEqual(["east", "south", "west", "north"]);
    expect(after.played).toEqual(state.completedTricks[0]!.map(({ card }) => card));
  });
});

describe("claims", () => {
  const toPlay = () => {
    let state = initial();
    const calls: [Seat, "pass" | "4spades"][] = [["north", "pass"], ["east", "pass"], ["south", "4spades"], ["west", "pass"], ["north", "pass"], ["east", "pass"]];
    for (const [seat, call] of calls) {
      const result = applyAction(state, { type: "bid", seat, bid: call });
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    return state;
  };
  const lowestLegal = (state: ReturnType<typeof initial>) => {
    const hand = state.hands[state.currentActor];
    const led = state.currentTrick[0]?.card.suit;
    const pool = (led ? hand.filter((card) => card.suit === led) : []);
    return (pool.length ? pool : hand)[0]!;
  };
  const playOne = (state: ReturnType<typeof initial>) => play(state, state.currentActor, lowestLegal(state));
  const isDeclaringSide = (seat: Seat) => seat === "north" || seat === "south";

  it("lets declarer claim all remaining tricks when dummy is to play", () => {
    const state = playOne(toPlay());
    expect(state.currentActor).toBe("north");
    expect(claimSeatFor(state)).toBe("south");
    const result = applyAction(state, { type: "claim", seat: "south", tricks: remainingTricks(state) });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.state.phase).toBe("complete");
    expect(result.state.claim).toEqual({ seat: "south", tricks: 13 });
    expect(result.state.score?.tricksTaken).toBe(13);
  });

  it("counts the trick in progress as remaining", () => {
    let state = toPlay();
    // Play tricks until the defence wins one, then lead two cards of the next.
    while (state.completedTricks.length === 0) state = playOne(state);
    if (isDeclaringSide(state.trickLeader)) {
      throw new Error("fixture deal: declarer won the first trick, pick a different lowestLegal strategy");
    }
    state = playOne(playOne(state));
    expect(state.completedTricks).toHaveLength(1);
    expect(state.currentTrick).toHaveLength(2);
    expect(remainingTricks(state)).toBe(12);
    const defender = state.currentActor;
    expect(isDeclaringSide(defender)).toBe(false);
    const result = applyAction(state, { type: "claim", seat: defender, tricks: 2 });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.state.score?.tricksTaken).toBe(10);
  });

  it("counts claimed tricks in each side's trick total", () => {
    let state = toPlay();
    while (state.completedTricks.length === 0) state = playOne(state);
    state = playOne(playOne(state));
    const before = tricksWonBySide(state);
    expect(before.ns + before.ew).toBe(1);
    const defender = state.currentActor;
    const result = applyAction(state, { type: "claim", seat: defender, tricks: 2 });
    if (!result.ok) throw new Error(result.error.message);
    expect(tricksWonBySide(result.state)).toEqual({ ns: 10, ew: 3 });
  });

  it("refuses dummy's seat, an off-turn defender, and an out-of-range count", () => {
    const auction = initial();
    expect(applyAction(auction, { type: "claim", seat: "north", tricks: 0 })).toMatchObject({ ok: false, error: { code: "wrong-phase" } });
    const state = playOne(toPlay());
    const remaining = remainingTricks(state);
    for (const claim of [
      { seat: "north", tricks: 1 },
      { seat: "east", tricks: 1 },
      { seat: "west", tricks: 1 },
      { seat: "south", tricks: -1 },
      { seat: "south", tricks: remaining + 1 },
      { seat: "south", tricks: 1.5 }
    ] as const) {
      expect(applyAction(state, { type: "claim", ...claim })).toMatchObject({ ok: false, error: { code: "invalid-claim" } });
    }
  });

  it("undoes a claim like any action", () => {
    const state = playOne(toPlay());
    const result = applyAction(state, { type: "claim", seat: "south", tricks: 5 });
    if (!result.ok) throw new Error(result.error.message);
    const undone = undoAction(result.state);
    expect(undone.phase).toBe("play");
    expect("claim" in undone).toBe(false);
    expect(undone.hands).toEqual(state.hands);
    expect(redoAction(undone).claim).toEqual({ seat: "south", tricks: 5 });
  });
});
