import { abortAllDurableObjects, env, evictDurableObject, runInDurableObject } from "cloudflare:test";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { PROTOCOL_VERSION } from "@contractplay/protocol";
import type { ServerMessage, TableView } from "@contractplay/protocol";
import { createTable, type TableState } from "@contractplay/table";
import migration from "../migrations/0001_auth.sql?raw";
import archiveMigration from "../migrations/0003_deal_archive.sql?raw";
import replayRotationMigration from "../migrations/0008_replay_rotation.sql?raw";
import worker from "./index.js";
import { AuthStore } from "./auth-store.js";
import playerRatingMigration from "../migrations/0012_human_player_ratings.sql?raw";
import publicPlayerIdsMigration from "../migrations/0013_public_player_rating_ids.sql?raw";
import { PlayerRatingStore } from "./player-rating-store.js";
import { DealArchive } from "./deal-archive.js";
import { applyAction, createDeck, createGameState, deal } from "@contractplay/core";
import type { GameAction, GameState } from "@contractplay/core";

const origin = "https://bridge.example";
const config = { ...env, AUTH_PUBLIC_ORIGIN: origin };
const store = new AuthStore(env.DB);
const secretA = "a".repeat(43);
const secretB = "b".repeat(43);
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, "0")).join("");
const stored = (id: string) => runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (_instance, state) => state.storage.get<TableState>("state"));

const sql = (text: string) => text.replace(/--[^\n]*/g, "").replace(/\n/g, " ");
beforeAll(async () => {
  await env.DB.exec(migration.replace(/\n/g, " "));
  await env.DB.exec(sql(archiveMigration));
  await env.DB.exec(sql(replayRotationMigration));
  await env.DB.exec(sql(playerRatingMigration));
  await env.DB.exec(sql(publicPlayerIdsMigration));
});
// Stop tables still playing bot turns or alarms, so none of their work outlives the file's environment.
afterAll(() => abortAllDurableObjects());
beforeEach(async () => {
  await env.DB.batch(["player_rating_snapshots", "player_rating_results", "deal_results", "archived_deals", "sessions", "account_player_identities", "accounts"].map((name) => env.DB.prepare(`DELETE FROM ${name}`)));
});

const scoredRubberHand = (handId: string, side: "NS" | "EW" = "NS", invalidated = false) => ({
  handId, below: { NS: side === "NS" ? 100 : 0, EW: side === "EW" ? 100 : 0 }, above: { NS: 0, EW: 0 }, ...(invalidated ? { invalidated: true } : {})
});

function finishedRubberState(id: string, participants: readonly { player: string; side: "NS" | "EW" }[], invalidated = false, reviewOpen = false): TableState {
  const players = participants.slice(0, 4);
  const hands = invalidated
    ? [scoredRubberHand("hand-1"), scoredRubberHand("hand-2", "EW", true), scoredRubberHand("hand-3")]
    : [scoredRubberHand("hand-1"), scoredRubberHand("hand-2")];
  return { ...createTable({ id, name: "Ratings", style: "SAYC", scoring: "rubber", listed: false, at: 1 }), handNumber: hands.length,
    turnSince: 200, rubberTracking: true, rubberParticipants: players,
    rubber: { hands, activeHandId: `hand-${hands.length}` },
    ...(reviewOpen ? { game: { phase: "complete" } as GameState, handParticipants: players.map(({ player }) => player),
      invalidation: { participants: players.map(({ player }) => player), votes: [], invalidated: false } } : {}),
    seats: { north: { kind: "human", player: players[0]!.player, name: "N", since: 1 }, east: { kind: "human", player: players[1]!.player, name: "E", since: 1 },
      south: { kind: "human", player: players[2]!.player, name: "S", since: 1 }, west: { kind: "human", player: players[3]!.player, name: "W", since: 1 } } };
}

async function table(listed = false): Promise<string> {
  const response = await worker.fetch(new Request(`${origin}/api/tables`, {
    method: "POST", headers: { "CF-Connecting-IP": crypto.randomUUID() },
    body: JSON.stringify({ name: "Account seats", style: "SAYC", listed })
  }), config);
  expect(response.status).toBe(201);
  return (await response.json<{ id: string }>()).id;
}

async function account(linked: string[] = []) {
  const email = `${crypto.randomUUID()}@example.com`;
  let account = await store.getOrCreateAccount(email, "Account name", Date.now(), linked[0]);
  for (const player of linked.slice(1)) account = await store.getOrCreateAccount(email, "Account name", Date.now(), player);
  const credential = "s".repeat(43);
  const sessionHash = await hash(credential);
  await env.DB.prepare("INSERT OR REPLACE INTO sessions (session_hash, account_id, expires_at) VALUES (?, ?, ?)")
    .bind(sessionHash, account.id, Date.now() + 60_000).run();
  return { account, sessionHash, cookie: `__Host-contractplay_session=${credential}` };
}

