import {
  GLICKO_2_VERSION, INITIAL_RATING, ratingPeriodUpdate,
  type RatingState
} from "@contractplay/benchmark";

export const PLAYER_RATING_ALGORITHM_VERSION = GLICKO_2_VERSION;
export const PLAYER_RATING_ELIGIBILITY_SESSIONS = 20;
export const PLAYER_RATING_MAX_DEVIATION = 100;

export type PlayerRating = Readonly<{
  rating: number;
  deviation: number;
  volatility: number;
  sessionsPlayed: number;
  rubberSessions: number;
  duplicateSessions: number;
}>;

export type PlayerRatingSnapshot = PlayerRating & Readonly<{
  playerId: string;
  ratedAt: number;
  algorithmVersion: typeof PLAYER_RATING_ALGORITHM_VERSION;
  eligible: boolean;
}>;

export type PlayerSessionOutcome = Readonly<{
  playerId: string;
  sessionId: string;
  format: "rubber" | "duplicate";
  side: "NS" | "EW";
  /** Share of the update applied after assistance; full when absent. */
  weight?: number;
  /** Replaces `weight` when the update lowers the rating, so AutoPlay cannot soften a loss. */
  lossWeight?: number;
  outcome: 0 | 0.5 | 1;
  completedAt: number;
}>;

const transform = Object.freeze({ version: "session-outcome-v1", toFractionalScore: ({ matchpoints }: { matchpoints: { points: number; top: number } }) => matchpoints.points / matchpoints.top });
const initial: PlayerRating = Object.freeze({ ...INITIAL_RATING, sessionsPlayed: 0, rubberSessions: 0, duplicateSessions: 0 });

function validateRating(id: string, value: PlayerRating): void {
  if (!id.trim() || !Number.isFinite(value.rating) || !Number.isFinite(value.deviation) || value.deviation <= 0
    || !Number.isFinite(value.volatility) || value.volatility <= 0
    || !Number.isSafeInteger(value.sessionsPlayed) || value.sessionsPlayed < 0
    || !Number.isSafeInteger(value.rubberSessions) || value.rubberSessions < 0
    || !Number.isSafeInteger(value.duplicateSessions) || value.duplicateSessions < 0
    || value.rubberSessions + value.duplicateSessions !== value.sessionsPlayed) {
    throw new RangeError("Invalid player rating state");
  }
}

function validateOutcomes(outcomes: readonly PlayerSessionOutcome[]): Map<string, PlayerSessionOutcome[]> {
  const sessions = new Map<string, PlayerSessionOutcome[]>();
  const participantKeys = new Set<string>();
  for (const row of outcomes) {
    if (typeof row.playerId !== "string" || !row.playerId.trim()) throw new RangeError("A player ID is required");
    if (typeof row.sessionId !== "string" || !row.sessionId.trim()) throw new RangeError("A session ID is required");
    if (row.format !== "rubber" && row.format !== "duplicate") throw new RangeError("Invalid player session format");
    if (row.side !== "NS" && row.side !== "EW") throw new RangeError("Invalid player session side");
    if ([row.weight, row.lossWeight].some(weight => weight !== undefined && (!Number.isFinite(weight) || weight < 0 || weight > 1))) throw new RangeError("Invalid session weight");
    if (row.outcome !== 0 && row.outcome !== 0.5 && row.outcome !== 1) throw new RangeError("Invalid player session outcome");
    if (!Number.isFinite(row.completedAt) || row.completedAt < 0) throw new RangeError("Invalid player session completion time");
    const key = `${row.sessionId}\u0000${row.playerId}`;
    const prior = participantKeys.has(key) ? sessions.get(row.sessionId)!.find(x => x.playerId === row.playerId) : undefined;
    if (prior && prior.side === row.side) throw new RangeError("Duplicate player in session side");
    participantKeys.add(key);
    const session = sessions.get(row.sessionId) ?? [];
    session.push(row);
    sessions.set(row.sessionId, session);
  }
  for (const [sessionId, rows] of sessions) {
    const [first] = rows;
    if (rows.some(row => row.format !== first!.format || row.completedAt !== first!.completedAt)) throw new RangeError("Inconsistent player session metadata");
    const ns = rows.filter(row => row.side === "NS");
    const ew = rows.filter(row => row.side === "EW");
    if (!ns.length || !ew.length || ns.some(row => row.outcome !== ns[0]!.outcome) || ew.some(row => row.outcome !== ew[0]!.outcome)
      || !((ns[0]!.outcome === 0.5 && ew[0]!.outcome === 0.5) || ns[0]!.outcome + ew[0]!.outcome === 1)) {
      throw new RangeError(`Invalid opposing outcomes for session ${sessionId}`);
    }
  }
  return sessions;
}

