import { env } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import migration from "../migrations/0001_auth.sql?raw";
import limitsMigration from "../migrations/0002_auth_rate_limits.sql?raw";
import useMigration from "../migrations/0017_ben_use.sql?raw";
import worker from "./index.js";
import { hash } from "./auth.js";
import { AuthStore } from "./auth-store.js";
import { askBen, BEN_REQUESTS_PER_HOUR, BEN_WAIT_MS, peoplePlayBen } from "./ben.js";
import { BEN_TIMEOUT_MS } from "@contractplay/bots";

const origin = "https://bridge.example";
const settings = { ...env, AUTH_PUBLIC_ORIGIN: origin, BEN_API_URL: "https://ben.example", BEN_API_KEY: "ben-key" };
const store = new AuthStore(env.DB);
let cookie: string;
let accountId: string;
const call = (path: string, { using = settings, headers = {}, method = "GET" }: { using?: typeof settings; headers?: Record<string, string>; method?: string } = {}) =>
  worker.fetch(new Request(`${origin}/api/bots/ben${path}`, { method, headers: { Cookie: cookie, ...headers } }), using);
const ben = (answer: () => Response | Promise<Response>) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => answer());
const play = "/play?hand=AKQ9.T98.765.432&dummy=2.2.2.AKQJT98765&seat=N&dealer=W&vul=None&ctx=P-1S-P-P-P&played=DQD2&ourSystem=SAYC&theirSystem=SAYC";

beforeAll(async () => {
  for (const sql of [migration, limitsMigration, useMigration]) await env.DB.exec(sql.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
});
beforeEach(async () => {
  await env.DB.batch(["auth_rate_limits", "sessions", "accounts", "ben_use"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  const credential = "b".repeat(43);
  accountId = (await store.getOrCreateAccount("owner@example.com", "Owner", Date.now())).id;
  await env.DB.prepare("INSERT INTO sessions (session_hash, account_id, expires_at) VALUES (?, ?, ?)").bind(await hash(credential), accountId, Date.now() + 60_000).run();
  cookie = `__Host-contractplay_session=${credential}`;
});
afterEach(() => { vi.restoreAllMocks(); });

describe("BEN proxy", () => {
  it("reports availability to signed-in players only", async () => {
    expect(await (await call("")).json()).toEqual({ available: true });
    expect(await (await call("", { using: { ...settings, BEN_API_URL: "" } })).json()).toEqual({ available: false });
    expect((await call("", { headers: { Cookie: "" } })).status).toBe(401);
  });

  it("forwards only the known params, with the key and nothing about the player", async () => {
    const upstream = ben(() => Response.json({ card: "S3", who: "x", samples: ["secret"] }));
    const response = await call(`${play}&user=owner&details=true`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ card: "S3" });
    const [url, init] = upstream.mock.calls[0]!;
    const sent = new URL(String(url));
    expect(sent.origin + sent.pathname).toBe("https://ben.example/play");
    expect(Object.fromEntries(sent.searchParams)).toEqual(Object.fromEntries(new URL(`${origin}${play}`).searchParams));
    expect(Object.fromEntries(new Headers(init!.headers))).toEqual({ "x-contractplay-key": "ben-key" });
    expect(init!.redirect).toBe("manual");
  });

  it("passes on a bid and an ended auction", async () => {
    ben(() => Response.json({ bid: "PASS", explanation: "weak" }));
    expect(await (await call("/bid?hand=x")).json()).toEqual({ bid: "PASS" });
    ben(() => Response.json({ message: "Bidding is over" }));
    expect(await (await call("/bid?hand=x")).json()).toEqual({ message: "Bidding is over" });
  });

  it("asks nothing for a stranger, another site, an unknown address, a write, a repeated or an oversized value", async () => {
    const upstream = ben(() => Response.json({ card: "S3" }));
    expect((await call(play, { headers: { Cookie: "" } })).status).toBe(401);
    expect((await call(play, { headers: { Origin: "https://evil.example" } })).status).toBe(403);
    expect((await call("/autoplay?hand=x")).status).toBe(404);
    expect((await call(play, { method: "POST", headers: { Origin: origin } })).status).toBe(405);
    expect((await call(`${play}&seat=S`)).status).toBe(400);
    expect((await call(`/bid?hand=${"A".repeat(401)}`)).status).toBe(400);
    expect((await call(play, { using: { ...settings, BEN_API_URL: "" } })).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("maps every upstream failure to 502", async () => {
    const failures = [() => Response.json({ error: "Not a hand" }, { status: 400 }), () => Response.json({ error: "wrong", card: "S3" }), () => new Response("<html>"),
      () => Response.json({ card: 3 }), () => Response.json(null), () => new Response(null, { status: 302, headers: { Location: "https://else.example" } }), () => { throw new Error("offline"); }];
    for (const failure of failures) {
      ben(failure);
      const response = await call(play);
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: "ben-failed" });
    }
  });

  it("limits each account by the hour", async () => {
    ben(() => Response.json({ card: "S3" }));
    expect((await call(play)).status).toBe(200);
    await env.DB.prepare("UPDATE auth_rate_limits SET attempts = ?").bind(BEN_REQUESTS_PER_HOUR).run();
    expect((await call(play)).status).toBe(429);
    await env.DB.prepare("UPDATE auth_rate_limits SET expires_at = 0").run();
    expect((await call(play)).status).toBe(200);
  });

  it("waits long enough for BEN's hardest bids, and still gives up before the bot does", () => {
    // A slam auction took BEN 8 seconds on its own server (2026-12-31).
    expect(BEN_WAIT_MS).toBeGreaterThanOrEqual(12_000);
    expect(BEN_WAIT_MS).toBeLessThan(BEN_TIMEOUT_MS);
  });

  it("stops waiting for a BEN that never answers", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let dropped = false;
      vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () => { dropped = true; reject(new Error("aborted")); });
      }));
      const answer = askBen(settings, "bid", new URLSearchParams());
      await vi.advanceTimersByTimeAsync(BEN_WAIT_MS - 1);
      expect(dropped).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(dropped).toBe(true);
      expect(await answer).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it("remembers that people are playing with BEN, for the benchmarks to wait", async () => {
    expect(await peoplePlayBen(settings, Date.now())).toBe(false);
    ben(() => Response.json({ card: "S3" }));
    expect((await call(play)).status).toBe(200);
    expect(await peoplePlayBen(settings, Date.now())).toBe(true);
    expect(await peoplePlayBen(settings, Date.now() + 4 * 60_000)).toBe(true);
    expect(await peoplePlayBen(settings, Date.now() + 5 * 60_000)).toBe(false);
  });
});