async function socket(id: string, headers: Record<string, string> = {}, query = "") {
  const response = await worker.fetch(new Request(`${origin}/api/tables/${id}/ws${query}`, {
    headers: { Upgrade: "websocket", Origin: origin, "CF-Connecting-IP": crypto.randomUUID(), ...headers }
  }), config);
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  ws.accept();
  onTestFinished(() => { if (ws.readyState === WebSocket.OPEN) ws.close(); });
  const messages: ServerMessage[] = [];
  let notify: (() => void) | undefined;
  ws.addEventListener("message", (event) => { messages.push(JSON.parse(event.data as string)); notify?.(); });
  const next = async (): Promise<ServerMessage> => {
    if (!messages.length) await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no server message")), 1000);
      notify = () => { clearTimeout(timer); resolve(); };
    });
    return messages.shift()!;
  };
  const view = async (): Promise<TableView> => {
    const message = await next();
    expect(message.type).toBe("view");
    if (message.type !== "view") throw new Error(`Expected view: ${JSON.stringify(message)}`);
    return message.view;
  };
  return { ws, next, view, send: (data: Record<string, unknown>) => ws.send(JSON.stringify(data)) };
}

async function seatGuest(id: string, secret: string, seat: "north" | "east") {
  const client = await socket(id);
  client.send({ type: "hello", version: PROTOCOL_VERSION, secret, name: "Guest name" });
  await client.view();
  client.send({ type: "sit", seat });
  expect((await client.view()).yourSeat).toBe(seat);
  return client;
}

const accountHello = { type: "hello", version: PROTOCOL_VERSION, name: "Untrusted name" };

async function makeBenchmark(id: string, listed = true, boardSource: "generated" | "imported" = "generated") {
  const stub = env.TABLES.get(env.TABLES.idFromName(id));
  const previous = (await stored(id))!;
  const profiles = Object.fromEntries(["north", "east", "south", "west"].map((seat) => [seat, { profileId: `bot-${seat}`, version: "v1" }]));
  await runInDurableObject(stub, (_instance, context) => context.storage.put("state", {
    ...previous, listed, benchmark: { jobId: "observer-test", tableIndex: 0, engineVersion: "contractplay-bots-v2", boardSource, profiles }
  }));
  await evictDurableObject(stub);
  return previous;
}

describe("human rubber rating capture", () => {
  it("records one authenticated individual result from the winning rubber before the table advances", async () => {
    const id = await table();
    const seated = await Promise.all(Array.from({ length: 3 }, () => account()));
    const participants = [...seated.map(({ account: player }, index) => ({ player: player.primaryPlayerId, side: index % 2 === 0 ? "NS" as const : "EW" as const })),
      { player: "anonymous-guest", side: "EW" as const }];
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance, storage) => {
      const fixture = finishedRubberState(id, participants);
      (instance as unknown as { state: TableState | null }).state = fixture;
      return storage.storage.put("state", fixture);
    });
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as {
      dispatch(event: unknown): Promise<unknown>
    }).dispatch({ type: "message", player: participants[0]!.player, message: { type: "deal" }, at: 201 }));
    expect(await env.DB.prepare("SELECT session_id AS id FROM player_rating_results").all()).toMatchObject({ results: [{ id: `${id}:rubber:hand-2` }] });
    expect(await new PlayerRatingStore(env.DB).listLeaderboard()).toHaveLength(3);
  });

  it("keeps the invalidation window open after an early next-deal confirmation", async () => {
    const id = await table();
    const now = Date.now();
    const seated = await Promise.all(Array.from({ length: 4 }, () => account()));
    const participants = seated.map(({ account: player }, index) => ({ player: player.primaryPlayerId, side: index % 2 === 0 ? "NS" as const : "EW" as const }));
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance, storage) => {
      const fixture = { ...finishedRubberState(id, participants, false, true), turnSince: now, lastHumanAt: now };
      (instance as unknown as { state: TableState | null }).state = fixture;
      return storage.storage.put("state", fixture);
    });
    const dispatch = (player: string, message: unknown) => runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance =>
      (instance as unknown as { dispatch(event: unknown): Promise<unknown> }).dispatch({ type: "message", player, message, at: now + 1 }));
    await dispatch(participants[0]!.player, { type: "deal" });
    expect((await stored(id))?.nextHandReady).toEqual([participants[0]!.player]);
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_results").first()).toEqual({ count: 0 });
    for (const participant of participants) await dispatch(participant.player, { type: "invalidateHand" });
    expect((await stored(id))?.rubber?.hands.some(hand => hand.invalidated)).toBe(true);
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_results").first()).toEqual({ count: 0 });
  });

  it("excludes a winning rubber containing any invalidated hand", async () => {
    const id = await table();
    const seated = await Promise.all(Array.from({ length: 4 }, () => account()));
    const participants = seated.map(({ account: player }, index) => ({ player: player.primaryPlayerId, side: index % 2 === 0 ? "NS" as const : "EW" as const }));
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance, storage) => {
      const fixture = finishedRubberState(id, participants, true);
      (instance as unknown as { state: TableState | null }).state = fixture;
      return storage.storage.put("state", fixture);
    });
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as { dispatch(event: unknown): Promise<unknown> })
      .dispatch({ type: "message", player: participants[0]!.player, message: { type: "deal" }, at: 201 }));
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_results").first()).toEqual({ count: 0 });
  });

  it("omits a player recorded on both sides while rating the remaining opponents", async () => {
    const id = await table();
    const seated = await Promise.all(Array.from({ length: 3 }, () => account()));
    const [a, b, c] = seated.map(({ account: player }) => player.primaryPlayerId);
    const participants = [{ player: a!, side: "NS" as const }, { player: b!, side: "NS" as const },
      { player: c!, side: "EW" as const }, { player: a!, side: "EW" as const }];
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance, storage) => {
      const fixture = finishedRubberState(id, participants);
      (instance as unknown as { state: TableState | null }).state = fixture;
      return storage.storage.put("state", fixture);
    });
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as { dispatch(event: unknown): Promise<unknown> })
      .dispatch({ type: "message", player: a!, message: { type: "deal" }, at: 201 }));
    expect((await new PlayerRatingStore(env.DB).listLeaderboard()).map(({ displayName }) => displayName)).toHaveLength(2);
  });

  it("keeps multiple pending rubbers through admin deletion and retries each after D1 recovers", async () => {
    const id = await table();
    const seated = await Promise.all(Array.from({ length: 4 }, () => account()));
    const participants = seated.map(({ account: player }, index) => ({ player: player.primaryPlayerId, side: index % 2 === 0 ? "NS" as const : "EW" as const }));
    const fixture = { ...finishedRubberState(id, participants), turnSince: Date.now(), lastHumanAt: Date.now() };
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance, storage) => {
      (instance as unknown as { state: TableState | null }).state = fixture;
      return storage.storage.put("state", fixture);
    });
    await env.DB.exec("CREATE TRIGGER fail_player_rating_insert BEFORE INSERT ON player_rating_results BEGIN SELECT RAISE(FAIL, 'temporary failure'); END");
    try {
      await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as { dispatch(event: unknown): Promise<unknown> })
        .dispatch({ type: "message", player: participants[0]!.player, message: { type: "deal" }, at: Date.now() }));
      const nextRubber = { ...finishedRubberState(id, participants), handNumber: 4,
        turnSince: Date.now(), lastHumanAt: Date.now(), rubber: { hands: [scoredRubberHand("hand-3"), scoredRubberHand("hand-4")], activeHandId: "hand-4" } };
      await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance, storage) => {
        (instance as unknown as { state: TableState | null }).state = nextRubber;
        return storage.storage.put("state", nextRubber);
      });
      await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as { dispatch(event: unknown): Promise<unknown> })
        .dispatch({ type: "message", player: participants[0]!.player, message: { type: "deal" }, at: Date.now() }));
    } finally {
      await env.DB.exec("DROP TRIGGER fail_player_rating_insert");
    }
    expect(await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (_instance, storage) => storage.storage.get(`pendingPlayerRatingResult:${id}:rubber:hand-2`))).toBeTruthy();
    expect(await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (_instance, storage) => storage.storage.get(`pendingPlayerRatingResult:${id}:rubber:hand-4`))).toBeTruthy();
    expect(await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as { deleteAdmin(): Promise<boolean> }).deleteAdmin())).toBe(true);
    expect(await stored(id)).toBeUndefined();
    await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), instance => (instance as unknown as { alarm(): Promise<void> }).alarm());
    expect(await env.DB.prepare("SELECT count(*) AS count FROM player_rating_results").first()).toEqual({ count: 2 });
    expect(await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (_instance, storage) => storage.storage.get(`pendingPlayerRatingResult:${id}:rubber:hand-2`))).toBeUndefined();
    expect(await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (_instance, storage) => storage.storage.get(`pendingPlayerRatingResult:${id}:rubber:hand-4`))).toBeUndefined();
  });
});

