import { createBot, ONLINE_BOT } from "@contractplay/bots";
import { applyAction, createDeck, createGameState, deal, playContextFor, shuffle, type GameState } from "@contractplay/core";
import { seededRandom } from "@contractplay/bots";
import { expect, it } from "vitest";
import { answerQuestion } from "./botQuestions.js";

it("answers as the online Expert when asked to, without the solver", async () => {
  const config = { skill: "expert", biddingStyle: "SAYC", engine: "sim" } as const;
  const online = createBot(config, ONLINE_BOT), solo = createBot(config);
  const noSolver = { scoreLayouts: () => { throw new Error("The online Expert must not simulate"); } } as never;
  let differs = 0;
  for (let seed = 1; seed <= 8; seed++) {
    let game: GameState = createGameState({ deal: deal(shuffle(createDeck(), seededRandom(seed))), dealer: "north", vulnerability: "None" });
    for (const bid of ["1notrump", "pass", "3notrump", "pass", "pass", "pass"] as const) {
      const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
      if (!result.ok) throw new Error(result.error.message);
      game = result.state;
    }
    const context = playContextFor(game);
    const card = await online.chooseCard(context);
    expect(await answerQuestion({ kind: "card", config, context, online: true }, noSolver)).toEqual(card);
    expect(await answerQuestion({ kind: "playHint", context, style: "SAYC", online: true }, noSolver)).toMatchObject({ card });
    if (JSON.stringify(await solo.chooseCard(context)) !== JSON.stringify(card)) differs++;
  }
  expect(differs).toBeGreaterThan(0);
});
