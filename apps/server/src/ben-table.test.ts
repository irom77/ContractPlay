import { abortAllDurableObjects, env, evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { PROTOCOL_VERSION } from "@contractplay/protocol";
import type { ServerMessage, TableView } from "@contractplay/protocol";
import { BOT_PAUSE_MS, type TableState } from "@contractplay/table";
import { hash } from "./auth.js";
import { AuthStore } from "./auth-store.js";
import worker from "./index.js";

// @ts-expect-error Vite's glob import; this package has no Vite client types.
const migrations: Record<string, string> = import.meta.glob("../migrations/{0001,0002,0003,0007,0008,0012,0013,0016,0017}_*.sql", { query: "?raw", import: "default", eager: true });
const origin = "https://bridge.example";
// The table objects share this env object, so settings made on it reach them.
const config = env as Env;
const store = new AuthStore(env.DB);
const tableOf = (id: string) => env.TABLES.get(env.TABLES.idFromName(id));
const stored = (id: string) => runInDurableObject(tableOf(id), (_instance, state) => state.storage.get<TableState>("state"));

type Asked = { url: URL; init: RequestInit };
let asked: Asked[], answer: (request: Asked) => Response | Promise<Response>;

beforeAll(async () => {
  for (const name of Object.keys(migrations).sort()) await env.DB.exec(migrations[name]!.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
});
afterAll(() => abortAllDurableObjects());
beforeEach(async () => {
  asked = []; answer = () => Response.json({ bid: "7N" });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = { url: new URL(String(input)), init: init! };
    if (request.url.origin !== "https://ben.example") throw new Error(`unexpected request to ${request.url}`);
    asked.push(request);
    return answer(request);
  }));
  Object.assign(config, { AUTH_PUBLIC_ORIGIN: origin, BEN_API_URL: "https://ben.example", BEN_API_KEY: "ben-key" });
  await env.DB.batch(["auth_rate_limits", "sessions", "account_player_identities", "accounts"].map((name) => env.DB.prepare(`DELETE FROM ${name}`)));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); Object.assign(config, { BEN_API_URL: "", BEN_API_KEY: "" }); });

async function newTable(): Promise<string> {
  const response = await worker.fetch(new Request(`${origin}/api/tables`, { method: "POST", headers: { "CF-Connecting-IP": crypto.randomUUID() }, body: JSON.stringify({ name: "BEN", style: "SAYC", listed: false }) }), config);
  return (await response.json<{ id: string }>()).id;
}
async function join(id: string, seat: string, signedIn = true) {
  const headers: Record<string, string> = { Upgrade: "websocket", Origin: origin, "CF-Connecting-IP": crypto.randomUUID() };
  let hello: Record<string, unknown> = { secret: "g".repeat(43) };
  if (signedIn) {
    const account = await store.getOrCreateAccount(`${crypto.randomUUID()}@example.com`, "Ann Example", Date.now()), credential = crypto.randomUUID().replace(/-/g, "").padEnd(43, "s");
    await env.DB.prepare("INSERT INTO sessions (session_hash, account_id, expires_at) VALUES (?, ?, ?)").bind(await hash(credential), account.id, Date.now() + 86_400_000).run();
    headers.Cookie = `__Host-contractplay_session=${credential}`;
    hello = { expectedPlayerId: account.primaryPlayerId };
  }
  const ws = (await worker.fetch(new Request(`${origin}/api/tables/${id}/ws`, { headers }), config)).webSocket!;
  ws.accept();
  onTestFinished(() => { if (ws.readyState === WebSocket.OPEN) ws.close(); });
  const views: TableView[] = [], refusals: string[] = [];
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data as string) as ServerMessage;
    if (message.type === "view") views.push(message.view);
    else if (message.type === "refused") refusals.push(message.reason);
  });
  const send = (data: Record<string, unknown>) => ws.send(JSON.stringify(data));
  send({ type: "hello", version: PROTOCOL_VERSION, name: "Ann Example", ...hello });
  await vi.waitFor(() => expect(views.length).toBeGreaterThan(0));
  send({ type: "sit", seat });
  await vi.waitFor(() => expect(views.at(-1)!.yourSeat).toBe(seat));
  return { send, views, refusals };
}
/** A dealt hand with BEN at north, first to call, and built-in bots east and west unless `alsoBen` names them. The table's clock is only moved by the test. */
async function dealt(alsoBen: readonly string[] = []) {
  vi.useFakeTimers({ toFake: ["Date"] });
  // The runtime fires alarms by the real clock; an hour ahead, none comes due by itself.
  vi.setSystemTime(Date.now() + 3_600_000);
  const id = await newTable(), ann = await join(id, "south");
  ann.send({ type: "setBot", seat: "north", skill: "expert", ben: true });
  for (const seat of ["east", "west"]) ann.send({ type: "setBot", seat, skill: "beginner", ...(alsoBen.includes(seat) ? { ben: true } : {}) });
  await vi.waitFor(() => expect(ann.views.at(-1)!.canDeal).toBe(true));
  ann.send({ type: "deal" });
  await vi.waitFor(() => expect(ann.views.at(-1)!.game?.currentActor).toBe("north"));
  const botTurn = () => { vi.setSystemTime(Date.now() + BOT_PAUSE_MS); return runDurableObjectAlarm(tableOf(id)); };
  return { id, ann, botTurn, auction: async () => (await stored(id))?.game?.auction.map(({ seat, bid }) => `${seat} ${bid}`) };
}

