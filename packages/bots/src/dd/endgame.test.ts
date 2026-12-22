import { describe, expect, it } from "vitest";
import { applyAction, createDeck, createGameState, deal, playContextFor, shuffle, type GameState } from "@contractplay/core";
import { createBot, ONLINE_BOT } from "../player.js";
import { seededRandom } from "../random.js";
import { card, heartFinesse, without } from "./fixtures.js";
import { ENDGAME_TRICKS, endgameChoice } from "./endgame.js";

describe("endgame play", () => {
  it("takes the finesse that the play shows must win, where the rules cash the ace", async () => {
    const context = heartFinesse();
    expect(endgameChoice(context)).toEqual({ card: card("HJ"), layouts: 1, makes: 1, tricks: 2 });
    expect(await createBot({ skill: "expert", biddingStyle: "SAYC" }).chooseCard(context)).toEqual(card("HA"));
    expect(await createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }).chooseCard(context)).toEqual(card("HJ"));
  });

  it("weighs every layout the play still allows", () => {
    // Without East's show-out, the ace drops the king from East in two layouts of three; the finesse wins in one.
    expect(endgameChoice(heartFinesse({ eastShowedOut: false }))).toEqual({ card: card("HA"), layouts: 3, makes: 2, tricks: 5 / 3 });
  });

  it("keeps the rules card when another card is exactly as good", () => {
    // With the ace and king the two cards are equivalent; either is right, and the rules' choice stands.
    const tie = { ...heartFinesse(), hand: [card("HA"), card("HK")], currentTrick: heartFinesse().currentTrick.slice(0, 1) };
    const withWest = { ...tie, currentTrick: [...tie.currentTrick, { seat: "west" as const, card: card("H3") }] };
    expect(endgameChoice(withWest, card("HK"))?.card).toEqual(card("HK"));
    expect(endgameChoice(withWest, card("HA"))?.card).toEqual(card("HA"));
  });

  it("leaves early play, and positions it cannot read, to the rules", () => {
    expect(endgameChoice(without(heartFinesse(), "tricks"))).toBeUndefined();
    expect(endgameChoice(without(heartFinesse(), "declarer"))).toBeUndefined();
  });

  it("answers from the layouts it solved when a small budget runs out, if they are enough", () => {
    const context = heartFinesse({ eastShowedOut: false });
    const solved = (minSolved: number) => Array.from({ length: 200 }, (_, maxNodes) => endgameChoice(context, undefined, { maxNodes, minSolved }));
    const counts = solved(1).map((choice) => choice?.layouts);
    expect(counts[0]).toBeUndefined();
    expect(new Set(counts)).toEqual(new Set([undefined, 1, 2, 3]));
    for (const choice of solved(1)) if (choice) {
      expect(choice.makes).toBeLessThanOrEqual(choice.layouts);
      expect(choice.tricks).toBeGreaterThanOrEqual(1);
      expect(choice.tricks).toBeLessThanOrEqual(2);
    }
    expect(new Set(solved(2).map((choice) => choice?.layouts))).toEqual(new Set([undefined, 2, 3]));
    expect(solved(1)).toEqual(solved(1));
    // Without a minimum, it still answers only from every layout.
    expect(endgameChoice(context, undefined, { maxNodes: counts.indexOf(2) })).toBeUndefined();
  });

  it("follows the bot's endgame options", async () => {
    const play = (services: object) => createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }, services).chooseCard(heartFinesse());
    expect(await play({ endgame: { maxNodes: 0 } })).toEqual(card("HA"));
    expect(await play(ONLINE_BOT)).toEqual(card("HJ"));
  });

  it("plays whole seeded hands legally and repeatably", async () => {
    const random = seededRandom(5);
    const bots = { rules: createBot({ skill: "expert", biddingStyle: "SAYC" }), sim: createBot({ skill: "expert", biddingStyle: "SAYC", engine: "sim" }) };
    for (let board = 0; board < 4; board++) {
      const start = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: "north", vulnerability: "None" });
      const play = async (): Promise<string[]> => {
        let state: GameState = { ...start, phase: "play", contract: { level: 3, strain: "notrump", declarer: "south", doubled: 0 }, currentActor: "west", trickLeader: "west" };
        const cards: string[] = [];
        while (state.phase === "play") {
          const context = playContextFor(state);
          const chosen = await (context.hand.length <= ENDGAME_TRICKS ? bots.sim : bots.rules).chooseCard(context);
          const result = applyAction(state, { type: "play", seat: state.currentActor, card: chosen });
          if (!result.ok) throw new Error(result.error.message);
          state = result.state;
          cards.push(chosen.suit[0]! + chosen.rank);
        }
        return cards;
      };
      const first = await play();
      expect(first).toHaveLength(52);
      expect(await play()).toEqual(first);
    }
  });
});
