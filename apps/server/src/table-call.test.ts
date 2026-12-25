import { abortAllDurableObjects, env, evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { PROTOCOL_VERSION } from "@contractplay/protocol";
import type { CallServerMessage, ServerMessage, TableView } from "@contractplay/protocol";
import type { TableState } from "@contractplay/table";
import { AuthStore } from "./auth-store.js";
import { CallUsageStore, GB, VOICE_BYTES_PER_MS, checkCallUsage, forecast, levelOf, monthOf, usedBytes } from "./call-usage.js";
import worker from "./index.js";
import { CALL_JOINS_PER_HOUR, SIGNALS_PER_WINDOW, WindowLimit } from "./table-call.js";

// @ts-expect-error Vite's glob import; this package has no Vite client types.
const migrations: Record<string, string> = import.meta.glob("../migrations/{0001,0002,0003,0007,0008,0012,0013,0016}_*.sql", { query: "?raw", import: "default", eager: true });
const origin = "https://bridge.example";
// The table objects share this env object, so settings made on it reach them.
const config = env as Env;
const store = new AuthStore(env.DB);
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, "0")).join("");
const tableOf = (id: string) => env.TABLES.get(env.TABLES.idFromName(id));

/** Usernames carry the test they belong to: sockets of an earlier test may still be closing. */
let run = 0, issued = 0, revoked: string[] = [], emails: { to: string; subject: string }[] = [];
let relay: () => Promise<Response>, analytics: () => Response, revokeStatus: number, cancelling: boolean;
const cloudflare = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.endsWith("/generate-ice-servers")) return relay();
  const cancel = /credentials\/([^/]+)\/revoke$/.exec(url);
  if (cancel) {
    const [test, username] = decodeURIComponent(cancel[1]!).split(":");
    if (test === String(run)) revoked.push(username!);
    while (cancelling) await new Promise((resolve) => setTimeout(resolve, 5));
    return new Response(null, { status: revokeStatus }); }
  if (url.endsWith("/graphql")) return analytics();
  if (url === "https://api.resend.com/emails") { emails.push(JSON.parse(init!.body as string)); return Response.json({}); }
  throw new Error(`unexpected request to ${url}`);
};
const password = async () => { issued += 1; return Response.json({ iceServers: [{ urls: ["stun:stun.example"] }, { urls: ["turn:turn.example"], username: `${run}:user-${issued}`, credential: "secret" }] }, { status: 201 }); };

beforeAll(async () => {
  for (const name of Object.keys(migrations).sort()) {
    await env.DB.exec(migrations[name]!.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
  }
});
afterAll(() => abortAllDurableObjects());
beforeEach(async () => {
  run += 1; issued = 0; revoked = []; emails = []; relay = password; revokeStatus = 204; cancelling = false;
  analytics = () => Response.json({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [] }] } }, errors: null });
  vi.stubGlobal("fetch", vi.fn(cloudflare));
  Object.assign(config, { AUTH_PUBLIC_ORIGIN: origin, TURN_KEY_ID: "key", TURN_KEY_API_TOKEN: "token", CALLS_FOR: "", AUTH_EMAIL_PROVIDER: "resend", RESEND_API_KEY: "mail", REALTIME_ACCOUNT_ID: "account", REALTIME_ANALYTICS_TOKEN: "read", BENCHMARK_ADMIN_ACCOUNT_IDS: "" });
  await env.DB.batch(["active_calls", "call_usage", "auth_rate_limits", "blocked_emails", "sessions", "account_admins", "account_player_identities", "accounts"].map((name) => env.DB.prepare(`DELETE FROM ${name}`)));
  await env.DB.prepare("UPDATE call_settings SET limit_gb = 1000, paused = 0").run();
  await new CallUsageStore(env.DB).setMeasured(0, Date.now());
});
afterEach(() => vi.unstubAllGlobals());

async function newTable(): Promise<string> {
  const response = await worker.fetch(new Request(`${origin}/api/tables`, { method: "POST", headers: { "CF-Connecting-IP": crypto.randomUUID() }, body: JSON.stringify({ name: "Voice", style: "SAYC", listed: false }) }), config);
  return (await response.json<{ id: string }>()).id;
}

