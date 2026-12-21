import { describe, expect, it } from "vitest";
import {
  applyAction, cardId, createDeck, createGameState, deal, playContextFor, shuffle,
  type Card, type DoubleDummyPosition, type DoubleDummySolver, type GameState, type PlayContext
} from "@contractplay/core";
import { createBot } from "./player.js";
import { suggestPlay } from "./hints.js";
import { PIMC_DEFAULTS, distinctCards, pimcChoice } from "./pimc.js";
import { tsDoubleDummy } from "./dd/tsSolver.js";
import { seededRandom } from "./random.js";
import { card } from "./dd/fixtures.js";

/** A solver that gives every layout the same tricks for each card, from `tricks(card)`; it records what it was asked. */
function fixedSolver(tricks: (card: Card) => number): DoubleDummySolver & { asked: DoubleDummyPosition[][] } {
  const asked: DoubleDummyPosition[][] = [];
  return {
    asked,
    async scoreCards(positions) {
      asked.push([...positions]);
      return positions.map((position) => {
        const hand = position.hands[playerOf(position)];
        const led = position.currentTrick[0]?.card.suit;
        const legal = led && hand.some((held) => held.suit === led) ? hand.filter((held) => held.suit === led) : hand;
        return new Map(legal.map((held) => [cardId(held), tricks(held)]));
      });
    }
  };
}
const SEATS = ["north", "east", "south", "west"] as const;
const playerOf = (position: DoubleDummyPosition) => SEATS[(SEATS.indexOf(position.leader) + position.currentTrick.length) % 4]!;

/** A seeded hand played by the rules for `tricks` tricks, then the context of the player to act. */
async function midHand(seed: number, tricks: number): Promise<PlayContext> {
  const bot = createBot({ skill: "expert", biddingStyle: "SAYC" });
  let state: GameState = {
    ...createGameState({ deal: deal(shuffle(createDeck(), seededRandom(seed))), dealer: "north", vulnerability: "None" }),
    phase: "play", contract: { level: 4, strain: "spades", declarer: "south", doubled: 0 }, currentActor: "west", trickLeader: "west"
  };
  for (let played = 0; played < tricks * 4 + 1; played++) {
    const chosen = await bot.chooseCard(playContextFor(state));
    const result = applyAction(state, { type: "play", seat: state.currentActor, card: chosen });
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
  }
  return playContextFor(state);
}

