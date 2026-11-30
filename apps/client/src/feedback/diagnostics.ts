import { SEATS } from "@contractplay/core";
import type { Deal, GameAction, GameState, Seat, Vulnerability } from "@contractplay/core";
import { exportPbn } from "@contractplay/pbn";
import type { PublicGame, TableView } from "@contractplay/protocol";

export type FeedbackDiagnostics = {
  appVersion: string;
  capturedAt: string;
  url: string;
  userAgent: string;
  tableId?: string;
  handNumber?: number;
  boardNumber?: number;
  dealer?: Seat;
  vulnerability?: Vulnerability;
  phase?: string;
  currentActor?: Seat;
  auction?: PublicGame["auction"];
  completedTricks?: PublicGame["completedTricks"];
  currentTrick?: PublicGame["currentTrick"];
  visibleHands?: Partial<Deal>;
  pbn?: string;
};

function browserDiagnostics(): Pick<FeedbackDiagnostics, "appVersion" | "capturedAt" | "url" | "userAgent"> {
  return {
    appVersion: typeof __CONTRACTPLAY_VERSION__ === "undefined" ? "unknown" : __CONTRACTPLAY_VERSION__,
    capturedAt: new Date().toISOString(),
    url: typeof location === "undefined" ? "" : location.href,
    userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent
  };
}

export function soloFeedbackDiagnostics(game: GameState, handNumber: number, boardNumber?: number): FeedbackDiagnostics {
  const actions = game.history.actions.slice(0, game.history.cursor);
  return {
    ...browserDiagnostics(), handNumber, ...(boardNumber === undefined ? {} : { boardNumber }),
    dealer: game.dealer, vulnerability: game.vulnerability, phase: game.phase, currentActor: game.currentActor,
    auction: game.auction, completedTricks: game.completedTricks, currentTrick: game.currentTrick,
    pbn: exportPbn({ dealer: game.dealer, vulnerability: game.vulnerability, actions, deal: game.initialDeal })
  };
}

function onlineActions(game: PublicGame): GameAction[] {
  return [
    ...game.auction.map((entry) => ({ type: "bid" as const, seat: entry.seat, bid: entry.bid })),
    ...[...game.completedTricks, game.currentTrick].flatMap((trick) => trick.map(({ seat, card }) => ({ type: "play" as const, seat, card }))),
    ...(game.claim ? [{ type: "claim" as const, seat: game.claim.seat, tricks: game.claim.tricks }] : [])
  ];
}

function visibleHands(game: PublicGame): Partial<Deal> {
  return Object.fromEntries(SEATS.flatMap((seat) => game.hands[seat].length ? [[seat, [...game.hands[seat]]] as const] : [])) as Partial<Deal>;
}

export function onlineFeedbackDiagnostics(view: TableView): FeedbackDiagnostics {
  const game = view.game;
  return {
    ...browserDiagnostics(), tableId: view.id, handNumber: view.handNumber,
    ...(view.session ? { boardNumber: view.session.board } : {}),
    ...(game ? {
      dealer: game.dealer, vulnerability: game.vulnerability, phase: game.phase, currentActor: game.currentActor,
      auction: game.auction, completedTricks: game.completedTricks, currentTrick: game.currentTrick,
      visibleHands: visibleHands(game),
      ...(view.revealed ? { pbn: exportPbn({ dealer: game.dealer, vulnerability: game.vulnerability, actions: onlineActions(game), deal: view.revealed }) } : {})
    } : {})
  };
}