async function newAccount(name: string) {
  const account = await store.getOrCreateAccount(`${crypto.randomUUID()}@example.com`, name, Date.now());
  const credential = crypto.randomUUID().replace(/-/g, "").padEnd(43, "s");
  await env.DB.prepare("INSERT INTO sessions (session_hash, account_id, expires_at) VALUES (?, ?, ?)").bind(await hash(credential), account.id, Date.now() + 60_000).run();
  return { account, cookie: `__Host-contractplay_session=${credential}` };
}
type Player = Awaited<ReturnType<typeof newAccount>>;

async function connect(id: string, player?: Player) {
  const response = await worker.fetch(new Request(`${origin}/api/tables/${id}/ws`, { headers: { Upgrade: "websocket", Origin: origin, "CF-Connecting-IP": crypto.randomUUID(), ...(player ? { Cookie: player.cookie } : {}) } }), config);
  const ws = response.webSocket!;
  ws.accept();
  onTestFinished(() => { if (ws.readyState === WebSocket.OPEN) ws.close(); });
  const calls: CallServerMessage[] = [], views: TableView[] = [], refusals: ServerMessage[] = [];
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data as string) as ServerMessage;
    if (message.type === "view") views.push(message.view);
    else if (message.type === "refused") refusals.push(message);
    else if (message.type.startsWith("call")) calls.push(message as CallServerMessage);
  });
  const send = (data: Record<string, unknown>) => ws.send(JSON.stringify(data));
  send(player ? { type: "hello", version: PROTOCOL_VERSION, name: "x", expectedPlayerId: player.account.primaryPlayerId } : { type: "hello", version: PROTOCOL_VERSION, name: "Guest", secret: "g".repeat(43) });
  await vi.waitFor(() => expect(views.length).toBeGreaterThan(0));
  const last = <T extends CallServerMessage["type"]>(type: T) => calls.filter((m) => m.type === type).at(-1) as Extract<CallServerMessage, { type: T }> | undefined;
  return { ws, send, calls, views, refusals, last, you: () => last("callRoster")?.you,
    names: () => last("callRoster")?.people.map(({ name }) => name) };
}
type Client = Awaited<ReturnType<typeof connect>>;