describe("BEN at an online table", () => {
  it("makes BEN's call, telling BEN nothing about the players", async () => {
    const { ann, botTurn, auction } = await dealt();
    expect(ann.views.at(-1)!.seats.north).toEqual({ kind: "bot", skill: "expert", ben: true });
    await botTurn();
    expect(await auction()).toEqual(["north 7notrump"]);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.url.pathname).toBe("/bid");
    expect([...asked[0]!.url.searchParams.keys()].sort()).toEqual(["ctx", "dealer", "hand", "ourSystem", "seat", "theirSystem", "vul"]);
    expect(Object.fromEntries(new Headers(asked[0]!.init.headers))).toEqual({ "x-contractplay-key": "ben-key" });
    // East is a built-in bot.
    await botTurn();
    expect(await auction()).toHaveLength(2);
    expect(asked).toHaveLength(1);
  });

  it("carries on with the built-in bot when BEN fails, is over its limit, or is no longer set up", async () => {
    answer = () => new Response("down", { status: 500 });
    const failing = await dealt();
    await failing.botTurn();
    expect(await failing.auction()).toHaveLength(1);
    expect(asked).toHaveLength(1);
    vi.useRealTimers();
    const gone = await dealt();
    config.BEN_API_URL = "";
    await gone.botTurn();
    expect(await gone.auction()).toHaveLength(1);
    config.BEN_API_URL = "https://ben.example";
    vi.useRealTimers();
    const limited = await dealt();
    // The account's allowance, shared with solo, though it sits here under a linked id of its own.
    const owner = await stored(limited.id).then((state) => state!.seats.north.kind === "bot" ? state!.seats.north.ben!.owner : "");
    const account = (await env.DB.prepare("SELECT account_id AS id FROM account_player_identities WHERE player_id = ?").bind(owner).first<{ id: string }>())!.id;
    await env.DB.prepare("INSERT INTO auth_rate_limits (key_hash, attempts, expires_at, last_at) VALUES (?, 1500, ?, ?)").bind(await hash(`ben:${account}`), Date.now() + 3_600_000, Date.now()).run();
    await limited.botTurn();
    expect(await limited.auction()).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });

  it("is seated only by a signed-in player, where BEN is set up", async () => {
    const id = await newTable(), ann = await join(id, "south"), guest = await join(id, "north", false);
    guest.send({ type: "setBot", seat: "east", skill: "expert", ben: true });
    await vi.waitFor(() => expect(guest.refusals).toEqual(["not-allowed"]));
    config.BEN_API_URL = "";
    ann.send({ type: "setBot", seat: "east", skill: "expert", ben: true });
    await vi.waitFor(() => expect(ann.refusals).toEqual(["not-allowed"]));
    expect((await stored(id))!.seats.east.kind).toBe("empty");
  });

  it("lets go of BEN when the hand is abandoned while it thinks", async () => {
    answer = ({ init }) => new Promise((_resolve, reject) => { init.signal!.addEventListener("abort", () => reject(new Error("aborted"))); });
    const { id, ann, botTurn } = await dealt();
    const turn = botTurn();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    ann.send({ type: "cancelHand" });
    await vi.waitFor(() => expect(asked[0]!.init.signal!.aborted).toBe(true));
    await turn;
    const state = (await stored(id))!;
    expect(state.game).toBeUndefined();
    expect(state.seats.north).toMatchObject({ kind: "bot" });
  });

  it("keeps thinking when only a setting changes, and its call then counts", async () => {
    let calm = false;
    answer = async () => { while (!calm) await new Promise((resolve) => setTimeout(resolve, 5)); return Response.json({ bid: "7N" }); };
    const { id, ann, botTurn, auction } = await dealt();
    const turn = botTurn(), before = (await stored(id))!.revision;
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    ann.send({ type: "autoPlay" });
    await vi.waitFor(async () => expect((await stored(id))!.revision).toBeGreaterThan(before));
    expect(asked[0]!.init.signal!.aborted).toBe(false);
    calm = true;
    await turn;
    expect(await auction()).toEqual(["north 7notrump"]);
    expect(asked).toHaveLength(1);
  });

  it("goes on leaving a failing BEN alone after the table was put to sleep", async () => {
    answer = () => new Response("down", { status: 500 });
    const { id, ann, botTurn, auction } = await dealt(["east", "west"]);
    for (const requests of [1, 2]) {
      await botTurn();
      expect(asked).toHaveLength(requests);
      await evictDurableObject(tableOf(id));
    }
    // A call nobody can pass out, so the auction comes back to North.
    const { handNumber, revision } = (await stored(id))!;
    ann.send({ type: "act", handNumber, revision, action: { type: "bid", seat: "south", bid: "7notrump" } });
    await vi.waitFor(async () => expect(await auction()).toHaveLength(3));
    await botTurn();
    expect(await auction()).toHaveLength(4);
    expect(asked).toHaveLength(2);
    vi.setSystemTime(Date.now() + 60_000);
    await botTurn();
    expect(asked).toHaveLength(3);
  });

  it("survives the table being deleted while BEN thinks", async () => {
    let deleted = false;
    // Polled, as one Durable Object may not settle another's promise.
    answer = async () => { while (!deleted) await new Promise((resolve) => setTimeout(resolve, 5)); return Response.json({ bid: "7N" }); };
    const { id, botTurn } = await dealt();
    const turn = botTurn();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    await tableOf(id).fetch("https://table/_admin/delete", { method: "DELETE" });
    deleted = true;
    await turn;
    expect(await stored(id)).toBeUndefined();
  });
});
