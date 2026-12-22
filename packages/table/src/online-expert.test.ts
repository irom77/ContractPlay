import { createBot, ONLINE_BOT } from "@contractplay/bots";
import { cardId, createDeck, createGameState, deal, playContextFor, SEATS, shuffle, type Bid, type GameState, type Hand, type SkillLevel, type Suit } from "@contractplay/core";
import { describe, expect, it } from "vitest";
import { chooseBotAction } from "./hand.js";
import { reduce } from "./reduce.js";
import { type TableState } from "./state.js";
import { seededRandom, sendOk, tableWithBots } from "./test-helpers.js";

const SUIT_ORDER: readonly Suit[] = ["spades", "hearts", "diamonds", "clubs"];
const hand = (text: string): Hand => text.split(".").flatMap((ranks, index) => [...ranks].map((rank) => ({ suit: SUIT_ORDER[index]!, rank }))) as unknown as Hand;
const benchmark = { jobId: "job", tableIndex: 0, engineVersion: "v", boardSource: "generated" } as unknown as NonNullable<TableState["benchmark"]>;

/** A table with Alice at north and bots of one skill elsewhere, in the middle of the given hand. */
function tableAt(game: GameState, skill: SkillLevel): TableState {
  let state = tableWithBots();
  for (const seat of SEATS.slice(1)) state = sendOk(state, "alice", { type: "setBot", seat, skill });
  return { ...sendOk(state, "alice", { type: "deal" }), game };
}

describe("Expert bots at online tables", () => {
  /** South, a bot, raised the spades of North, a person, who now asks with 4NT. */
  const asked = (): GameState => {
    const game = createGameState({ deal: deal(createDeck()), dealer: "south", vulnerability: "None" });
    const calls: Bid[] = ["1diamonds", "pass", "1spades", "pass", "3spades", "pass", "4notrump", "pass"];
    const order = ["south", "west", "north", "east"] as const;
    return { ...game, currentActor: "south", hands: { ...game.hands, south: hand("KQ84.A2.KQJ65.J4") }, auction: calls.map((bid, index) => ({ seat: order[index % 4]!, bid })) };
  };

  it("answer key-card Blackwood; other levels and benchmark tables answer aces", async () => {
    const answer = async (state: TableState) => (await chooseBotAction(state)) as { bid?: Bid };
    expect((await answer(tableAt(asked(), "expert"))).bid).toBe("5spades");
    expect((await answer(tableAt(asked(), "advanced"))).bid).toBe("5diamonds");
    expect((await answer({ ...tableAt(asked(), "expert"), benchmark })).bid).toBe("5diamonds");
  });

  it("play the last tricks by the endgame solver, except at benchmark tables", async () => {
    const config = { skill: "expert", partnerSkill: "expert", biddingStyle: "SAYC" } as const;
    const rules = createBot(config), online = createBot({ ...config, engine: "sim" }, ONLINE_BOT);
    let better = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const start = createGameState({ deal: deal(shuffle(createDeck(), seededRandom(seed))), dealer: "north", vulnerability: "None" });
      // East declares, so every hand but North's is a bot's.
      let state = tableAt({ ...start, phase: "play", contract: { level: 2, strain: "spades", declarer: "east", doubled: 0 }, currentActor: "south", trickLeader: "south" }, "expert");
      while (state.game?.phase === "play") {
        const context = playContextFor(state.game);
        let action = await chooseBotAction(state);
        if (action?.type === "play") {
          const plain = await rules.chooseCard(context);
          expect(action.card).toEqual(await online.chooseCard(context));
          expect(await chooseBotAction({ ...state, benchmark })).toEqual({ ...action, card: plain });
          if (cardId(plain) !== cardId(action.card)) better += 1;
          state = reduce(state, { type: "bot", revision: state.revision, action, at: 2 }, seededRandom(1)).state;
        } else {
          action = { type: "play", seat: "north", card: await rules.chooseCard(context) };
          state = sendOk(state, "alice", { type: "act", handNumber: state.handNumber, revision: state.revision, action });
        }
      }
    }
    expect(better).toBeGreaterThan(0);
  });
});
