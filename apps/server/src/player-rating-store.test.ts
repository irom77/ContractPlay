import { env } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import authMigration from "../migrations/0001_auth.sql?raw";
import migration from "../migrations/0012_human_player_ratings.sql?raw";
import publicIdsMigration from "../migrations/0013_public_player_rating_ids.sql?raw";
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
  await env.DB.exec(publicIdsMigration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
});

beforeEach(async () => {
  await env.DB.batch(["player_rating_snapshots", "player_rating_results", "player_rating_write_lock", "account_player_identities", "sessions", "account_public_player_ids", "accounts"]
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
    expect(Object.keys(rows[0]!).sort()).toEqual(["publicId", "displayName", "duplicateSessions", "eligible", "rating", "rubberSessions", "sessionsPlayed", "deviation"].sort());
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

  it("does not return a history for a valid public key without rating snapshots", async () => {
    const unrated = await auth.getOrCreateAccount("unrated@example.test", "Unrated", 1);
    const publicId = await env.DB.prepare("SELECT public_id AS publicId FROM account_public_player_ids WHERE account_id = ?")
      .bind(unrated.id).first<{ publicId: string }>();
    expect(await new PlayerRatingStore(env.DB).getPlayerHistory(publicId!.publicId)).toBeUndefined();
  });

  it("excludes a participant who played on both sides from the opponent list", async () => {
    const carol = await auth.getOrCreateAccount("carol@example.test", "Carol", 1);
    const store = new PlayerRatingStore(env.DB);
    expect(await store.recordResult([
      { playerId: a.primaryPlayerId, sessionId: "conflicted-opponent", format: "rubber", side: "NS", outcome: 1, completedAt: 100 },
      { playerId: b.primaryPlayerId, sessionId: "conflicted-opponent", format: "rubber", side: "NS", outcome: 1, completedAt: 100 },
      { playerId: b.primaryPlayerId, sessionId: "conflicted-opponent", format: "rubber", side: "EW", outcome: 0, completedAt: 100 },
      { playerId: carol.primaryPlayerId, sessionId: "conflicted-opponent", format: "rubber", side: "EW", outcome: 0, completedAt: 100 }
    ])).toBe("recorded");
    const alice = (await store.listLeaderboard()).find(row => row.displayName === "Alice")!;
    expect((await store.getPlayerHistory(alice.publicId))?.entries[0]?.opponents).toEqual(["Carol"]);
  });

  it("loads a hundred-entry history even when each session has new opponents", async () => {
    const opponents = Array.from({ length: 102 }, (_, index) => ({
      id: `history-opponent-${index}`, email: `history-opponent-${index}@example.test`,
      name: `Opponent ${index}`, playerId: `history-player-${index}`
    }));
    for (let start = 0; start < opponents.length; start += 50) {
      await env.DB.batch(opponents.slice(start, start + 50).map(opponent => env.DB.prepare(`INSERT INTO accounts
        (id, email, display_name, primary_player_id, created_at) VALUES (?, ?, ?, ?, 1)`)
        .bind(opponent.id, opponent.email, opponent.name, opponent.playerId)));
    }
    for (let index = 0; index < 34; index++) {
      const sessionId = `wide-history-${index}`;
      const evidence = [
        { playerId: a.id, sessionId, format: "rubber", side: "NS", outcome: 1, completedAt: index + 1 },
        ...opponents.slice(index * 3, index * 3 + 3).map(opponent => ({ playerId: opponent.id, sessionId, format: "rubber", side: "EW", outcome: 0, completedAt: index + 1 }))
      ];
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO player_rating_results (session_id, format, completed_at, algorithm_version, evidence_json, writer_token)
          VALUES (?, 'rubber', ?, 'glicko-2-v1', ?, ?)`)
          .bind(sessionId, index + 1, JSON.stringify(evidence), `wide-history-token-${index}`),
        env.DB.prepare(`INSERT INTO player_rating_snapshots
          (result_id, account_id, position, rating, deviation, volatility, sessions_played, rubber_sessions, duplicate_sessions, eligible, algorithm_version, rated_at)
          VALUES (?, ?, 1, ?, 350, 0.06, ?, ?, 0, 0, 'glicko-2-v1', ?)`)
          .bind(sessionId, a.id, 1500 + index, index + 1, index + 1, index + 1)
      ]);
    }
    const alice = (await new PlayerRatingStore(env.DB).listLeaderboard()).find(row => row.displayName === "Alice")!;
    const history = await new PlayerRatingStore(env.DB).getPlayerHistory(alice.publicId);
    expect(history?.entries).toHaveLength(34);
    expect(history?.entries[33]?.opponents).toHaveLength(3);
  });

  it("returns opaque-keyed chronological rating history without private identifiers", async () => {
    const store = new PlayerRatingStore(env.DB);
    await store.recordResult(session("first", a.primaryPlayerId, b.primaryPlayerId, 100));
    await store.recordResult(session("second", b.primaryPlayerId, a.primaryPlayerId, 200));
    const alice = (await store.listLeaderboard()).find(row => row.displayName === "Alice")!;
    const history = await store.getPlayerHistory(alice.publicId);
    expect(history?.entries).toHaveLength(2);
    expect(history?.entries[0]).toMatchObject({ format: "rubber", completedAt: 100, outcome: "win", opponents: ["Bob"], beforeRating: 1500, beforeDeviation: 350 });
    expect(history?.entries[1]).toMatchObject({ format: "rubber", completedAt: 200, outcome: "loss", opponents: ["Bob"], beforeRating: history!.entries[0]!.afterRating });
    expect(JSON.stringify(history)).not.toMatch(/accountId|playerId|sessionId|email|private-session/i);
    expect(await store.getPlayerHistory("unknown-public-key")).toBeUndefined();
  });
});

it("keeps the individual assistance weight in history when an earlier result arrives late", async () => {
  const store = new PlayerRatingStore(env.DB);
  const [north, east] = session("weighted", a.primaryPlayerId, b.primaryPlayerId, 200);
  await store.recordResult([{ ...north!, weight: .75 }, east!]);
  await store.recordResult(session("earlier", a.primaryPlayerId, b.primaryPlayerId));
  const rows = await store.listLeaderboard();
  const alice = rows.find(row => row.displayName === "Alice")!;
  const history = await store.getPlayerHistory(alice.publicId);
  expect(history?.entries[1]).toMatchObject({ weight: .75, afterRating: alice.rating });
  expect(history?.entries[0]?.weight).toBeUndefined();
});

it("shows the weight actually applied to a win or a loss", async () => {
  const store = new PlayerRatingStore(env.DB);
  const auto = { weight: .5, lossWeight: 1 };
  const [north, east] = session("autoplay", a.primaryPlayerId, b.primaryPlayerId);
  await store.recordResult([{ ...north!, ...auto }, { ...east!, ...auto }]);
  const rows = await store.listLeaderboard();
  const entry = async (name: string) => (await store.getPlayerHistory(rows.find(row => row.displayName === name)!.publicId))!.entries[0]!;
  expect((await entry("Alice")).weight).toBe(.5);
  const loss = await entry("Bob");
  expect(loss.weight).toBeUndefined();
  expect(loss).not.toHaveProperty("lossWeight");
});
