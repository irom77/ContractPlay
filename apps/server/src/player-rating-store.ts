import { updatePlayerRatings } from "./player-ratings.js";
import type { PlayerRating, PlayerRatingSnapshot, PlayerSessionOutcome } from "./player-ratings.js";

export type PublicPlayerRating = Readonly<{
  displayName: string;
  rating: number;
  deviation: number;
  eligible: boolean;
  sessionsPlayed: number;
  rubberSessions: number;
  duplicateSessions: number;
}>;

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
        previous.clear();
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
      ) SELECT a.display_name AS displayName, l.rating, l.deviation, l.eligible, l.sessionsPlayed, l.rubberSessions, l.duplicateSessions
        FROM latest l JOIN accounts a ON a.id = l.accountId WHERE l.position = 1
        ORDER BY l.eligible DESC, l.rating DESC, l.sessionsPlayed DESC, a.display_name COLLATE NOCASE ASC LIMIT ?`)
      .bind(boundedLimit).all<PublicPlayerRating>();
    return Object.freeze(rows.results.map(row => Object.freeze({ ...row, eligible: Boolean(row.eligible) })));
  }
}

export type { PlayerRatingSnapshot };