describe("card play by sampling", () => {
  it("treats cards that play alike as one choice", () => {
    const context: PlayContext = {
      seat: "south", hand: [card("HA"), card("HK"), card("H9"), card("H5"), card("H4"), card("S2")],
      currentTrick: [{ seat: "west", card: card("H2") }], tricks: [], declarer: "south"
    };
    expect(distinctCards(context)).toEqual([card("H4"), card("H9"), card("HK")]);
    // Once the queen, jack and ten are gone, the nine plays like the king.
    const gone = [card("HQ"), card("HJ"), card("HT"), card("H3")];
    const later = { ...context, tricks: [gone.map((played, at) => ({ seat: SEATS[at]!, card: played }))] };
    expect(distinctCards(later)).toEqual([card("H4"), card("H9")]);
  });

  it("replaces the rules card only when another card is clearly better on the sample", async () => {
    const context = await midHand(11, 3);
    const choices = distinctCards(context);
    expect(choices.length).toBeGreaterThan(1);
    const rules = choices[0]!, other = choices[1]!;
    const better = (edge: number) => fixedSolver((held) => (cardId(held) === cardId(other) ? 5 + edge : 5));

    const clear = await pimcChoice(context, better(1), rules, "SAYC");
    expect(clear).toMatchObject({ card: other, overrides: true, tricks: 6 });
    const slight = await pimcChoice(context, better(0.05), rules, "SAYC");
    expect(slight).toMatchObject({ card: rules, overrides: false });
    expect(slight!.layouts).toBe(PIMC_DEFAULTS.samples);
  });

  it("samples layouts that hold exactly the cards the player cannot see", async () => {
    const context = await midHand(12, 4);
    const solver = fixedSolver(() => 3);
    await pimcChoice(context, solver, distinctCards(context)[0]!, "SAYC");
    const seen = new Set([...context.hand, ...(context.visibleHand ?? []), ...context.tricks!.flat().map(({ card: played }) => played),
      ...context.currentTrick.map(({ card: played }) => played)].map(cardId));
    for (const position of solver.asked[0]!) {
      expect(position.hands[context.seat]).toEqual(context.hand);
      const all = SEATS.flatMap((seat) => position.hands[seat]).map(cardId);
      expect(new Set(all).size).toBe(all.length);
      expect(all.length + context.tricks!.length * 4 + context.currentTrick.length).toBe(52);
      expect(all.filter((id) => !seen.has(id)).length).toBe(52 - seen.size);
    }
  });

  it("leaves the opening lead, single choices and unsolved samples to the rules", async () => {
    const solver = fixedSolver(() => 0);
    const lead = await midHand(13, 0);
    const opening = { ...lead, currentTrick: [], tricks: [] };
    expect(await pimcChoice(opening, solver, opening.hand[0]!, "SAYC")).toBeUndefined();
    const single: PlayContext = { ...lead, hand: [card("C2")], currentTrick: [{ seat: "west", card: card("C3") }] };
    expect(await pimcChoice(single, solver, card("C2"), "SAYC")).toBeUndefined();
    const failing: DoubleDummySolver = { scoreCards: async (positions) => positions.map(() => undefined) };
    const context = await midHand(13, 2);
    expect(await pimcChoice(context, failing, distinctCards(context)[0]!, "SAYC")).toBeUndefined();
    const broken: DoubleDummySolver = { scoreCards: async () => { throw new Error("worker failed"); } };
    expect(await pimcChoice(context, broken, distinctCards(context)[0]!, "SAYC")).toBeUndefined();
  });

  it("cannot see the hidden hands: swapping them leaves the choice unchanged", async () => {
    const bot = createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" },
      { doubleDummy: tsDoubleDummy({ maxNodes: 200_000 }), pimc: { ...PIMC_DEFAULTS, samples: 6 } });
    const rules = createBot({ skill: "expert", biddingStyle: "SAYC" });
    let state: GameState = {
      ...createGameState({ deal: deal(shuffle(createDeck(), seededRandom(31))), dealer: "north", vulnerability: "None" }),
      phase: "play", contract: { level: 4, strain: "hearts", declarer: "south", doubled: 0 }, currentActor: "west", trickLeader: "west"
    };
    // Play five tricks, so every hand holds eight cards.
    while (state.completedTricks.length < 5 || state.currentTrick.length) {
      const result = applyAction(state, { type: "play", seat: state.currentActor, card: await rules.chooseCard(playContextFor(state)) });
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    // Swap the remaining cards of the two hands the player to act cannot see (every hand holds eight).
    const context = playContextFor(state);
    const shown = SEATS.find((seat) => seat !== context.seat && context.visibleHand === state.hands[seat]);
    const [a, b] = SEATS.filter((seat) => seat !== context.seat && seat !== shown);
    expect(b).toBeDefined();
    const swapped: GameState = { ...state, hands: { ...state.hands, [a!]: state.hands[b!], [b!]: state.hands[a!] } };
    expect(await bot.chooseCard(playContextFor(swapped))).toEqual(await bot.chooseCard(playContextFor(state)));
  }, 30_000);

  it("plays whole seeded hands legally and repeatably with a real solver", async () => {
    const bot = createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" },
      { doubleDummy: tsDoubleDummy({ maxNodes: 200_000 }), pimc: { ...PIMC_DEFAULTS, samples: 4 } });
    const start = createGameState({ deal: deal(shuffle(createDeck(), seededRandom(21))), dealer: "north", vulnerability: "None" });
    const play = async (): Promise<string[]> => {
      let state: GameState = { ...start, phase: "play", contract: { level: 3, strain: "notrump", declarer: "south", doubled: 0 }, currentActor: "west", trickLeader: "west" };
      const cards: string[] = [];
      while (state.phase === "play") {
        const chosen = await bot.chooseCard(playContextFor(state));
        const result = applyAction(state, { type: "play", seat: state.currentActor, card: chosen });
        if (!result.ok) throw new Error(result.error.message);
        state = result.state;
        cards.push(cardId(chosen));
      }
      return cards;
    };
    const first = await play();
    expect(first).toHaveLength(52);
    expect(await play()).toEqual(first);
  }, 30_000);

  describe("hints that follow simulated play", () => {
    it("explain the sampled card by how often it makes or beats the contract", async () => {
      const context = await midHand(11, 3);
      const choices = distinctCards(context);
      const rules = (await suggestPlay(context)).card;
      // `distinctCards` lists each group's lowest card, so the rules card's group is the last one at or below it.
      const order = "23456789TJQKA";
      const own = choices.filter((held) => held.suit === rules.suit && order.indexOf(held.rank) <= order.indexOf(rules.rank)).at(-1)!;
      const other = choices.find((held) => cardId(held) !== cardId(own))!;
      // A solver on which only `other` takes every trick left: the hint switches to it and says why.
      const solver = fixedSolver((held) => (cardId(held) === cardId(other) ? context.hand.length : 0));
      const hint = await suggestPlay(context, { doubleDummy: solver, style: "SAYC" });
      expect(hint.card).toEqual(other);
      const side = context.seat === "north" || context.seat === "south" ? "Makes" : "Beats";
      expect(hint.reason).toBe(`${side} the contract on ${PIMC_DEFAULTS.samples} of ${PIMC_DEFAULTS.samples} likely layouts of the unseen cards.`);
    });

    it("keep the rules card and its reason when the sample agrees", async () => {
      const context = await midHand(11, 3);
      const rules = await suggestPlay(context);
      const hint = await suggestPlay(context, { doubleDummy: fixedSolver(() => 0), style: "SAYC" });
      expect(hint.card).toEqual(rules.card);
      expect(hint.reason.startsWith(rules.reason)).toBe(true);
      expect(hint.reason).toMatch(/Takes the most tricks \(0 on average\) across 20 likely layouts of the unseen cards; none of them (makes|beats) the contract\.$/);
    });

    it("give the auction-reading opening lead with its reason", async () => {
      // West leads against North's 2♦ after partner East overcalled 1♥.
      const hand = ["S8", "S4", "S2", "HQ", "H7", "D9", "D7", "D5", "D3", "CJ", "C8", "C6", "C2"].map(card);
      const auction = ["1diamonds", "1hearts", "pass", "pass", "2diamonds", "pass", "pass", "pass"]
        .map((bid, index) => ({ seat: SEATS[index % 4]!, bid: bid as never }));
      const context: PlayContext = { seat: "west", hand, currentTrick: [], played: [], tricks: [], declarer: "north", trump: "diamonds",
        contract: { level: 2, strain: "diamonds", declarer: "north", doubled: 0 }, auction };
      const hint = await suggestPlay(context, { doubleDummy: fixedSolver(() => 0), style: "SAYC" });
      expect(hint).toEqual({ card: card("HQ"), reason: "Lead partner's suit, hearts." });
    });
  });
});
