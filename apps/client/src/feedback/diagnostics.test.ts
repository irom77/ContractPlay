// @vitest-environment jsdom
import { applyAction, cardId, createDeck, createGameState, deal, SEATS, type Deal, type GameState, type Seat } from "@contractplay/core";
import { parsePbn } from "@contractplay/pbn";
import type { PublicGame, SeatInfo, TableView } from "@contractplay/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onlineFeedbackDiagnostics, soloFeedbackDiagnostics } from "./diagnostics.js";

afterEach(() => vi.unstubAllGlobals());

function apply(game: GameState, action: Parameters<typeof applyAction>[1]): GameState {
  const result = applyAction(game, action);
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
}

function sampleGame(): GameState {
  let game = createGameState({ deal: deal(createDeck()), dealer: "north", vulnerability: "EW" });
  for (const bid of ["1clubs", "pass", "pass", "pass"] as const) game = apply(game, { type: "bid", seat: game.currentActor, bid });
  const card = game.hands[game.currentActor]![0]!;
  return apply(game, { type: "play", seat: game.currentActor, card });
}

function onlineView(game: GameState, revealed = false): TableView {
  const visible = { north: [...game.initialDeal.north], east: [], south: [], west: [] } as PublicGame["hands"];
  const publicGame: PublicGame = { phase: game.phase, dealer: game.dealer, vulnerability: game.vulnerability,
    currentActor: game.currentActor, auction: game.auction, ...(game.contract ? { contract: game.contract } : {}),
    hands: visible, currentTrick: game.currentTrick, completedTricks: game.completedTricks,
    ...(game.score ? { score: game.score } : {}), trickLeader: game.trickLeader };
  const seatsInfo: Record<Seat, SeatInfo> = { north: { kind: "human", name: "Player", away: false },
    east: { kind: "empty" }, south: { kind: "empty" }, west: { kind: "empty" } };
  return { id: "ABC234", name: "Test", style: "SAYC", scoring: "rubber", listed: true, revision: 0,
    handNumber: 2, totals: { ns: 0, ew: 0 }, canDeal: false, handInProgress: true, yourSeat: "north", seats: seatsInfo,
    game: publicGame, ...(revealed ? { revealed: game.initialDeal } : {}) };
}

function normalizedDeal(dealValue: Deal) {
  return Object.fromEntries(SEATS.map((seat) => [seat, dealValue[seat].map(cardId).sort()]));
}

describe("feedback diagnostics", () => {
  it("serializes the full solo deal and only actions visible at the current cursor", () => {
    const game = sampleGame();
    const diagnostics = soloFeedbackDiagnostics(game, 9, 3);
    const board = parsePbn(diagnostics.pbn!).boards[0]!;
    expect(normalizedDeal(board.deal!)).toEqual(normalizedDeal(game.initialDeal));
    expect(board.actions).toEqual(game.history.actions.slice(0, game.history.cursor));
    expect(diagnostics).toEqual(expect.objectContaining({ handNumber: 9, boardNumber: 3, dealer: "north",
      vulnerability: "EW", phase: "play", currentActor: game.currentActor, currentTrick: game.currentTrick }));
  });

  it("keeps unrevealed online hands out of diagnostics and full PBN", () => {
    const game = sampleGame();
    const diagnostics = onlineFeedbackDiagnostics(onlineView(game));
    expect(diagnostics.tableId).toBe("ABC234");
    expect(diagnostics.pbn).toBeUndefined();
    expect(diagnostics.visibleHands).toEqual({ north: game.initialDeal.north });
    expect(diagnostics).toEqual(expect.objectContaining({ handNumber: 2, vulnerability: "EW", auction: game.auction,
      currentTrick: game.currentTrick }));
    expect(JSON.stringify(diagnostics)).not.toContain(JSON.stringify(game.initialDeal.east));
  });

  it("includes full PBN only after an online deal is revealed", () => {
    const game = sampleGame();
    const diagnostics = onlineFeedbackDiagnostics(onlineView(game, true));
    const board = parsePbn(diagnostics.pbn!).boards[0]!;
    expect(normalizedDeal(board.deal!)).toEqual(normalizedDeal(game.initialDeal));
    expect(diagnostics.tableId).toBe("ABC234");
  });
});
