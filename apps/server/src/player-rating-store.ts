import { appliedWeight, updatePlayerRatings } from "./player-ratings.js";
import type { PlayerRating, PlayerRatingSnapshot, PlayerSessionOutcome } from "./player-ratings.js";
import { INITIAL_RATING } from "@contractplay/benchmark";

export type PublicPlayerRating = Readonly<{
  publicId: string;
  displayName: string;
  rating: number;
  deviation: number;
  eligible: boolean;
  sessionsPlayed: number;
  rubberSessions: number;
  duplicateSessions: number;
}>;

export type PublicPlayerRatingHistoryEntry = Readonly<{
  format: "rubber" | "duplicate";
  completedAt: number;
  outcome: "win" | "draw" | "loss";
  opponents: readonly string[];
  beforeRating: number;
  weight?: number;
  beforeDeviation: number;
  afterRating: number;
  afterDeviation: number;
}>;

export type PublicPlayerRatingHistory = Readonly<{ displayName: string; entries: readonly PublicPlayerRatingHistoryEntry[] }>;

export type RecordPlayerResult = "recorded" | "existing" | "conflict" | "unlinked" | "busy";

type StoredRating = PlayerRating & { accountId: string };

/** D1 boundary for authoritative authenticated player session outcomes. */
export class PlayerRatingStore {
  constructor(private readonly db: D1Database) {}

  async recordResult(input: readonly PlayerSessionOutcome[]): Promise<RecordPlayerResult> {
    if (!input.length) throw new RangeError("A completed player session is required");
    const sessionId = input[0]!.sessionId;
    if (input.some(row => row.sessionId !== sessionId)) throw new RangeError("One session may be recorded at a time");
    const uniqueIds = [...new Set(input.map(row => row.playerId))];
    const identities = await this.db.prepare(`SELECT player_id AS playerId, account_id AS accountId
      FROM account_player_identities WHERE player_id IN (${uniqueIds.map(() => "?").join(",")})`).bind(...uniqueIds).all<{ playerId: string; accountId: string }>();
    const accountByPlayer = new Map(identities.results.map(row => [row.playerId, row.accountId]));
    if (uniqueIds.some(id => !accountByPlayer.has(id))) return "unlinked";
    const canonical = new Map<string, PlayerSessionOutcome>();
    for (const row of input) {
      const mapped = Object.freeze({ ...row, playerId: accountByPlayer.get(row.playerId)! });
      const key = `${mapped.playerId}\u0000${mapped.side}`;
      const previous = canonical.get(key);
      if (previous && (previous.outcome !== mapped.outcome || previous.completedAt !== mapped.completedAt || previous.format !== mapped.format)) {
        throw new RangeError("Conflicting player identities in a session side");
      }
      canonical.set(key, mapped);
    }
    const outcomes = [...canonical.values()];
    const evidence = JSON.stringify([...outcomes].sort((a, b) => a.playerId.localeCompare(b.playerId) || a.side.localeCompare(b.side)));
    const token = crypto.randomUUID();
    const now = Date.now();
    const lease = await this.db.prepare(`INSERT INTO player_rating_write_lock (id, token, expires_at) VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at
      WHERE player_rating_write_lock.expires_at <= ? RETURNING token`).bind(token, now + 300_000, now).first<{ token: string }>();
    if (!lease) return "busy";
    try {
      const existing = await this.db.prepare("SELECT evidence_json AS evidence FROM player_rating_results WHERE session_id = ?")
        .bind(sessionId).first<{ evidence: string }>();
      if (existing) return existing.evidence === evidence ? "existing" : "conflict";

      const first = outcomes[0]!;
      const before = await this.db.prepare(`WITH ranked AS (
          SELECT s.account_id AS accountId, s.rating, s.deviation, s.volatility, s.sessions_played AS sessionsPlayed,
            s.rubber_sessions AS rubberSessions, s.duplicate_sessions AS duplicateSessions,
            ROW_NUMBER() OVER (PARTITION BY s.account_id ORDER BY r.completed_at DESC, r.session_id DESC) AS position
          FROM player_rating_snapshots s JOIN player_rating_results r ON r.session_id = s.result_id
          WHERE r.completed_at < ? OR (r.completed_at = ? AND r.session_id < ?)
        ) SELECT accountId, rating, deviation, volatility, sessionsPlayed, rubberSessions, duplicateSessions
          FROM ranked WHERE position = 1`).bind(first.completedAt, first.completedAt, sessionId).all<StoredRating>();
      const previous = new Map<string, PlayerRating>(before.results.map(({ accountId, ...state }) => [accountId, state]));
      const later = await this.db.prepare(`SELECT session_id AS sessionId, evidence_json AS evidence FROM player_rating_results
        WHERE completed_at > ? OR (completed_at = ? AND session_id > ?) ORDER BY completed_at, session_id`)
        .bind(first.completedAt, first.completedAt, sessionId).all<{ sessionId: string; evidence: string }>();
      const ordered = [{ sessionId, evidence }, ...later.results];
      const statements = [this.db.prepare(`INSERT INTO player_rating_results
        (session_id, format, completed_at, algorithm_version, evidence_json, writer_token)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(sessionId, first.format, first.completedAt, "glicko-2-v1", evidence, token),
        this.db.prepare(`DELETE FROM player_rating_snapshots WHERE result_id IN (
          SELECT session_id FROM player_rating_results WHERE completed_at > ? OR (completed_at = ? AND session_id >= ?))`)
          .bind(first.completedAt, first.completedAt, sessionId)];
      for (const result of ordered) {
        const rows = JSON.parse(result.evidence) as PlayerSessionOutcome[];
        const snapshots = updatePlayerRatings(previous, rows);
        for (const snapshot of snapshots) previous.set(snapshot.playerId, snapshot);
        const positions = [...snapshots].sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.rating - a.rating || a.playerId.localeCompare(b.playerId));
        for (const [position, snapshot] of positions.entries()) {
          statements.push(this.db.prepare(`INSERT INTO player_rating_snapshots
            (result_id, account_id, position, rating, deviation, volatility, sessions_played, rubber_sessions,
             duplicate_sessions, eligible, algorithm_version, rated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(result.sessionId, snapshot.playerId, position + 1, snapshot.rating, snapshot.deviation, snapshot.volatility,
              snapshot.sessionsPlayed, snapshot.rubberSessions, snapshot.duplicateSessions, Number(snapshot.eligible),
              snapshot.algorithmVersion, snapshot.ratedAt));
        }
      }
      await this.db.batch(statements);
      return "recorded";
    } finally {
      await this.db.prepare("DELETE FROM player_rating_write_lock WHERE id = 1 AND token = ?").bind(token).run();
    }
  }