async function seat(id: string, name: string, at: string, player?: Player) {
  const who = player ?? await newAccount(name);
  const client = await connect(id, who);
  client.send({ type: "sit", seat: at });
  await vi.waitFor(() => expect(client.views.at(-1)?.yourSeat).toBe(at));
  return { ...client, player: who };
}
const secretOf = (letter: string) => letter.repeat(32);
async function join(client: Client, letter: string, mic = true) {
  client.send({ type: "callJoin", callId: secretOf(letter), mic });
  await vi.waitFor(() => expect(client.you()).toBeDefined());
}
/** Lets anything already on its way arrive, before checking that something did not. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

async function pair() {
  const id = await newTable();
  const ann = await seat(id, "Ann", "north"), bob = await seat(id, "Bob", "south");
  await join(ann, "a"); await join(bob, "b");
  await vi.waitFor(() => expect(ann.names()).toEqual(["Ann", "Bob"]));
  return { id, ann, bob };
}

describe("joining a table call", () => {
  it("lets seated players join, tells everyone who is in it, and gives each a relay password", async () => {
    const { ann, bob } = await pair();
    expect(bob.last("callRoster")).toMatchObject({ people: [{ seat: "north", name: "Ann", mic: true }, { seat: "south", name: "Bob", mic: true }] });
    expect(ann.you()).not.toBe(bob.you());
    expect(ann.last("callIce")).toMatchObject({ iceServers: [{ urls: ["turn:turn.example"], username: `${run}:user-1`, credential: "secret" }] });
    expect(JSON.stringify(bob.calls)).not.toContain(secretOf("a"));
    ann.send({ type: "callState", mic: false });
    await vi.waitFor(() => expect(bob.last("callRoster")?.people[0]?.mic).toBe(false));
  });

  it("offers no call to guests, or anywhere without a relay key", async () => {
    const id = await newTable();
    const guest = await connect(id);
    guest.send({ type: "sit", seat: "east" });
    guest.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(guest.last("callRefused")?.reason).toBe("not-allowed"));
    expect(guest.last("callRoster")).toBeUndefined();
    config.TURN_KEY_API_TOKEN = "";
    const ann = await seat(id, "Ann", "north");
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(ann.last("callRefused")?.reason).toBe("not-allowed"));
    expect(ann.last("callRoster")).toBeUndefined();
    expect(issued).toBe(0);
  });

  it.each([{ CALLS_FOR: "admins" }, { REALTIME_ANALYTICS_TOKEN: "" }])("is for admins only with %j", async (setting) => {
    Object.assign(config, setting);
    const id = await newTable(), admin = await newAccount("Admin");
    config.BENCHMARK_ADMIN_ACCOUNT_IDS = admin.account.id;
    const ann = await seat(id, "Ann", "north"), boss = await seat(id, "Admin", "south", admin);
    expect(ann.last("callRoster")).toBeUndefined();
    expect(boss.last("callRoster")).toEqual({ type: "callRoster", people: [] });
  });

  it("is for admins only until Cloudflare's count has been read, and again once it has failed for a day", async () => {
    const id = await newTable(), ann = await newAccount("Ann");
    const offered = async () => { const client = await connect(id, ann); await settle(); client.ws.close(); return client.last("callRoster") !== undefined; };
    await env.DB.prepare("DELETE FROM call_usage").run();
    analytics = () => new Response(null, { status: 403 });
    await checkCallUsage(config, Date.now(), true);
    expect(await offered()).toBe(false);
    analytics = () => Response.json({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [] }] } }, errors: null });
    await checkCallUsage(config, Date.now(), true);
    expect(await offered()).toBe(true);
    const read = (hoursAgo: number) => env.DB.prepare("UPDATE call_usage SET measured_at = ?").bind(Date.now() - hoursAgo * 60 * 60_000).run();
    await read(23);
    expect(await offered()).toBe(true);
    await read(25);
    expect(await offered()).toBe(false);
  });

  it("refuses someone without a seat, and passes no signals outside the table's call", async () => {
    const { id, ann } = await pair();
    const visitor = await connect(id, await newAccount("Visitor"));
    visitor.send({ type: "callJoin", callId: secretOf("c"), mic: true });
    await vi.waitFor(() => expect(visitor.last("callRefused")?.reason).toBe("not-allowed"));
    visitor.send({ type: "callSignal", to: ann.you(), data: { restart: true } });
    const other = await pair();
    other.ann.send({ type: "callSignal", to: ann.you(), data: { restart: true } });
    await settle();
    expect(ann.last("callSignal")).toBeUndefined();
  });

  it("passes signals between members, naming the true sender, and limits how many", async () => {
    const { ann, bob } = await pair();
    const sdp = "a".repeat(9000);
    ann.send({ type: "callSignal", to: bob.you(), from: "someone", data: { link: "abcd1234", description: { type: "offer", sdp, round: 1 } } });
    await vi.waitFor(() => expect(bob.last("callSignal")).toEqual({ type: "callSignal", from: ann.you(), data: { link: "abcd1234", description: { type: "offer", sdp, round: 1 } } }));
    for (let i = 0; i < SIGNALS_PER_WINDOW + 20; i++) ann.send({ type: "callSignal", to: bob.you(), data: { restart: true } });
    await vi.waitFor(() => expect(bob.calls.filter((m) => m.type === "callSignal")).toHaveLength(SIGNALS_PER_WINDOW), { timeout: 5000 });
    await settle();
    expect(bob.calls.filter((m) => m.type === "callSignal")).toHaveLength(SIGNALS_PER_WINDOW);
  });

  it("keeps the usual message limit for sockets outside the call", async () => {
    const id = await newTable(), ann = await seat(id, "Ann", "north");
    const closed = new Promise<number>((resolve) => ann.ws.addEventListener("close", (event) => resolve(event.code)));
    ann.send({ type: "callSignal", to: "0".repeat(16), data: { link: "abcd1234", description: { type: "offer", sdp: "a".repeat(9000), round: 1 } } });
    expect(await closed).toBe(1009);
  });

  it("moves a player to their newest device, and never lets another player take their place", async () => {
    const { id, ann, bob } = await pair();
    const tablet = await connect(id, ann.player);
    await join(tablet, "d");
    await vi.waitFor(() => expect(ann.last("callEnded")?.reason).toBe("other-device"));
    expect(bob.names()).toEqual(["Ann", "Bob"]);
    // Bob sends Ann's own secret: his id still comes from his account.
    const before = tablet.you();
    bob.send({ type: "callLeave" });
    await vi.waitFor(() => expect(tablet.names()).toEqual(["Ann"]));
    bob.send({ type: "callJoin", callId: secretOf("d"), mic: true });
    await vi.waitFor(() => expect(tablet.names()).toEqual(["Ann", "Bob"]));
    expect(bob.you()).not.toBe(before);
    expect(tablet.you()).toBe(before);
  });

  it("gives a returning page the same id and a new password, and cancels the old one", async () => {
    const { id, ann, bob } = await pair();
    const before = ann.you();
    ann.ws.close();
    await vi.waitFor(() => expect(bob.names()).toEqual(["Bob"]));
    expect(bob.last("callRoster")?.left).toBeUndefined();
    const back = await connect(id, ann.player);
    await join(back, "a");
    expect(back.you()).toBe(before);
    await vi.waitFor(() => expect(revoked).toEqual(["user-1"]));
  });

  it("does not add a player who left while Cloudflare was answering, and cancels that password", async () => {
    const id = await newTable(), ann = await seat(id, "Ann", "north");
    let answer = false;
    relay = async () => { while (!answer) await new Promise((resolve) => setTimeout(resolve, 5)); return password(); };
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await settle();
    ann.send({ type: "leave" });
    await vi.waitFor(() => expect(ann.last("callEnded")?.reason).toBe("left-seat"));
    answer = true;
    await vi.waitFor(() => expect(revoked).toEqual(["user-1"]));
    expect(ann.names()).toEqual([]);
  });

  it("lets a player leave, and join again, while Cloudflare is still answering", async () => {
    const { ann, bob } = await pair();
    // Polled: one table object may not settle a promise another is waiting for.
    const answers: { ready: boolean }[] = [];
    relay = async () => { const answer = { ready: false }; answers.push(answer); while (!answer.ready) await new Promise((resolve) => setTimeout(resolve, 5)); return password(); };
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    ann.send({ type: "callLeave" });
    await vi.waitFor(() => expect(revoked).toEqual(["user-1"]));
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: false });
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    // The answer to the join that was left behind counts for nothing.
    answers[0]!.ready = true;
    await vi.waitFor(() => expect(revoked).toEqual(["user-1", "user-3"]));
    expect(bob.names()).toEqual(["Bob"]);
    answers[1]!.ready = true;
    await vi.waitFor(() => expect(bob.last("callRoster")?.people).toMatchObject([{ name: "Ann", mic: false }, { name: "Bob" }]));
    expect(ann.last("callIce")?.iceServers[0]?.username).toBe(`${run}:user-4`);
    await settle();
    expect(revoked).toEqual(["user-1", "user-3"]);
  });

  it("says so when Cloudflare gives no password, and lets the player try again", async () => {
    const id = await newTable(), ann = await seat(id, "Ann", "north");
    relay = async () => new Response("no", { status: 500 });
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(ann.last("callRefused")?.reason).toBe("unavailable"));
    relay = password;
    await join(ann, "a");
  });

  it("limits how often one account joins", async () => {
    const id = await newTable(), ann = await seat(id, "Ann", "north");
    await env.DB.prepare("INSERT INTO auth_rate_limits (key_hash, attempts, expires_at, last_at) VALUES (?, ?, ?, 0)").bind(await hash(`call:${ann.player.account.id}`), CALL_JOINS_PER_HOUR, Date.now() + 60_000).run();
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(ann.last("callRefused")?.reason).toBe("too-many"));
  });
});

describe("during a call", () => {
  it("removes a player who leaves the call or their seat, and cancels their password", async () => {
    const { ann, bob } = await pair();
    const annId = ann.you();
    ann.send({ type: "callLeave" });
    await vi.waitFor(() => expect(bob.last("callRoster")).toMatchObject({ left: [annId], people: [{ name: "Bob" }] }));
    expect(ann.you()).toBeUndefined();
    bob.send({ type: "leave" });
    await vi.waitFor(() => expect(bob.last("callEnded")?.reason).toBe("left-seat"));
    await vi.waitFor(() => expect(revoked.sort()).toEqual(["user-1", "user-2"]));
  });

  it("changes neither the stored table nor its revision", async () => {
    const id = await newTable(), ann = await seat(id, "Ann", "north"), bob = await seat(id, "Bob", "south");
    const stored = () => runInDurableObject(tableOf(id), (_table, state) => state.storage.get<TableState>("state"));
    const before = await stored(), views = ann.views.length;
    await join(ann, "a"); await join(bob, "b");
    ann.send({ type: "callState", mic: false });
    ann.send({ type: "callSignal", to: bob.you(), data: { restart: true } });
    ann.send({ type: "callLeave" });
    await vi.waitFor(() => expect(bob.names()).toEqual(["Bob"]));
    expect(await stored()).toEqual(before);
    expect(ann.views).toHaveLength(views);
    expect([...ann.refusals, ...bob.refusals]).toEqual([]);
  });

  it("survives hibernation", async () => {
    const { id, ann, bob } = await pair();
    await evictDurableObject(tableOf(id), { webSockets: "hibernate" });
    ann.send({ type: "callSignal", to: bob.you(), data: { restart: true } });
    await vi.waitFor(() => expect(bob.last("callSignal")?.from).toBe(ann.you()));
    expect(ann.names()).toEqual(["Ann", "Bob"]);
  });

  it("renews a password only after a while, and keeps the member when Cloudflare is briefly unavailable", async () => {
    const { ann } = await pair();
    ann.send({ type: "callRefresh" });
    await settle();
    expect(issued).toBe(2);
    const now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now + 46 * 60_000);
    relay = async () => new Response(null, { status: 500 });
    ann.send({ type: "callRefresh" });
    await settle();
    relay = password;
    ann.send({ type: "callRefresh" });
    await vi.waitFor(() => expect(ann.last("callIce")?.iceServers[0]?.username).toBe(`${run}:user-3`));
    vi.mocked(Date.now).mockRestore();
    expect(ann.names()).toEqual(["Ann", "Bob"]);
    expect(revoked).toEqual([]);
  });

  it("keeps trying to cancel a password, even after the table is gone", async () => {
    const { id, ann } = await pair();
    revokeStatus = 500;
    ann.send({ type: "callLeave" });
    await vi.waitFor(() => expect(revoked).toEqual(["user-1"]));
    await tableOf(id).fetch("https://table/_admin/delete", { method: "DELETE" });
    await vi.waitFor(() => expect(revoked).toContain("user-2"));
    await settle();
    const left = () => runInDurableObject(tableOf(id), async (_table, state) => ({ keys: (await state.storage.list({ prefix: "relay:" })).size, alarm: await state.storage.getAlarm() }));
    expect(await left()).toMatchObject({ keys: 2, alarm: expect.any(Number) });
    revokeStatus = 204; revoked = [];
    const later = Date.now() + 61_000;
    vi.spyOn(Date, "now").mockImplementation(() => later);
    onTestFinished(() => { vi.mocked(Date.now).mockRestore(); });
    expect(await runDurableObjectAlarm(tableOf(id))).toBe(true);
    await vi.waitFor(async () => expect(await left()).toEqual({ keys: 0, alarm: null }));
    expect(revoked.sort()).toEqual(["user-1", "user-2"]);
  });

  it("never holds up the game's alarm while cancelling a password, and tries only once a minute", async () => {
    const { id, ann } = await pair();
    revokeStatus = 500;
    ann.send({ type: "callLeave" });
    await vi.waitFor(() => expect(revoked).toEqual(["user-1"]));
    await settle();
    cancelling = true;
    onTestFinished(() => { cancelling = false; });
    const later = Date.now() + 61_000;
    vi.spyOn(Date, "now").mockImplementation(() => later);
    onTestFinished(() => { vi.mocked(Date.now).mockRestore(); });
    const alarm = () => runInDurableObject(tableOf(id), async (table) => Promise.race([table.alarm().then(() => "done"), new Promise((resolve) => setTimeout(() => resolve("held up"), 500))]));
    expect(await alarm()).toBe("done");
    expect(await alarm()).toBe("done");
    await vi.waitFor(() => expect(revoked).toEqual(["user-1", "user-1"]));
    await settle();
    expect(revoked).toEqual(["user-1", "user-1"]);
  });

  it("gives no further password to a player who has been blocked", async () => {
    const { ann, bob } = await pair();
    await store.blockEmail(ann.player.account.email, Date.now());
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(ann.last("callRefused")?.reason).toBe("not-allowed"));
    await vi.waitFor(() => expect(bob.names()).toEqual(["Bob"]));
  });

  it("ends for everyone when an admin removes the table", async () => {
    const { id, ann, bob } = await pair();
    expect((await tableOf(id).fetch("https://table/_admin/delete", { method: "DELETE" })).status).toBe(204);
    await vi.waitFor(() => expect(revoked).toHaveLength(2));
    expect(ann.last("callEnded") && bob.last("callEnded")).toBeTruthy();
    expect(await new CallUsageStore(env.DB).activeTables()).toEqual([]);
  });
});

describe("call traffic and its cap", () => {
  const usage = new CallUsageStore(env.DB);
  const now = Date.UTC(2026, 11, 16, 12);
  const set = (gb: number, at = now) => env.DB.prepare("INSERT INTO call_usage (month, estimated_bytes) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET estimated_bytes = excluded.estimated_bytes").bind(monthOf(at), gb * GB).run();
  const oneAdmin = async () => { const admin = await newAccount("Admin"); config.BENCHMARK_ADMIN_ACCOUNT_IDS = admin.account.id; return admin; };

  it("works out levels, the higher count and a forecast", () => {
    expect([0, 699, 700, 899, 900, 949, 950, 979, 980, 5000].map((used) => levelOf(used, 1000))).toEqual([0, 0, 70, 70, 90, 90, 95, 95, 98, 98]);
    expect(usedBytes({ estimated: 50, measured: null, estimatedAtMeasure: 0 })).toBe(50);
    expect(usedBytes({ estimated: 50, measured: 80, estimatedAtMeasure: 40 })).toBe(90);
    expect(usedBytes({ estimated: 200, measured: 80, estimatedAtMeasure: 190 })).toBe(200);
    expect(forecast(155, now)).toBe(310);
    const limit = new WindowLimit(2, 100), key = {};
    expect([0, 1, 2, 100].map((at) => limit.allow(key, at))).toEqual([true, true, false, true]);
  });

  it("counts each voice received, once, however the counting is split", async () => {
    await usage.settle("T1", 3, now);
    await usage.settleAll(now + 1000);
    await usage.settle("T1", 2, now + 3000);
    await usage.settle("T1", 0, now + 4000);
    await usage.settle("T1", 0, now + 9000);
    expect((await usage.usage(now)).estimatedBytes).toBe((6 * 3000 + 2 * 1000) * VOICE_BYTES_PER_MS);
    expect(await usage.usage(now)).toMatchObject({ calls: 0, people: 0 });
    expect((await usage.usage(Date.UTC(2027, 0, 1))).estimatedBytes).toBe(0);
  });

  it("knows which tables have calls", async () => {
    const { id, ann, bob } = await pair();
    await vi.waitFor(async () => expect(await usage.usage(Date.now())).toMatchObject({ calls: 1, people: 2 }));
    ann.ws.close(); bob.send({ type: "callLeave" });
    await vi.waitFor(async () => expect(await usage.activeTables()).toEqual([]));
    expect(id).toBeTruthy();
  });

  it("refuses new joins at 95% but leaves calls running, then ends them at 98%", async () => {
    const at = Date.now();
    const { id, ann, bob } = await pair();
    const cat = await seat(id, "Cat", "east");
    await set(950, at);
    await checkCallUsage(config, at, true);
    cat.send({ type: "callJoin", callId: secretOf("c"), mic: true });
    await vi.waitFor(() => expect(cat.last("callRefused")?.reason).toBe("limit"));
    expect(ann.last("callEnded")).toBeUndefined();
    await set(980, at);
    await checkCallUsage(config, at);
    await vi.waitFor(() => expect([ann.last("callEnded")?.reason, bob.last("callEnded")?.reason]).toEqual(["limit", "limit"]));
    await vi.waitFor(() => expect(revoked.sort()).toEqual(["user-1", "user-2"]));
    expect(await usage.activeTables()).toEqual([]);
  });

  it("emails admins once per level and starts afresh next month", async () => {
    await oneAdmin(); await newAccount("Player");
    for (const gb of [600, 700, 750, 900, 950, 980, 990]) { await set(gb); await checkCallUsage(config, now, true); }
    expect(emails.map(({ subject }) => subject)).toEqual(["ContractPlay calls: 70% of the monthly limit used", "ContractPlay calls: 90% of the monthly limit used", "ContractPlay calls stopped: monthly limit reached"]);
    const next = Date.UTC(2027, 0, 2);
    await checkCallUsage(config, next, true);
    expect(emails).toHaveLength(3);
    await set(700, next); await checkCallUsage(config, next, true);
    expect(emails).toHaveLength(4);
  });

  it("tries the email again when none could be sent", async () => {
    await set(700);
    await checkCallUsage(config, now, true);
    await oneAdmin();
    await checkCallUsage(config, now, true);
    expect(emails).toHaveLength(1);
  });

  it("uses Cloudflare's count when higher, and carries on with the estimate when it fails", async () => {
    analytics = () => Response.json({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [{ sum: { egressBytes: 40 * GB } }] }] } }, errors: null });
    await set(10);
    await checkCallUsage(config, now, true);
    expect((await usage.usage(now)).usedBytes).toBe(40 * GB);
    analytics = () => Response.json({ data: null, errors: [{ message: "no" }] });
    await set(15);
    await checkCallUsage(config, now, true);
    expect(await usage.usage(now)).toMatchObject({ usedBytes: 45 * GB, measuredBytes: 40 * GB, measuredAt: now });
  });

  it("checks hourly when nobody is in a call, and not at all without a relay key", async () => {
    await checkCallUsage(config, now);
    await checkCallUsage(config, now + 5 * 60_000);
    expect((await usage.usage(now)).checkedAt).toBe(now);
    await checkCallUsage(config, now + 60 * 60_000);
    expect((await usage.usage(now)).checkedAt).toBe(now + 60 * 60_000);
    config.TURN_KEY_ID = "";
    await checkCallUsage(config, now + 9 * 60 * 60_000, true);
    expect((await usage.usage(now)).checkedAt).toBe(now + 60 * 60_000);
  });

  it("lets only admins see usage, pause calls and change limits", async () => {
    const ask = (player: Player, body?: unknown) => worker.fetch(new Request(`${origin}/api/admin/calls`, { method: body ? "PUT" : "GET", headers: { Cookie: player.cookie, Origin: origin }, ...(body ? { body: JSON.stringify(body) } : {}) }), config);
    const admin = await oneAdmin(), player = await newAccount("Player");
    expect((await ask(player)).status).toBe(403);
    expect((await ask(player, { paused: true })).status).toBe(403);
    expect(await (await ask(admin)).json()).toMatchObject({ limitGb: 1000, paused: false, configured: true, adminsOnly: false, measuring: "ok", level: 0 });
    for (const body of [{}, { limitGb: 0 }, { limitGb: 1001 }, { limitGb: 1.5 }, { raisedGb: 10_001 }, { paused: "yes" }]) expect((await ask(admin, body)).status).toBe(400);
    const { id, ann } = await pair();
    expect(await (await ask(admin, { paused: true })).json()).toMatchObject({ paused: true, calls: 0 });
    await vi.waitFor(() => expect(ann.last("callEnded")?.reason).toBe("paused"));
    ann.send({ type: "callJoin", callId: secretOf("a"), mic: true });
    await vi.waitFor(() => expect(ann.last("callRefused")?.reason).toBe("paused"));
    expect(await (await ask(admin, { paused: false, limitGb: 500, raisedGb: 1500 })).json()).toMatchObject({ paused: false, limitGb: 1500, standingLimitGb: 500, raisedGb: 1500 });
    expect((await usage.usage(Date.UTC(2100, 0, 1))).limitGb).toBe(500);
    expect(id).toBeTruthy();
  });
});
