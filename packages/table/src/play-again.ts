import { SEATS, applyAction, createGameState, type GameState } from "@contractplay/core";
import type { ClientMessage } from "@contractplay/protocol";
import { betweenHands, createTable, refuse, seatOf, withoutKeys, type Outcome, type PlayerId, type SeatState, type TableState } from "./state.js";

// One player may play the finished hand again, with bots in the other three seats, while the rest of the table watches.
// The replay is a table of its own inside the real one: the finished hand, its score, ratings and archive entry are
// never touched, and the next deal simply drops it.

/** The messages that act on the hand being played, which during a replay come from its player. */
const HAND_MESSAGES: readonly ClientMessage["type"][] =
  ["act", "takeBack", "claim", "answerClaim", "withdrawClaim", "autoPlay", "resume", "setHints", "askAgreement", "answerAgreement"];

/** The table whose hand is being played: the replay's while there is one, otherwise the table itself. */
export const activeTable = (state: TableState): TableState => state.playAgain?.table ?? state;

export const isPlayingAgain = (state: TableState, player: PlayerId | undefined): boolean =>
  player !== undefined && state.playAgain?.player === player;

/** Whether an event belongs to the replay rather than to the table. */
export const forReplay = (state: TableState, player: PlayerId, message: ClientMessage): boolean =>
  isPlayingAgain(state, player) && HAND_MESSAGES.includes(message.type);

/** A replay that is over, or whose player has gone, may give way to someone else's. */
const replayRunning = (state: TableState): boolean =>
  !!state.playAgain && !betweenHands(state.playAgain.table) && state.awaySince[state.playAgain.player] === undefined;

export function canPlayAgain(state: TableState, player: PlayerId | undefined): boolean {
  return !state.benchmark && seatOf(state, player) !== undefined && state.game?.phase === "complete" && !!state.game.contract &&
    (isPlayingAgain(state, player) || !replayRunning(state));
}

/** The same deal from the start; MiniBridge, which has no auction, keeps its declarer and contract. */
function sameDeal(game: GameState): GameState {
  const again = createGameState({ deal: game.initialDeal, dealer: game.dealer, vulnerability: game.vulnerability, mode: game.mode ?? "auction" });
  if (again.phase !== "contract-choice") return again;
  const { declarer, level, strain } = game.contract!;
  const chosen = applyAction({ ...again, currentActor: declarer }, { type: "chooseContract", seat: declarer, level, strain });
  return chosen.ok ? chosen.state : again;
}

export function startPlayAgain(state: TableState, player: PlayerId, at: number): Outcome {
  const seat = seatOf(state, player);
  if (!seat) return refuse(state, "not-seated");
  if (!canPlayAgain(state, player)) return refuse(state, "not-allowed");
  const held = state.seats[seat] as Extract<SeatState, { kind: "human" }>;
  // The table's own bots keep their seats; an Expert sits in for everyone else.
  const seats = Object.fromEntries(SEATS.map((other) => {
    const s = state.seats[other];
    return [other, other === seat ? { kind: "human", player, name: held.name, since: held.since, ...(held.hints ? { hints: true } : {}) }
      : s.kind === "bot" ? s : { kind: "bot", skill: "expert" }];
  })) as TableState["seats"];
  const table: TableState = {
    ...createTable({ id: state.id, name: state.name, style: state.style, mode: state.mode ?? "auction", scoring: "duplicate", aggression: state.aggression ?? "normal", listed: false, at }),
    seats, handNumber: state.handNumber, game: sameDeal(state.game!), revision: activeTable(state).revision + 1
  };
  // Whoever replays is not ready for the next hand yet, so nobody deals over the replay.
  const ready = state.nextHandReady?.filter((other) => other !== player);
  return { state: { ...state, ...(ready ? { nextHandReady: ready } : {}), playAgain: { player, seat, table } } };
}

/** The table without its replay. The revision passes the replay's, so nothing sent for one can be taken for the other. */
export function endPlayAgain(state: TableState): TableState {
  if (!state.playAgain) return state;
  return { ...withoutKeys(state, "playAgain"), revision: Math.max(state.revision, state.playAgain.table.revision) + 1 };
}

export const stopPlayAgain = (state: TableState, player: PlayerId): Outcome =>
  isPlayingAgain(state, player) ? { state: endPlayAgain(state) } : refuse(state, "not-allowed");

/** Puts the replay's new position into the table, whose record of the player's Hints switch follows the replay's. */
export function withReplay(state: TableState, table: TableState): TableState {
  const { player, seat } = state.playAgain!;
  const held = state.seats[seat], playing = table.seats[seat];
  if (held.kind !== "human" || playing.kind !== "human") return state;
  const seated = held.hints === playing.hints ? held : { ...held, hints: playing.hints ?? false };
  return { ...state, seats: { ...state.seats, [seat]: seated }, playAgain: { player, seat, table } };
}

/** Ends a replay once its hand has left the table or its player their seat. */
export function checkPlayAgain(before: TableState, after: TableState): TableState {
  const again = after.playAgain;
  return again && (after.game !== before.game || seatOf(after, again.player) !== again.seat) ? endPlayAgain(after) : after;
}
