import { expect, it } from "vitest";
import { createGameState, createDeck, deal, scoreContract } from "@contractplay/core";
import { compareAttempts } from "./RepeatProgress.js";

it("normalizes vulnerability, orders attempts, and scores from the player's side", () => {
  const contract = { level: 4, strain: "spades", declarer: "north", doubled: 0 } as const;
  function attempt(id: string, tricks: number, vulnerability: "Both" | "None") {
    const game = createGameState({ deal: deal(createDeck()), dealer: "north", vulnerability });
    return { id, savedAt: "2026-01-0" + id, playerSeat: "east" as const,
      game: { ...game, phase: "complete" as const, contract, score: scoreContract(contract, tricks, vulnerability) } };
  }
  const first = attempt("1", 10, "None");
  const second = attempt("2", 10, "Both");
  const third = attempt("3", 9, "Both");
  expect(compareAttempts([third, first, second]).map(r => r.imps)).toEqual([0, 12]);
  expect(compareAttempts([first, { ...second, playerSeat: "west" }])).toEqual([]);
  expect(compareAttempts([first, { ...second, pbnMetadata: { invalidated: true } }])).toEqual([]);
});
