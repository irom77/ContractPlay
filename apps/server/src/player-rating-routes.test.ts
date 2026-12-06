import { env } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import authMigration from "../migrations/0001_auth.sql?raw";
import migration from "../migrations/0012_human_player_ratings.sql?raw";
import publicIdsMigration from "../migrations/0013_public_player_rating_ids.sql?raw";
import { AuthStore } from "./auth-store.js";
import worker from "./index.js";

const origin = "https://bridge.example";
const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`${origin}${path}`, {
  ...init, headers: { Origin: origin, ...init.headers }
}), { ...env, AUTH_PUBLIC_ORIGIN: origin } as Env);

beforeAll(async () => {
  await env.DB.exec(authMigration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
  await env.DB.exec(migration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
  await env.DB.exec(publicIdsMigration.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
});
beforeEach(async () => {
  await env.DB.batch(["player_rating_snapshots", "player_rating_results", "player_rating_write_lock", "account_player_identities", "sessions", "account_public_player_ids", "accounts"]
    .map(table => env.DB.prepare(`DELETE FROM ${table}`)));
});

describe("human leaderboard route", () => {
  it("returns an empty, no-store public leaderboard", async () => {
    const response = await call("/api/players/leaderboard");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ ratings: [] });
  });

  it("rejects cross-origin requests, unsupported methods, and unbounded limits", async () => {
    expect((await call("/api/players/leaderboard", { headers: { Origin: "https://elsewhere.example" } })).status).toBe(403);
    expect((await call("/api/players/leaderboard", { method: "POST" })).status).toBe(405);
    expect((await call("/api/players/leaderboard?limit=101")).status).toBe(400);
    expect((await call("/api/players/leaderboard?limit=1&limit=2")).status).toBe(400);
    expect((await call("/api/players/leaderboard?limit=100")).status).toBe(200);
  });

  it("keeps the public projection free of private account and result identifiers", async () => {
    const auth = new AuthStore(env.DB);
    const alice = await auth.getOrCreateAccount("route@example.test", "Route Player", 1);
    const storeModule = await import("./player-rating-store.js");
    const opponent = await auth.getOrCreateAccount("opponent@example.test", "Opponent", 1);
    await new storeModule.PlayerRatingStore(env.DB).recordResult([
      { playerId: alice.primaryPlayerId, sessionId: "private-session", format: "rubber", side: "NS", outcome: 1, completedAt: 10 },
      { playerId: opponent.primaryPlayerId, sessionId: "private-session", format: "rubber", side: "EW", outcome: 0, completedAt: 10 }
    ]);
    const response = await call("/api/players/leaderboard");
    const body = await response.json<{ ratings: Record<string, unknown>[] }>();
    expect(body.ratings).toHaveLength(2);
    expect(JSON.stringify(body)).not.toMatch(/accountId|playerId|sessionId|email/i);
    expect(Object.keys(body.ratings[0]!).sort()).toEqual(["publicId", "displayName", "duplicateSessions", "eligible", "rating", "rubberSessions", "sessionsPlayed", "deviation"].sort());
  });

  it("returns rating history by opaque public key without private identifiers", async () => {
    const auth = new AuthStore(env.DB);
    const alice = await auth.getOrCreateAccount("alice-history@example.test", "Alice", 1);
    const bob = await auth.getOrCreateAccount("bob-history@example.test", "Bob", 1);
    const { PlayerRatingStore } = await import("./player-rating-store.js");
    const store = new PlayerRatingStore(env.DB);
    await store.recordResult([
      { playerId: alice.primaryPlayerId, sessionId: "history-session", format: "rubber", side: "NS", outcome: 1, completedAt: 10 },
      { playerId: bob.primaryPlayerId, sessionId: "history-session", format: "rubber", side: "EW", outcome: 0, completedAt: 10 }
    ]);
    const publicId = (await store.listLeaderboard()).find(row => row.displayName === "Alice")!.publicId;
    const response = await call(`/api/players/${publicId}/history`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ history: { displayName: "Alice", entries: [{ outcome: "win", opponents: ["Bob"] }] } });
    expect(JSON.stringify(body)).not.toMatch(/accountId|playerId|sessionId|email/i);
    expect((await call("/api/players/unknown/history")).status).toBe(404);
    const unrated = await auth.getOrCreateAccount("unrated-history@example.test", "Unrated", 1);
    const unratedPublicId = await env.DB.prepare("SELECT public_id AS publicId FROM account_public_player_ids WHERE account_id = ?")
      .bind(unrated.id).first<{ publicId: string }>();
    expect((await call(`/api/players/${unratedPublicId!.publicId}/history`)).status).toBe(404);
    expect((await call(`/api/players/${publicId}/history`, { method: "POST" })).status).toBe(405);
    expect((await call(`/api/players/${publicId}/history`, { headers: { Origin: "https://elsewhere.example" } })).status).toBe(403);
  });
});
