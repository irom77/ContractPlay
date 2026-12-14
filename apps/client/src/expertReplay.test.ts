import * as bots from "@contractplay/bots";
import { playContextFor, applyAction, createDeck, createGameState, deal, type GameAction, type GameState } from "@contractplay/core";
import { expect, it, vi, afterEach } from "vitest";
import { buildExpertReplay } from "./expertReplay.js";

afterEach(() => { vi.restoreAllMocks(); });

function act(game: GameState, action: GameAction) {
  const result = applyAction(game, action);
  if (!result.ok) throw Error(result.error.message);
  return result.state;
}

const start = (mode: "auction" | "minibridge") => createGameState({ mode, deal: deal(createDeck()), dealer: "north", vulnerability: "NS" });

it.each(["auction", "minibridge"] as const)("plays through a claimed %s deal without changing the contract", async mode => {
  let game = start(mode);
  if (mode === "auction") {
    for (const bid of ["1hearts", "double", "redouble", "pass", "pass", "pass"] as const)
      game = act(game, { type: "bid", seat: game.currentActor, bid });
  } else game = act(game, { type: "chooseContract", seat: game.currentActor, level: 3, strain: "notrump" });
  const original = act(game, { type: "claim", seat: game.currentActor, tricks: 3 });
  const bot = bots.createBot({ skill: "expert", biddingStyle: "SAYC" });
  const calls = vi.spyOn(bot, "chooseBid");
  const plays = vi.spyOn(bot, "chooseCard");
  const create = vi.spyOn(bots, "createBot").mockReturnValue(bot);
  const copy = structuredClone(original);
  const frames = await buildExpertReplay(original, new AbortController().signal);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ skill: "expert", partnerSkill: "expert" }));
  expect(calls).not.toHaveBeenCalled();
  expect(plays.mock.calls).toEqual(frames.slice(0, 52).map(frame => [playContextFor(frame)]));
  expect(frames[0]).toEqual(game);
  expect(frames).toHaveLength(53);
  expect(frames[52]?.completedTricks).toHaveLength(13);
  expect(frames[52]?.contract).toEqual(original.contract);
  expect(original).toEqual(copy);
});

it("rejects passed out hands", async () => {
  let game = start("auction");
  for (let i = 0; i < 4; i++) game = act(game, { type: "bid", seat: game.currentActor, bid: "pass" });
  await expect(buildExpertReplay(game, new AbortController().signal)).rejects.toThrow();
});
