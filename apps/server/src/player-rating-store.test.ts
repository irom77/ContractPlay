import { env } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import authMigration from "../migrations/0001_auth.sql?raw";
import migration from "../migrations/0012_human_player_ratings.sql?raw";
import { AuthStore } from "./auth-store.js";
import { PlayerRatingStore } from "./player-rating-store.js";

const auth = new AuthStore(env.DB);
const session = (sessionId: string, north: string, east: string, completedAt = 100) => [
  { playerId: north, sessionId, format: "rubber" as const, side: "NS" as const, outcome: 1 as const, completedAt },
  { playerId: east, sessionId, format: "rubber" as const, side: "EW" as const, outcome: 0 as const, completedAt }
];
let a: Awaited<ReturnType<AuthStore["getOrCreateAccount"]>>;
let b: Awaited<ReturnType<AuthStore["getOrCreateAccount"]>>;

beforeAll(async () => {
  await env.DB.exec(authMigration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
  await env.DB.exec(migration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
});

beforeEach(async () => {
  await env.DB.batch(["player_rating_snapshots", "player_rating_results", "player_rating_write_lock", "account_player_identities", "sessions", "accounts"]
    .map(table => env.DB.prepare(`DELETE FROM ${table}`)));
  a = await auth.getOrCreateAccount("a@example.test", "Alice", 1);
  b = await auth.getOrCreateAccount("b@example.test", "Bob", 1);
});

describe("human player rating store", () => {
  it("records an authenticated session idempotently and rejects conflicting reuse", async () => {
    const store = new PlayerRatingStore(env.DB);
    const evidence = session("rubber-1", a.primaryPlayerId, b.primaryPlayerId);
    expect(await store.recordResult(evidence)).toBe("recorded");
    expect(await store.recordResult(evidence)).toBe("existing");
    expect(await store.recordResult(session("rubber-1", a.primaryPlayerId, b.primaryPlayerId, 101))).toBe("conflict");
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_results").first()).toEqual({ count: 1 });
  });

  it("serializes overlapping updates for shared players and preserves both sessions", async () => {
    const store = new PlayerRatingStore(env.DB);
    const older = session("shared-older", a.primaryPlayerId, b.primaryPlayerId, 100);
    const newer = session("shared-newer", b.primaryPlayerId, a.primaryPlayerId, 200);
    const first = await Promise.all([store.recordResult(older), store.recordResult(newer)]);
    for (const [index, result] of first.entries()) {
      if (result === "busy") expect(await store.recordResult(index === 0 ? older : newer)).toBe("recorded");
      else expect(result).toBe("recorded");
    }
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_results").first()).toEqual({ count: 2 });
    expect(await new PlayerRatingStore(env.DB).listLeaderboard()).toEqual(expect.arrayContaining([
      expect.objectContaining({ displayName: "Alice", sessionsPlayed: 2 }),
      expect.objectContaining({ displayName: "Bob", sessionsPlayed: 2 })
    ]));
  });

  it("recomputes chronological ratings when an older result arrives late", async () => {
    const store = new PlayerRatingStore(env.DB);
    expect(await store.recordResult(session("later", a.primaryPlayerId, b.primaryPlayerId, 200))).toBe("recorded");
    expect(await store.recordResult(session("earlier", b.primaryPlayerId, a.primaryPlayerId, 100))).toBe("recorded");
    const snapshots = await env.DB.prepare(`SELECT s.result_id AS resultId, s.account_id AS accountId, s.rating, s.sessions_played AS sessionsPlayed
      FROM player_rating_snapshots s WHERE s.result_id IN ('earlier', 'later') ORDER BY s.result_id, s.account_id`).all();
    expect(snapshots.results).toHaveLength(4);
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_snapshots WHERE result_id = 'later' AND sessions_played = 2").first())
      .toEqual({ count: 2 });
  });

  it("resolves linked guest identities to one account and looks up the current display name", async () => {
    const guest = "linked-guest";
    await env.DB.prepare("INSERT INTO account_player_identities (player_id, account_id) VALUES (?, ?)").bind(guest, a.id).run();
    const store = new PlayerRatingStore(env.DB);
    expect(await store.recordResult([
      ...session("rubber-1", guest, b.primaryPlayerId),
      { playerId: a.primaryPlayerId, sessionId: "rubber-1", format: "rubber", side: "NS", outcome: 1, completedAt: 100 }
    ])).toBe("recorded");
    await auth.updateDisplayName(a.id, "Alice Renamed");
    const rows = await store.listLeaderboard();
    expect(rows).toEqual(expect.arrayContaining([expect.objectContaining({ displayName: "Alice Renamed", sessionsPlayed: 1 })]));
    expect(JSON.stringify(rows)).not.toMatch(/accountId|playerId|sessionId|email/i);
    expect(Object.keys(rows[0]!).sort()).toEqual(["displayName", "duplicateSessions", "eligible", "rating", "rubberSessions", "sessionsPlayed", "deviation"].sort());
  });

  it("sorts eligible players before provisional players and bounds public rows", async () => {
    const store = new PlayerRatingStore(env.DB);
    for (let i = 0; i < 20; i++) expect(await store.recordResult(session(`r-${i}`, a.primaryPlayerId, b.primaryPlayerId, i + 1))).toBe("recorded");
    await env.DB.prepare("UPDATE player_rating_snapshots SET deviation = 50, eligible = 1 WHERE result_id = ? AND account_id = ?")
      .bind("r-19", a.id).run();
    const rows = await store.listLeaderboard(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ displayName: "Alice", eligible: true, sessionsPlayed: 20, rubberSessions: 20, duplicateSessions: 0 });
  });

  it("returns an empty leaderboard before rated sessions", async () => {
    expect(await new PlayerRatingStore(env.DB).listLeaderboard()).toEqual([]);
  });
});