  async listLeaderboard(limit = 100): Promise<readonly PublicPlayerRating[]> {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid player leaderboard limit");
    const boundedLimit = Math.min(limit, 100);
    const rows = await this.db.prepare(`WITH latest AS (
        SELECT s.account_id AS accountId, s.rating, s.deviation, s.eligible, s.sessions_played AS sessionsPlayed,
          s.rubber_sessions AS rubberSessions, s.duplicate_sessions AS duplicateSessions,
          ROW_NUMBER() OVER (PARTITION BY s.account_id ORDER BY r.completed_at DESC, r.session_id DESC) AS position
        FROM player_rating_snapshots s JOIN player_rating_results r ON r.session_id = s.result_id
      ) SELECT public_ids.public_id AS publicId, a.display_name AS displayName, l.rating, l.deviation, l.eligible,
          l.sessionsPlayed, l.rubberSessions, l.duplicateSessions
        FROM latest l JOIN accounts a ON a.id = l.accountId
        JOIN account_public_player_ids public_ids ON public_ids.account_id = a.id WHERE l.position = 1
        ORDER BY l.eligible DESC, l.rating DESC, l.sessionsPlayed DESC, a.display_name COLLATE NOCASE ASC LIMIT ?`)
      .bind(boundedLimit).all<PublicPlayerRating>();
    return Object.freeze(rows.results.map(row => Object.freeze({ ...row, eligible: Boolean(row.eligible) })));
  }

