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

export type RecordPlayerResult = "recorded" | "existing" | "conflict" | "unlinked";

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
    const existing = await this.db.prepare("SELECT evidence_json AS evidence FROM player_rating_results WHERE session_id = ?")
      .bind(sessionId).first<{ evidence: string }>();
    if (existing) return existing.evidence === evidence ? "existing" : "conflict";

    const latest = await this.db.prepare(`WITH ranked AS (
        SELECT s.account_id AS accountId, s.rating, s.deviation, s.volatility, s.sessions_played AS sessionsPlayed,
          s.rubber_sessions AS rubberSessions, s.duplicate_sessions AS duplicateSessions,
          ROW_NUMBER() OVER (PARTITION BY s.account_id ORDER BY r.rowid DESC) AS position
        FROM player_rating_snapshots s JOIN player_rating_results r ON r.session_id = s.result_id
      ) SELECT accountId, rating, deviation, volatility, sessionsPlayed, rubberSessions, duplicateSessions
        FROM ranked WHERE position = 1`).all<StoredRating>();
    const previous = new Map<string, PlayerRating>(latest.results.map(({ accountId, ...state }) => [accountId, state]));
    const snapshots = updatePlayerRatings(previous, outcomes);
    const token = crypto.randomUUID();
    const first = outcomes[0]!;
    const statements = [this.db.prepare(`INSERT INTO player_rating_results
      (session_id, format, completed_at, algorithm_version, evidence_json, writer_token)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(session_id) DO NOTHING`)
      .bind(sessionId, first.format, first.completedAt, snapshots[0]?.algorithmVersion ?? "glicko-2-v1", evidence, token)];
    const positions = [...snapshots].sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.rating - a.rating || a.playerId.localeCompare(b.playerId));
    for (const [position, snapshot] of positions.entries()) {
      statements.push(this.db.prepare(`INSERT INTO player_rating_snapshots
        (result_id, account_id, position, rating, deviation, volatility, sessions_played, rubber_sessions,
         duplicate_sessions, eligible, algorithm_version, rated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM player_rating_results WHERE session_id = ? AND writer_token = ?)`)
        .bind(sessionId, snapshot.playerId, position + 1, snapshot.rating, snapshot.deviation, snapshot.volatility,
          snapshot.sessionsPlayed, snapshot.rubberSessions, snapshot.duplicateSessions, Number(snapshot.eligible),
          snapshot.algorithmVersion, snapshot.ratedAt, sessionId, token));
    }
    await this.db.batch(statements);
    const winner = await this.db.prepare("SELECT evidence_json AS evidence FROM player_rating_results WHERE session_id = ?")
      .bind(sessionId).first<{ evidence: string }>();
    return winner?.evidence === evidence ? "recorded" : "conflict";
  }

  async listLeaderboard(limit = 100): Promise<readonly PublicPlayerRating[]> {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid player leaderboard limit");
    const boundedLimit = Math.min(limit, 100);
    const rows = await this.db.prepare(`WITH latest AS (
        SELECT s.account_id AS accountId, s.rating, s.deviation, s.eligible, s.sessions_played AS sessionsPlayed,
          s.rubber_sessions AS rubberSessions, s.duplicate_sessions AS duplicateSessions,
          ROW_NUMBER() OVER (PARTITION BY s.account_id ORDER BY r.rowid DESC) AS position
        FROM player_rating_snapshots s JOIN player_rating_results r ON r.session_id = s.result_id
      ) SELECT a.display_name AS displayName, l.rating, l.deviation, l.eligible, l.sessionsPlayed, l.rubberSessions, l.duplicateSessions
        FROM latest l JOIN accounts a ON a.id = l.accountId WHERE l.position = 1
        ORDER BY l.eligible DESC, l.rating DESC, l.sessionsPlayed DESC, a.display_name COLLATE NOCASE ASC LIMIT ?`)
      .bind(boundedLimit).all<PublicPlayerRating>();
    return Object.freeze(rows.results.map(row => Object.freeze({ ...row, eligible: Boolean(row.eligible) })));
  }
}

export type { PlayerRatingSnapshot };
