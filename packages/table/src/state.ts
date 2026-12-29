import type { Decision, WeightTally } from "./assistance.js";
import type { Aggression, BotTraits, Deal, GameAction, GameState, HandRecord, Rubber, Seat, SkillLevel } from "@contractplay/core";
import { SEATS } from "@contractplay/core";
import type { AgreementRequest, CallClientMessage, ClientMessage, RefusalReason, TableMode, TableScoring, TableStyle } from "@contractplay/protocol";

export type PlayerId = string;
export type SeatState =
  | { kind: "empty" }
  /** `character`: a named bot, playing at its own skill and aggressiveness rather than the table's. */
  | { kind: "bot"; skill: SkillLevel; character?: string; custom?: { id: string; name: string; traits: BotTraits; owner: PlayerId };
      /** BEN plays this seat, asked for by `owner`, whose account the requests count for. */
      ben?: { owner: PlayerId } }
  | { kind: "human"; player: PlayerId; name: string; since: number; standIn?: SkillLevel;
      /** The stand-in was asked for by the player (Auto play) and lasts only until the hand ends. */
      autoPlay?: true; hints?: boolean };

export type TableState = Readonly<{
  id: string; name: string; style: TableStyle; mode?: TableMode; listed: boolean;
  /** Missing on tables stored before rubber scoring, which keep their running totals. */
  scoring?: TableScoring;
  /** How the table's bots bid and play; missing on tables stored before it was chosen, which are Normal. */
  aggression?: Aggression;
  /** Durable duplicate-session coordinator id; only generated-session table views carry this. */
  sessionId?: string;
  /** Server-managed table. Profiles are immutable version references owned by the benchmark job. */
  benchmark?: Readonly<{ jobId: string; tableIndex: number; engineVersion: string;
    boardSource: "generated" | "imported";
    profiles: Readonly<Record<Seat, Readonly<{ profileId: string; version: string }>>> }>;
  /** The current released board, copied from the coordinator immediately before dealing. */
  sessionBoard?: Readonly<{ index: number; number: number; deal: Deal; dealer: Seat; vulnerability: GameState["vulnerability"] }>;
  /**
   * An archived deal to replay as hand `index + 1`, copied in by the server immediately before dealing. Dealing
   * always drops it. `record.field` holds earlier results, which views show only once the replayed hand is over.
   */
  replayBoard?: Readonly<{ index: number; dealId: string; record: HandRecord }>;
  /** The current hand's replay, from the replay board it was dealt from; cleared by every fresh deal and whenever the hand is removed. */
  replay?: Readonly<{ dealId: string; record: HandRecord }>;
  /** A rubber table's rubber, from its first deal. A won rubber stays until the next deal starts a new one. */
  rubber?: Rubber;
  /** A new limit selected after settlement. Null means unlimited. */
  nextMaxHands?: number | null;
  limitVote?: { id: number; maxHands: number | null; approved: readonly PlayerId[]; participants: readonly PlayerId[] };
  /** The last time two partners swapped seats: in hand `hand`, at history `cursor`, which a take-back may not rewind past. */
  seatSwap?: Readonly<{ hand: number; cursor: number; side: "NS" | "EW" }>;
  /** `from` asked their partner `to` to swap seats. */
  swapProposal?: Readonly<{ id: number; from: PlayerId; to: PlayerId }>;
  decisions?: readonly Decision[];
  /** The last hand in which a card was played, so a lead taken back still counts as having shown hands. */
  ledHand?: number;
  hintSeen?: PlayerId | undefined;
  rubberWeights?: readonly (WeightTally & { player: PlayerId })[];
  /** Unique human identities and partnership sides recorded from each deal in this rubber. */
  rubberParticipants?: readonly Readonly<{ player: PlayerId; side: "NS" | "EW" }>[];
  /** Human occupants of the currently dealt hand; merged into rubber history only when it completes. */
  rubberHandParticipants?: readonly Readonly<{ player: PlayerId; side: "NS" | "EW" }>[];
  /** Set only when participation tracking began at this rubber's first hand. */
  rubberTracking?: true;
  /** The completed hand's captured human participants and unanimous invalidation votes. */
  invalidation?: Readonly<{ participants: readonly PlayerId[]; votes: readonly PlayerId[]; invalidated: boolean }>;
  /** Humans seated when this hand was dealt, retained even if one leaves before it ends. */
  handParticipants?: readonly PlayerId[];
  host?: PlayerId; seats: Readonly<Record<Seat, SeatState>>;
  connections: Readonly<Record<PlayerId, number>>;
  awaySince: Readonly<Record<PlayerId, number>>;
  /** Display names learned on connect; a seated player with no known name is shown as "Player". */
  names: Readonly<Record<PlayerId, string>>;
  /** Private disclosure for this turn. A new action or change of controller clears it. */
  agreement?: AgreementRequest;
  /** Staleness token for actions and disclosures. Presence changes keep it. */
  revision: number; handNumber: number;
  game?: GameState; totals: { ns: number; ew: number };
  turnSince: number; lastHumanAt: number; trickJustCompleted: boolean;
  /**
   * A claim waiting for answers. `seat` is the claiming side's seat in the game (declarer for the declaring side,
   * else the defender who claimed). `responders` are the seats that must accept, fixed when the claim is made;
   * `accepted` lists those that have. `madeAt` is the revision the claim was made at, which answers must quote.
   * Play is frozen meanwhile.
   */
  pendingClaim?: Readonly<{ seat: Seat; tricks: number; responders: readonly Seat[]; accepted: readonly Seat[]; madeAt: number }>;
  /** The last claim and the seat that rejected it, kept until the next game action or claim change. */
  claimRejected?: Readonly<{ seat: Seat; tricks: number; by: Seat }>;
  /**
   * The side (0 north-south, 1 east-west) whose claim was last rejected or withdrawn, in hand `hand` with `tricks`
   * tricks completed: it may not claim again until a trick completes. Stale once the hand or trick count moves on.
   */
  claimBlocked?: Readonly<{ side: 0 | 1; hand: number; tricks: number }>;
  /**
   * Players who have confirmed they are ready for the next hand since the last one ended. The next hand is dealt once
   * every seated human who is present and playing their own seat has confirmed; every deal clears it.
   */
  nextHandReady?: readonly PlayerId[];
  /** The finished hand being played again by `player`, for no score: a table of its own (see `play-again.ts`). */
  playAgain?: Readonly<{ player: PlayerId; seat: Seat; table: TableState }>;
  /** Present (true) until a human first connects. A state without it counts as visited. */
  unvisited?: true;
}>;