  async getPlayerHistory(publicId: string, limit = 100): Promise<PublicPlayerRatingHistory | undefined> {
    if (!/^[a-f0-9]{32}$/.test(publicId) || !Number.isSafeInteger(limit) || limit < 1) return undefined;
    const boundedLimit = Math.min(limit, 100);
    const player = await this.db.prepare(`SELECT p.account_id AS accountId, a.display_name AS displayName
      FROM account_public_player_ids p JOIN accounts a ON a.id = p.account_id WHERE p.public_id = ?`)
      .bind(publicId).first<{ accountId: string; displayName: string }>();
    if (!player) return undefined;
    const rows = await this.db.prepare(`SELECT result.session_id AS sessionId, result.format, result.completed_at AS completedAt,
        result.evidence_json AS evidence, snapshot.rating AS afterRating, snapshot.deviation AS afterDeviation,
        previous.rating AS beforeRating, previous.deviation AS beforeDeviation
      FROM player_rating_snapshots snapshot
      JOIN player_rating_results result ON result.session_id = snapshot.result_id
      LEFT JOIN player_rating_snapshots previous ON previous.result_id = (
        SELECT prior.result_id FROM player_rating_snapshots prior
        JOIN player_rating_results prior_result ON prior_result.session_id = prior.result_id
        WHERE prior.account_id = snapshot.account_id
          AND (prior_result.completed_at < result.completed_at OR (prior_result.completed_at = result.completed_at AND prior.result_id < result.session_id))
        ORDER BY prior_result.completed_at DESC, prior.result_id DESC LIMIT 1
      ) AND previous.account_id = snapshot.account_id
      WHERE snapshot.account_id = ?
      ORDER BY result.completed_at DESC, result.session_id DESC LIMIT ?`)
      .bind(player.accountId, boundedLimit).all<{ sessionId: string; format: "rubber" | "duplicate"; completedAt: number;
        evidence: string; afterRating: number; afterDeviation: number; beforeRating: number | null; beforeDeviation: number | null }>();
    if (!rows.results.length) return undefined;
    const chronological = [...rows.results].reverse();
    const outcomesBySession = chronological.map(row => ({ row, outcomes: JSON.parse(row.evidence) as PlayerSessionOutcome[] }));
    const opponentIds = new Set<string>();
    for (const { outcomes } of outcomesBySession) {
      const own = outcomes.find(outcome => outcome.playerId === player.accountId);
      if (!own) continue;
      const sameSide = new Set(outcomes.filter(outcome => outcome.side === own.side).map(outcome => outcome.playerId));
      for (const outcome of outcomes) if (outcome.side !== own.side && !sameSide.has(outcome.playerId)) opponentIds.add(outcome.playerId);
    }
    const names = opponentIds.size ? await this.db.prepare(`SELECT id, display_name AS displayName FROM accounts
      WHERE id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify([...opponentIds])).all<{ id: string; displayName: string }>() : { results: [] };
    const nameById = new Map(names.results.map(account => [account.id, account.displayName]));
    const entries: PublicPlayerRatingHistoryEntry[] = [];
    for (const { row, outcomes } of outcomesBySession) {
      const own = outcomes.find(outcome => outcome.playerId === player.accountId);
      if (!own) continue;
      const sameSide = new Set(outcomes.filter(outcome => outcome.side === own.side).map(outcome => outcome.playerId));
      const opponents = outcomes.filter(outcome => outcome.side !== own.side && !sameSide.has(outcome.playerId));
      const beforeRating = row.beforeRating ?? INITIAL_RATING.rating;
      const weight = appliedWeight(own, beforeRating, row.afterRating);
      entries.push(Object.freeze({ ...(weight !== undefined && weight < 1 ? { weight } : {}), format: row.format, completedAt: row.completedAt,
        outcome: own.outcome === 1 ? "win" : own.outcome === 0.5 ? "draw" : "loss",
        opponents: Object.freeze(opponents.map(opponent => nameById.get(opponent.playerId) ?? "Unknown player").sort((a, b) => a.localeCompare(b))),
        beforeRating, beforeDeviation: row.beforeDeviation ?? INITIAL_RATING.deviation,
        afterRating: row.afterRating, afterDeviation: row.afterDeviation }));
    }
    return Object.freeze({ displayName: player.displayName, entries: Object.freeze(entries) });
  }
}

export type { PlayerRatingSnapshot };