function sideRating(ids: readonly string[], ratings: ReadonlyMap<string, PlayerRating>) {
  const states = ids.map(id => ratings.get(id) ?? initial);
  return {
    rating: states.reduce((sum, state) => sum + state.rating, 0) / states.length,
    deviation: Math.sqrt(states.reduce((sum, state) => sum + state.deviation ** 2, 0)) / states.length
  };
}

/** The weight for a rating change: the loss weight when the rating falls (a draw can cost rating too), else the ordinary one. */
export function appliedWeight(row: PlayerSessionOutcome, before: number, after: number): number | undefined {
  return after < before ? row.lossWeight ?? row.weight : row.weight;
}

/** Applies one Glicko-2 period per completed session, in completion order. */
export function updatePlayerRatings(
  ratings: ReadonlyMap<string, PlayerRating>, outcomes: readonly PlayerSessionOutcome[]
): readonly PlayerRatingSnapshot[] {
  for (const [id, state] of ratings) validateRating(id, state);
  const sessions = validateOutcomes(outcomes);
  const current = new Map<string, PlayerRating>([...ratings].map(([id, value]) => [id, { ...value }]));
  const ratedAt = new Map<string, number>();
  const sorted = [...sessions.entries()].sort(([aId, a], [bId, b]) => a[0]!.completedAt - b[0]!.completedAt || aId.localeCompare(bId));

  for (const [, rows] of sorted) {
    const ns = [...new Set(rows.filter(row => row.side === "NS").map(row => row.playerId))].sort();
    const ew = [...new Set(rows.filter(row => row.side === "EW").map(row => row.playerId))].sort();
    const conflicted = new Set(ns.filter(id => ew.includes(id)));
    const eligibleNs = ns.filter(id => !conflicted.has(id));
    const eligibleEw = ew.filter(id => !conflicted.has(id));
    if (!eligibleNs.length || !eligibleEw.length) continue;
    const preSession = new Map(current);
    const sides = new Map([["NS", eligibleNs], ["EW", eligibleEw]] as const);
    const updates = new Map<string, PlayerRating>();
    for (const side of ["NS", "EW"] as const) {
      const own = sides.get(side)!;
      const opposing = sides.get(side === "NS" ? "EW" : "NS")!;
      const opponentRating = sideRating(opposing, preSession);
      const observations = own.map(playerId => ({
        competitorId: playerId, opponentId: opposing[0]!, opponentRating, sampleBoards: 1,
        rawScore: { crossImps: 0, matchpoints: { points: rows.find(row => row.playerId === playerId && row.side === side)!.outcome, top: 1 } }
      }));
      const stateMap = new Map<string, RatingState>();
      for (const id of [...own, ...opposing]) {
        const state = preSession.get(id) ?? initial;
        stateMap.set(id, { rating: state.rating, deviation: state.deviation, volatility: state.volatility, sampleBoards: state.sessionsPlayed });
      }
      const result = ratingPeriodUpdate(stateMap, observations, PLAYER_RATING_ALGORITHM_VERSION, transform);
      for (const snapshot of result.ratings.filter(entry => own.includes(entry.competitorId))) {
        const before = preSession.get(snapshot.competitorId) ?? initial;
        const row = rows.find(row => row.playerId === snapshot.competitorId && row.side === side)!;
        const weight = appliedWeight(row, before.rating, snapshot.rating) ?? 1;
        // Scale the entire period update, including uncertainty. Keep a history row for excluded sessions.
        const blend = (start: number, end: number) => weight === 1 ? end : start + weight * (end - start);
        updates.set(snapshot.competitorId, weight === 0 ? before : Object.freeze({
          rating: blend(before.rating, snapshot.rating), deviation: blend(before.deviation, snapshot.deviation),
          volatility: blend(before.volatility, snapshot.volatility),
          sessionsPlayed: before.sessionsPlayed + 1,
          rubberSessions: before.rubberSessions + (rows[0]!.format === "rubber" ? 1 : 0),
          duplicateSessions: before.duplicateSessions + (rows[0]!.format === "duplicate" ? 1 : 0) }));
        ratedAt.set(snapshot.competitorId, rows[0]!.completedAt);
      }
    }
    for (const [playerId, state] of updates) current.set(playerId, state);
  }

  const changed = [...ratedAt.keys()].sort();
  return Object.freeze(changed.map(playerId => {
    const state = current.get(playerId)!;
    return Object.freeze({ playerId, ...state, ratedAt: ratedAt.get(playerId)!, algorithmVersion: PLAYER_RATING_ALGORITHM_VERSION,
      eligible: state.sessionsPlayed >= PLAYER_RATING_ELIGIBILITY_SESSIONS && state.deviation < PLAYER_RATING_MAX_DEVIATION });
  }));
}