export type TableEvent =
  | { type: "connect"; player: PlayerId; name: string; at: number }
  | { type: "disconnect"; player: PlayerId; at: number }
  | { type: "message"; player: PlayerId; message: Exclude<ClientMessage, { type: "hello" } | CallClientMessage>; at: number }
  | { type: "bot"; revision: number; action: GameAction; at: number }
  | { type: "tick"; at: number };

export type Outcome = { state: TableState; refused?: RefusalReason; expired?: true };

export const BOT_PAUSE_MS = 1000, TRICK_PAUSE_MS = 2000, IDLE_MS = 120_000, HOST_AWAY_MS = 600_000, EMPTY_TABLE_MS = 7 * 86_400_000;
/** A table no human has ever connected to expires this long after it was created. */
export const UNVISITED_TABLE_MS = 600_000;

/** How a table scores; tables stored before rubber scoring keep running totals. */
export const scoringOf = (state: TableState): TableScoring => state.scoring ?? "duplicate";

export function createTable(input: { id: string; name: string; style: TableStyle; mode?: TableMode; scoring?: TableScoring; maxHands?: number; aggression?: Aggression; listed: boolean; at: number }): TableState {
  return {
    ...(input.maxHands && input.scoring !== "duplicate" ? { rubber: { hands: [], maxHands: input.maxHands } } : {}),
    id: input.id, name: input.name, style: input.style, mode: input.mode ?? "auction", scoring: input.scoring ?? "rubber", aggression: input.aggression ?? "normal", listed: input.listed,
    seats: { north: { kind: "empty" }, east: { kind: "empty" }, south: { kind: "empty" }, west: { kind: "empty" } },
    connections: {}, awaySince: {}, names: {}, revision: 0, handNumber: 0, totals: { ns: 0, ew: 0 },
    turnSince: input.at, lastHumanAt: input.at, trickJustCompleted: false, unvisited: true
  };
}