describe("benchmark observers", () => {
  it("admits a listed benchmark observer as a read-only socket without player presence", async () => {
    const id = await table(true);
    const before = await makeBenchmark(id);
    const signedIn = await account();
    const observer = await socket(id, { Cookie: signedIn.cookie });
    observer.send({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" });
    const initial = await observer.view();
    expect(initial).toMatchObject({ observer: true, benchmark: true, canDeal: false });
    expect(initial).not.toHaveProperty("yourSeat");
    expect(initial).not.toHaveProperty("host");
    expect(await stored(id)).toEqual(before && { ...before, listed: true, benchmark: expect.any(Object) });

    for (const message of [{ type: "sit", seat: "north" }, { type: "deal" }, { type: "leave" }, { type: "autoPlay" }]) {
      observer.send(message);
      const refused = await observer.next();
      expect(refused).toMatchObject({ type: "refused", reason: "not-allowed" });
      expect(await stored(id)).toEqual({ ...before, listed: true, benchmark: expect.any(Object) });
    }
    observer.send({ type: "refresh" });
    expect(await observer.view()).toMatchObject({ observer: true, canDeal: false });
    observer.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await stored(id))?.connections).toEqual(before?.connections);
    const reconnected = await socket(id, { Cookie: signedIn.cookie });
    reconnected.send({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" });
    expect(await reconnected.view()).toMatchObject({ observer: true, benchmark: true });
    expect((await stored(id))?.connections).toEqual(before?.connections);
  });

  it("refuses a signed-in observer at an imported-board benchmark table, even if listed", async () => {
    const id = await table(true);
    await makeBenchmark(id, true, "imported");
    const before = await stored(id);
    const signedIn = await account();
    const observer = await socket(id, { Cookie: signedIn.cookie });
    observer.send({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" });
    expect(await observer.next()).toEqual({ type: "gone" });
    expect(await stored(id)).toEqual(before);
  });

  it("rejects observer hello for an ordinary or unlisted table without changing table state", async () => {
    const ordinary = await table(true);
    const before = await stored(ordinary);
    const denied = await socket(ordinary);
    denied.send({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" });
    expect(await denied.next()).toEqual({ type: "gone" });
    expect(await stored(ordinary)).toEqual(before);

    const unlisted = await table(false);
    const unlistedBefore = await makeBenchmark(unlisted, false);
    const hidden = await socket(unlisted);
    hidden.send({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Observer" });
    expect(await hidden.next()).toEqual({ type: "gone" });
    expect((await stored(unlisted))?.connections).toEqual(unlistedBefore?.connections);
  });

  it("requires an authenticated account before accepting observer hello", async () => {
    const id = await table(true);
    await makeBenchmark(id);
    const anonymous = await socket(id);
    anonymous.send({ type: "hello", version: PROTOCOL_VERSION, observer: true, name: "Anonymous" });
    const refused = await anonymous.next();
    expect(refused).toMatchObject({ type: "refused", reason: "not-allowed" });
    expect(refused).not.toHaveProperty("view");
  });
});

describe("authenticated table identities", () => {
  it("rejects a reconnect captured for A after the session changes to B or disappears", async () => {
    const id = await table();
    const first = await account();
    const initial = await socket(id, { Cookie: first.cookie });
    initial.send({ ...accountHello, expectedPlayerId: first.account.primaryPlayerId });
    await initial.view();
    const second = await account();
    const before = await stored(id);
    for (const headers of [{ Cookie: second.cookie }, {}]) {
      const reconnect = await socket(id, headers);
      reconnect.send({ ...accountHello, expectedPlayerId: first.account.primaryPlayerId });
      expect(await reconnect.next()).toEqual({ type: "account-changed" });
      expect(await stored(id)).toEqual(before);
    }
    const missingExpectation = await socket(id, { Cookie: second.cookie });
    missingExpectation.send(accountHello);
    expect(await missingExpectation.next()).toEqual({ type: "account-changed" });
    expect(await stored(id)).toEqual(before);
  });
  it("reloads the previous protocol before accepting an account identity", async () => {
    const id = await table();
    const auth = await account();
    const client = await socket(id, { Cookie: auth.cookie });
    client.send({ ...accountHello, version: PROTOCOL_VERSION - 1 });
    expect(await client.next()).toEqual({ type: "reload" });
    expect((await stored(id))?.connections).toEqual({});
  });

  it("uses a new account's random stable primary player ID and verified name", async () => {
    const id = await table();
    const auth = await account();
    const client = await socket(id, { Cookie: auth.cookie });
    client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
    expect((await client.view()).yourSeat).toBeUndefined();
    client.send({ type: "sit", seat: "north" });
    expect((await client.view()).seats.north).toMatchObject({ kind: "human", name: "Account name" });
    expect((await stored(id))?.seats.north).toMatchObject({ player: auth.account.primaryPlayerId });
  });

  it("recovers the uniquely seated linked guest across devices and hibernation", async () => {
    const id = await table();
    const guest = await seatGuest(id, secretB, "east");
    const guestPlayer = await hash(secretB);
    const auth = await account([await hash(secretA), guestPlayer]);
    const client = await socket(id, { Cookie: auth.cookie });
    client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
    const view = await client.view();
    expect(view.yourSeat).toBe("east");
    expect(view.seats.east).toMatchObject({ away: false });
    expect((await stored(id))?.connections[guestPlayer]).toBe(2);
    expect((await stored(id))?.connections[auth.account.primaryPlayerId]).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain(auth.account.id);
    expect(JSON.stringify(view)).not.toContain(auth.account.email);
    await evictDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), { webSockets: "hibernate" });
    client.send({ type: "refresh" });
    expect((await client.view()).yourSeat).toBe("east");
    guest.ws.close();
    client.ws.close();
    for (let i = 0; i < 50 && (await stored(id))?.connections[guestPlayer]; i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await stored(id))?.connections[guestPlayer]).toBeUndefined();
    const reconnected = await socket(id, { Cookie: auth.cookie });
    reconnected.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
    expect((await reconnected.view()).yourSeat).toBe("east");
    expect((await stored(id))?.connections[guestPlayer]).toBe(1);
  });

  it("uses the primary identity when none of the linked identities is seated", async () => {
    const id = await table();
    const auth = await account([await hash(secretA), await hash(secretB)]);
    const client = await socket(id, { Cookie: auth.cookie });
    client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
    await client.view();
    expect((await stored(id))?.connections).toEqual({ [auth.account.primaryPlayerId]: 1 });
  });

  it("rejects multiple linked seats without taking control of either seat", async () => {
    const id = await table();
    await seatGuest(id, secretA, "north");
    await seatGuest(id, secretB, "east");
    const auth = await account([await hash(secretA), await hash(secretB)]);
    const before = await stored(id);
    const client = await socket(id, { Cookie: auth.cookie });
    client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
    expect(await client.next()).toEqual({ type: "identity-conflict" });
    expect(await stored(id)).toEqual(before);
  });

  it("ignores a guest secret in an authenticated hello", async () => {
    const id = await table();
    await seatGuest(id, secretB, "east");
    const auth = await account();
    const client = await socket(id, { Cookie: auth.cookie });
    client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId, secret: secretB });
    expect((await client.view()).yourSeat).toBeUndefined();
    expect((await stored(id))?.connections[auth.account.primaryPlayerId]).toBe(1);
  });

  it("strips forged public account headers and ignores account IDs in the URL", async () => {
    const id = await table();
    const auth = await account();
    const client = await socket(id, { "X-ContractPlay-Account": JSON.stringify({ id: auth.account.id, primaryPlayerId: auth.account.primaryPlayerId, displayName: "Account name" }) }, `?accountId=${auth.account.id}&playerId=${auth.account.primaryPlayerId}`);
    client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
    expect(await client.next()).toEqual({ type: "account-changed" });
    const guest = await socket(id);
    guest.send({ ...accountHello, secret: secretA });
    await guest.view();
    expect((await stored(id))?.connections).toEqual({ [await hash(secretA)]: 1 });
  });

  it("does not authenticate revoked or expired session cookies", async () => {
    for (const revoked of [true, false]) {
      const id = await table();
      const auth = await account();
      if (revoked) await store.revokeSession(auth.sessionHash, Date.now());
      else await env.DB.prepare("UPDATE sessions SET expires_at = 0 WHERE session_hash = ?").bind(auth.sessionHash).run();
      const client = await socket(id, { Cookie: auth.cookie });
      client.send({ ...accountHello, expectedPlayerId: auth.account.primaryPlayerId });
      expect(await client.next()).toEqual({ type: "account-changed" });
      expect((await stored(id))?.connections).toEqual({});
    }
  });

  it("rejects cross-origin cookie upgrades", async () => {
    const id = await table();
    const auth = await account();
    const response = await worker.fetch(new Request(`${origin}/api/tables/${id}/ws`, {
      headers: { Upgrade: "websocket", Cookie: auth.cookie, Origin: "https://evil.example" }
    }), config);
    expect(response.status).toBe(403);
  });
});

describe("deal replays at online tables", () => {
  const passedOut = (dealer: "north" | "east" | "south" | "west"): GameAction[] => {
    const order = ["north", "east", "south", "west"] as const;
    const start = order.indexOf(dealer);
    return [0, 1, 2, 3].map((n) => ({ type: "bid", seat: order[(start + n) % 4]!, bid: "pass" }));
  };
  /** The stored results; the table writes them just after it broadcasts a finished hand, so wait for `count` of them. */
  const results = async (count = 0) => {
    for (let n = 0; n < 100; n++) {
      const rows = (await env.DB.prepare("SELECT deal_id, source FROM deal_results").all()).results;
      if (rows.length >= count) return rows;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("results not written");
  };

  async function seatedFour(id: string) {
    const clients: Array<{ seat: "north" | "east" | "south" | "west"; client: Awaited<ReturnType<typeof socket>> }> = [];
    // Closing four seated sockets sets off lobby and alarm work in the table; let it finish before the test environment goes.
    onTestFinished(async () => {
      for (const { client } of clients) if (client.ws.readyState === WebSocket.OPEN) client.ws.close();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    for (const [index, seat] of (["north", "east", "south", "west"] as const).entries()) {
      const client = await socket(id);
      client.send({ type: "hello", version: PROTOCOL_VERSION, secret: `${index}`.repeat(43), name: `Player ${seat}` });
      await client.view();
      client.send({ type: "sit", seat });
      await client.view();
      clients.push({ seat, client });
    }
    return clients;
  }
  const state = (id: string) => stored(id) as Promise<TableState>;
  const waitFor = async (id: string, done: (s: TableState) => boolean) => {
    for (let n = 0; n < 100; n++) { const s = await state(id); if (done(s)) return s; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error("state not reached");
  };
  /** After a hand: East, South and West confirm they are ready, so North's deal then deals the next hand. */
  async function othersReady(id: string, clients: Awaited<ReturnType<typeof seatedFour>>) {
    for (const { client } of clients.slice(1)) client.send({ type: "deal" });
    await waitFor(id, (s) => (s.nextHandReady?.length ?? 0) === 3);
  }
  /** Deals a hand and has everyone pass it out; resolves with the finished state. */
  async function playPassedOut(id: string, clients: Awaited<ReturnType<typeof seatedFour>>) {
    const before = await state(id);
    if (before.game) await othersReady(id, clients);
    clients[0]!.client.send({ type: "deal" });
    let current = await waitFor(id, (s) => s.handNumber === before.handNumber + 1);
    const dealt = current;
    for (let n = 0; n < 4; n++) {
      const game = current.game!;
      const actor = clients.find((c) => c.seat === game.currentActor)!;
      actor.client.send({ type: "act", handNumber: current.handNumber, revision: current.revision, action: { type: "bid", seat: actor.seat, bid: "pass" } });
      const revision = current.revision;
      current = await waitFor(id, (s) => s.revision > revision);
    }
    expect(current.game!.phase).toBe("passed-out");
    return { dealt, finished: current };
  }

  it("records a finished online hand once, with its source", async () => {
    const id = await table();
    const clients = await seatedFour(id);
    const { finished } = await playPassedOut(id, clients);
    expect(await results(1)).toEqual([{ deal_id: expect.any(String), source: "online" }]);
    expect(finished.replay).toBeUndefined();
  });

  it("deals the fourth hand from an eligible archived deal and records its result against it", async () => {
    const seeded = deal(createDeck().reverse());
    const dealId = await new DealArchive(env.DB).record({ deal: seeded, dealer: "east", vulnerability: "None", actions: passedOut("east"), source: "online", playedAt: 0 });
    const id = await table();
    const clients = await seatedFour(id);
    const first = await playPassedOut(id, clients);
    expect(first.dealt.replay).toBeUndefined();
    expect(first.dealt.game!.initialDeal).not.toEqual(seeded);
    expect((await playPassedOut(id, clients)).dealt.replay).toBeUndefined();
    expect((await playPassedOut(id, clients)).dealt.replay).toBeUndefined();
    const fourth = await playPassedOut(id, clients);
    expect(fourth.dealt.replay?.dealId).toBe(dealId);
    expect(fourth.dealt.game!.initialDeal).toEqual(seeded);
    expect(fourth.dealt.game!.dealer).toBe("east");
    const views: TableView[] = [];
    try { for (;;) views.push(await clients[0]!.client.view()); } catch { /* drained */ }
    expect(views.at(-1)!.replay).toMatchObject({ firstPlayedAt: 0, rescored: expect.any(Boolean) });
    expect((await results(5)).filter((row) => row.deal_id === dealId)).toHaveLength(2);
  });

  it("uses the fixed one-in-four cadence regardless of client preferences", async () => {
    const seeded = deal(createDeck().reverse());
    const dealId = await new DealArchive(env.DB).record({ deal: seeded, dealer: "east", vulnerability: "None", actions: passedOut("east"), source: "online", playedAt: 0 });
    const id = await table();
    const clients = await seatedFour(id);
    await playPassedOut(id, clients);
    const second = await playPassedOut(id, clients);
    expect(second.dealt.replay).toBeUndefined();
    const third = await playPassedOut(id, clients);
    expect(third.dealt.replay).toBeUndefined();
    const fourth = await playPassedOut(id, clients);
    expect(fourth.dealt.replay?.dealId).toBe(dealId);
  });

  it("deals and finishes hands normally when the archive tables are missing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(async () => { warn.mockRestore(); await env.DB.exec(sql(archiveMigration)); await env.DB.exec(sql(replayRotationMigration)); });
    await env.DB.exec("DROP TABLE deal_results; DROP TABLE archived_deals;");
    const id = await table();
    const clients = await seatedFour(id);
    expect((await playPassedOut(id, clients)).finished.game!.phase).toBe("passed-out");
    const second = await playPassedOut(id, clients);
    expect(second.dealt.replay).toBeUndefined();
    expect(second.finished.game!.phase).toBe("passed-out");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("deal archive"), expect.anything());
  });

  it("never reads or writes the archive at a duplicate session table", async () => {
    const pick = vi.spyOn(DealArchive.prototype, "pickReplay");
    onTestFinished(() => { pick.mockRestore(); });
    await new DealArchive(env.DB).record({ deal: deal(createDeck().reverse()), dealer: "north", vulnerability: "None", actions: passedOut("north"), source: "solo", playedAt: 0 });
    const created = await worker.fetch(new Request(`${origin}/api/sessions`, {
      method: "POST", headers: { "CF-Connecting-IP": crypto.randomUUID(), "content-type": "application/json" },
      body: JSON.stringify({ name: "Club", style: "SAYC", tableCount: 2, boardCount: 2, scoring: "matchpoints", listed: false })
    }), config);
    expect(created.status).toBe(201);
    const { tableIds } = await created.json<{ tableIds: string[] }>();
    const id = tableIds[0]!;
    const clients = await seatedFour(id);
    const { finished } = await playPassedOut(id, clients);
    expect(finished.sessionId).toBeDefined();
    expect(pick).not.toHaveBeenCalled();
    expect(await results(1)).toEqual([{ deal_id: expect.any(String), source: "solo" }]);
  });

  it("neither queries nor stores anything when a refused deal would have been a replay", async () => {
    const id = await table();
    const clients = await seatedFour(id);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    const pick = vi.spyOn(DealArchive.prototype, "pickReplay");
    onTestFinished(() => { pick.mockRestore(); });
    const spectator = await socket(id);
    spectator.send({ type: "hello", version: PROTOCOL_VERSION, secret: "9".repeat(43), name: "Watcher" });
    await spectator.view();
    const before = await state(id);
    spectator.send({ type: "deal" });
    expect((await spectator.next()).type).toBe("refused");
    expect(pick).not.toHaveBeenCalled();
    const after = await state(id);
    expect(after.revision).toBe(before.revision);
    expect(after.replayBoard).toBeUndefined();
  });

  it("only picks a replay for the confirmation that deals, not for one that waits for other players", async () => {
    await new DealArchive(env.DB).record({ deal: deal(createDeck().reverse()), dealer: "east", vulnerability: "None", actions: passedOut("east"), source: "online", playedAt: 0 });
    const id = await table();
    const clients = await seatedFour(id);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    const pick = vi.spyOn(DealArchive.prototype, "pickReplay");
    onTestFinished(() => { pick.mockRestore(); });
    await othersReady(id, clients);
    expect(pick).not.toHaveBeenCalled();
    expect((await state(id)).handNumber).toBe(3);
    clients[0]!.client.send({ type: "deal" });
    const settled = await waitFor(id, (s) => s.handNumber === 4);
    expect(pick).toHaveBeenCalledTimes(1);
    expect(settled.replay).toBeDefined();
    expect("nextHandReady" in settled).toBe(false);
  });

  it("judges a deal again when the table changed while its replay was being picked", async () => {
    await new DealArchive(env.DB).record({ deal: deal(createDeck().reverse()), dealer: "east", vulnerability: "None", actions: passedOut("east"), source: "online", playedAt: 0 });
    const id = await table();
    const clients = await seatedFour(id);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    const real = DealArchive.prototype.pickReplay;
    const tableObject = await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance) => instance as unknown as { dispatch(event: unknown): Promise<unknown> });
    const west = (await state(id)).seats.west;
    if (west.kind !== "human") throw new Error("west should be seated");
    let calls = 0;
    const pick = vi.spyOn(DealArchive.prototype, "pickReplay").mockImplementation(async function (this: DealArchive, ...args) {
      calls += 1;
      const found = await real.apply(this, args);
      // another message lands while the pick is pending (production lets it in at the D1 await): West leaves
      await tableObject.dispatch({ type: "message", player: west.player, message: { type: "leave" }, at: Date.now() });
      return found;
    });
    onTestFinished(() => { pick.mockRestore(); });
    await othersReady(id, clients);
    clients[0]!.client.send({ type: "deal" });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(calls).toBe(1);
    const settled = await state(id);
    // the deal was judged against the table as it now is (a seat empty), so it is refused and nothing stale is stored
    expect(settled.handNumber).toBe(3);
    expect(settled.seats.west.kind).toBe("empty");
    expect(settled.replayBoard).toBeUndefined();
  });

  it("deals a fresh hand after bounded retries when the table keeps changing during the replay pick", async () => {
    await new DealArchive(env.DB).record({ deal: deal(createDeck().reverse()), dealer: "east", vulnerability: "None", actions: passedOut("east"), source: "online", playedAt: 0 });
    const id = await table();
    const clients = await seatedFour(id);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    const tableObject = await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance) => instance as unknown as { dispatch(event: unknown): Promise<unknown> });
    const west = (await state(id)).seats.west;
    if (west.kind !== "human") throw new Error("west should be seated");
    let calls = 0;
    const pick = vi.spyOn(DealArchive.prototype, "pickReplay").mockImplementation(async () => {
      calls += 1;
      // every pick lets a state change land (connect replaces the state without touching the seats)
      await tableObject.dispatch({ type: "connect", player: west.player, name: west.name, at: Date.now() });
      return undefined;
    });
    onTestFinished(() => { pick.mockRestore(); });
    await othersReady(id, clients);
    clients[0]!.client.send({ type: "deal" });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(calls).toBe(3);
    const settled = await state(id);
    expect(settled.handNumber).toBe(4);
    expect(settled.replayBoard).toBeUndefined();
  });

  it("keeps a disconnect that lands while a replay is being picked", async () => {
    await new DealArchive(env.DB).record({ deal: deal(createDeck().reverse()), dealer: "east", vulnerability: "None", actions: passedOut("east"), source: "online", playedAt: 0 });
    const id = await table();
    const clients = await seatedFour(id);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    await playPassedOut(id, clients);
    const real = DealArchive.prototype.pickReplay;
    const tableObject = await runInDurableObject(env.TABLES.get(env.TABLES.idFromName(id)), (instance) => instance as unknown as { dispatch(event: unknown): Promise<unknown> });
    const west = (await state(id)).seats.west;
    if (west.kind !== "human") throw new Error("west should be seated");
    const pick = vi.spyOn(DealArchive.prototype, "pickReplay").mockImplementation(async function (this: DealArchive, ...args) {
      const found = await real.apply(this, args);
      // a disconnect changes the state without bumping its revision
      await tableObject.dispatch({ type: "disconnect", player: west.player, at: Date.now() });
      return found;
    });
    onTestFinished(() => { pick.mockRestore(); });
    await othersReady(id, clients);
    const before = await state(id);
    clients[0]!.client.send({ type: "deal" });
    const settled = await waitFor(id, (s) => s.handNumber === 4);
    expect(settled.replay).toBeDefined();
    expect(settled.connections[west.player]).not.toEqual(before.connections[west.player]);
  });
});

describe("renaming a table from the lobby", () => {
  const listFor = async (cookie?: string) => {
    const response = await worker.fetch(new Request(`${origin}/api/tables`, { headers: cookie ? { Cookie: cookie } : {} }), config);
    expect(response.status).toBe(200);
    return response.json<(Record<string, unknown> & { id: string; name: string })[]>();
  };
  const rename = (id: string, body: unknown, cookie?: string) => worker.fetch(new Request(`${origin}/api/tables/${id}/name`, {
    method: "POST", headers: { Origin: origin, "content-type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body)
  }), config);
  async function hostedTable() {
    const id = await table(true);
    const host = await account();
    const client = await socket(id, { Cookie: host.cookie });
    client.send({ ...accountHello, expectedPlayerId: host.account.primaryPlayerId });
    await client.view();
    client.send({ type: "sit", seat: "north" });
    await client.view();
    return { id, host, client };
  }

  it("marks only the tables the signed-in caller hosts, without publishing the host", async () => {
    const { id, host } = await hostedTable();
    expect((await listFor(host.cookie)).find((entry) => entry.id === id)?.youHost).toBe(true);
    // The helper's accounts share one session credential: this cookie now signs in the other account.
    const other = await account();
    expect((await listFor(other.cookie)).find((entry) => entry.id === id)?.youHost).toBeUndefined();
    const anonymous = (await listFor()).find((entry) => entry.id === id)!;
    expect(anonymous.youHost).toBeUndefined();
    expect(JSON.stringify(anonymous)).not.toContain(host.account.primaryPlayerId);
  });

  it("marks a table hosted through a linked guest identity", async () => {
    const id = await table(true);
    await seatGuest(id, secretA, "north");
    const linked = await account([await hash(secretA)]);
    expect((await listFor(linked.cookie)).find((entry) => entry.id === id)?.youHost).toBe(true);
    const response = await rename(id, { name: "Guest's table" }, linked.cookie);
    expect(response.status).toBe(200);
    expect((await stored(id))?.name).toBe("Guest's table");
  });

  it("lets the host rename it, updating the table and the lobby", async () => {
    const { id, host, client } = await hostedTable();
    const response = await rename(id.toLowerCase(), { name: "  Thursday   club " }, host.cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "Thursday club" });
    expect((await client.view()).name).toBe("Thursday club");
    expect((await stored(id))?.name).toBe("Thursday club");
    expect((await listFor()).find((entry) => entry.id === id)?.name).toBe("Thursday club");
  });

  it("refuses anyone but the host, a signed-out caller, a bad name, and an unknown table", async () => {
    const { id, host } = await hostedTable();
    expect((await rename(id, { name: "   " }, host.cookie)).status).toBe(400);
    expect((await rename(id, { name: "x".repeat(41) }, host.cookie)).status).toBe(400);
    expect((await rename("ZZZZZZ", { name: "Nowhere" }, host.cookie)).status).toBe(404);
    const get = await worker.fetch(new Request(`${origin}/api/tables/${id}/name`, { headers: { Cookie: host.cookie } }), config);
    expect(get.status).toBe(405);
    expect((await rename(id, { name: "Hijacked" })).status).toBe(401);
    // The helper's accounts share one session credential: this cookie now signs in the other account.
    const other = await account();
    expect((await rename(id, { name: "Hijacked" }, other.cookie)).status).toBe(403);
    expect((await stored(id))?.name).toBe("Account seats");
  });
});

it("persists a host limit change and shows it to a newly seated guest", async () => {
  const id = await table();
  const host = await seatGuest(id, secretA, "north");
  const before = (await stored(id))!;
  host.send({ type: "setRubberLimit", maxHands: 9, revision: before.revision, handNumber: before.handNumber });
  expect((await host.view()).maxHands).toBe(9);
  expect((await stored(id))?.rubber?.maxHands).toBe(9);
  const guest = await socket(id);
  guest.send({ type: "hello", version: PROTOCOL_VERSION, secret: secretB, name: "East" });
  await guest.view();
  guest.send({ type: "sit", seat: "east" });
  expect(await guest.view()).toMatchObject({ yourSeat: "east", maxHands: 9, rubber: { maxHands: 9 } });
  guest.ws.close();
  host.ws.close();
});

it("plays a finished hand again with its bots moving, leaving the hand and the archive alone", async () => {
  const id = await table();
  const north = await seatGuest(id, secretA, "north");
  // West deals and opened 1♣; all the tricks were claimed. The bots hold the other seats.
  let game = createGameState({ deal: deal(createDeck()), dealer: "west", vulnerability: "None" });
  for (const bid of ["1clubs", "pass", "pass", "pass"] as const) {
    const called = applyAction(game, { type: "bid", seat: game.currentActor, bid });
    if (!called.ok) throw new Error(called.error.message);
    game = called.state;
  }
  const claimed = applyAction(game, { type: "claim", seat: game.currentActor, tricks: 0 });
  if (!claimed.ok) throw new Error(claimed.error.message);
  const stub = env.TABLES.get(env.TABLES.idFromName(id));
  const seated = (await stored(id))!;
  const bot = { kind: "bot", skill: "beginner" } as const;
  const finished: TableState = { ...seated, handNumber: 1, game: claimed.state, seats: { ...seated.seats, east: bot, south: bot, west: bot } };
  await runInDurableObject(stub, (_instance, context) => context.storage.put("state", finished));
  await evictDurableObject(stub);

  north.send({ type: "playAgain" });
  const view = await north.view();
  expect(view).toMatchObject({ handInProgress: true, playAgain: { by: { seat: "north" } }, game: { phase: "auction", currentActor: "west" } });
  // West's bot calls by itself after its pause, on the replay only.
  const called = await vi.waitFor(async () => {
    const state = (await stored(id))!;
    expect(state.playAgain!.table.game!.auction).toHaveLength(1);
    return state;
  }, { timeout: 5000, interval: 50 });
  expect(called.game).toEqual(finished.game);
  expect(called.revision).toBe(finished.revision);
  north.send({ type: "stopPlayAgain" });
  await vi.waitFor(async () => expect((await stored(id))!.playAgain).toBeUndefined(), { timeout: 2000 });
  expect((await env.DB.prepare("SELECT deal_id FROM deal_results").all()).results).toEqual([]);
});