export const refuse = (state: TableState, refused: RefusalReason): Outcome => ({ state, refused });

/** Applies a change and bumps the revision by one. */
export const accept = (state: TableState, patch: Partial<Record<keyof TableState, unknown>>): Outcome =>
  ({ state: { ...state, agreement: undefined, ...patch, revision: state.revision + 1 } as TableState });

/** The seat a player occupies, if any. */
export function seatOf(state: TableState, player: PlayerId | undefined): Seat | undefined {
  if (player === undefined) return undefined;
  return SEATS.find((seat) => {
    const s = state.seats[seat];
    return s.kind === "human" && s.player === player;
  });
}

/** True when no hand is being played: no game yet, or the last one is complete or passed out. */
export const betweenHands = (state: TableState): boolean =>
  state.game === undefined || state.game.phase === "complete" || state.game.phase === "passed-out";

/** The player with the smallest `since` among seated humans, if any. */
export function earliestHuman(seats: TableState["seats"]): PlayerId | undefined {
  let best: { player: PlayerId; since: number } | undefined;
  for (const seat of SEATS) {
    const s = seats[seat];
    if (s.kind === "human" && (!best || s.since < best.since)) best = { player: s.player, since: s.since };
  }
  return best?.player;
}

/** Host after the seats changed: unchanged while the host is still seated, else the longest-seated human. */
export function hostAfter(state: TableState, seats: TableState["seats"]): { host?: PlayerId } {
  const stillSeated = state.host !== undefined && SEATS.some((seat) => {
    const s = seats[seat];
    return s.kind === "human" && s.player === state.host;
  });
  const host = stillSeated ? state.host : earliestHuman(seats);
  return host === undefined ? {} : { host };
}

export const without = <T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

/** The seats with every Auto play stand-in removed, for when a hand ends: those players get their seats back. */
export function withoutAutoPlay(seats: TableState["seats"]): TableState["seats"] {
  if (!SEATS.some((seat) => { const s = seats[seat]; return s.kind === "human" && s.autoPlay; })) return seats;
  return Object.fromEntries(SEATS.map((seat) => {
    const s = seats[seat];
    return [seat, s.kind === "human" && s.autoPlay ? { kind: "human", player: s.player, name: s.name, since: s.since, ...(s.hints ? { hints: true } : {}) } : s];
  })) as TableState["seats"];
}

/** The state without the given keys. */
export const withoutKeys = (state: TableState, ...keys: (keyof TableState)[]): TableState =>
  Object.fromEntries(Object.entries(state).filter(([k]) => !(keys as string[]).includes(k))) as TableState;

/** The state with no hand on the table, as before the first deal; a replay goes with its hand. */
export const withoutGame = (state: TableState): TableState => withoutKeys(state, "game", "replay", "nextHandReady", "rubberHandParticipants");

/** The state with no pending claim and no rejection notice. */
export const withoutClaim = (state: TableState): TableState =>
  state.pendingClaim === undefined && state.claimRejected === undefined
    ? state
    : Object.fromEntries(Object.entries(state).filter(([k]) => k !== "pendingClaim" && k !== "claimRejected")) as TableState;

/** The state with its host removed (so a new host, if any, can be added without a stale one). */
export const withoutHost = (state: TableState): TableState =>
  Object.fromEntries(Object.entries(state).filter(([k]) => k !== "host")) as TableState;
