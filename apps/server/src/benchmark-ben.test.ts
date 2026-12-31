import { abortAllDurableObjects, env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createBenchmarkProfile, createBenProfile, BENCHMARK_ENGINE_VERSION } from "@contractplay/benchmark";
import { benToAct, type TableState } from "@contractplay/table";
import { BenchmarkStore } from "./benchmark-store.js";
import { lobbyOf } from "./lobby-object.js";

// @ts-expect-error Vite's glob import; this package has no Vite client types.
const migrations: Record<string, string> = import.meta.glob("../migrations/*.sql", { query: "?raw", import: "default", eager: true });
const run = (name: string) => env.DB.exec(migrations[Object.keys(migrations).find((path) => path.includes(name))!]!.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
const config = env as Env;
const store = new BenchmarkStore(env.DB);
const coordinator = () => env.BENCHMARKS.get(env.BENCHMARKS.idFromName("benchmarks"));
const tick = () => runDurableObjectAlarm(coordinator());
const table = (id: string) => env.TABLES.get(env.TABLES.idFromName(id));
const stateOf = async (id: string) => (await runInDurableObject(table(id), (_, ctx) => ctx.storage.get<TableState>("state")))!;
const alarmOf = (id: string) => runInDurableObject(table(id), (_, ctx) => ctx.storage.getAlarm());
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

let asked: URL[], answer: () => Response;
beforeAll(async () => { for (const name of ["0006", "0014", "0017"]) await run(name); });
afterAll(() => abortAllDurableObjects());
beforeEach(async () => {
  asked = []; answer = () => Response.json({ bid: "PASS" });
  vi.useFakeTimers({ toFake: ["Date"] });
  // The runtime fires alarms by the real clock; far ahead, none comes due by itself.
  vi.setSystemTime(Date.now() + 86_400_000);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => { asked.push(new URL(String(input))); return answer(); }));
  Object.assign(config, { BEN_API_URL: "https://ben.example", BEN_API_KEY: "ben-key" });
  await env.DB.exec("DELETE FROM ben_use");
});
afterEach(async () => {
  for (const job of await store.listJobs()) if (!["cancelled", "failed", "completed"].includes(job.status)) await coordinator().cancel(job.id);
  for (let i = 0; i < 20 && (await lobbyOf(env).list()).length; i++) { later(1_000); await tick(); }
  vi.useRealTimers(); vi.unstubAllGlobals(); Object.assign(config, { BEN_API_URL: "", BEN_API_KEY: "" });
});

/** A running job of BEN and three built-in bots, played on to a table where BEN is next to call. */
async function benNext(id: string): Promise<string> {
  const profiles = [createBenProfile({ biddingStyle: "SAYC", version: "v1" }), ...(["conservative", "normal", "aggressive"] as const).map((aggression) =>
    createBenchmarkProfile({ skill: "advanced", aggression, biddingStyle: "SAYC", version: "v2", engineVersion: BENCHMARK_ENGINE_VERSION }))];
  for (const profile of profiles) await store.addProfileVersion(profile, 1);
  expect(await store.createCohort(id, { name: id, profiles, boardCount: 1, maxTables: 2, biddingStyle: "SAYC", scoring: "imps", rotationSeed: 19, importId: null, intervalMinutes: null }, 1)).toBe(true);
  await coordinator().enqueue({ id, cohortId: id, roundIndex: 0 });
  for (let i = 0; i < 20; i++) {
    await tick();
    const tables = await lobbyOf(env).list();
    if (tables.length === 2 && (await Promise.all(tables.map((each) => stateOf(each.id)))).every((state) => state.handNumber === 1)) break;
  }
  const [first] = await lobbyOf(env).list();
  for (let i = 0; i < 4 && benToAct(await stateOf(first!.id)) === undefined; i++) await turn(first!.id);
  expect(benToAct(await stateOf(first!.id))).toBe("benchmark");
  expect(asked).toEqual([]);
  return first!.id;
}
async function turn(id: string, ms = 4_000) { later(ms); await runDurableObjectAlarm(table(id)); }
const calls = async (id: string) => (await stateOf(id)).game!.auction.length;

it("seats BEN at a benchmark table and plays its answers", async () => {
  const id = await benNext("plays"), before = await calls(id);
  expect((await lobbyOf(env).list()).every(({ seats }) => Object.values(seats).filter((seat) => seat.kind === "bot" && seat.ben).length === 1)).toBe(true);
  await turn(id);
  expect(asked.map((url) => url.pathname)).toEqual(["/bid"]);
  expect((await stateOf(id)).game!.auction[before]!.bid).toBe("pass");
});

it("never lets another bot take BEN's turn: it tries again, then pauses the job until an admin resumes it", async () => {
  const id = await benNext("down"), before = await calls(id);
  answer = () => new Response("down", { status: 502 });
  await turn(id);
  expect(asked).toHaveLength(1);
  // Not again at once.
  await turn(id);
  expect(asked).toHaveLength(1);
  for (let tries = 2; tries <= 5; tries++) {
    expect((await store.getJob("down"))?.status).toBe("running");
    await turn(id, 30_000);
    expect(asked).toHaveLength(tries);
  }
  expect(await calls(id)).toBe(before);
  expect((await store.getJob("down"))?.status).toBe("paused");
  expect(await alarmOf(id)).toBeNull();
  answer = () => Response.json({ bid: "PASS" });
  await coordinator().resume("down");
  for (let i = 0; i < 4 && await alarmOf(id) === null; i++) { later(15_000); await tick(); }
  await turn(id);
  expect(asked).toHaveLength(6);
  expect(await calls(id)).toBe(before + 1);
});

it("does not substitute for BEN when the service is not connected", async () => {
  const id = await benNext("unset"), before = await calls(id);
  Object.assign(config, { BEN_API_URL: "" });
  await turn(id);
  expect(asked).toEqual([]);
  expect(await calls(id)).toBe(before);
});

it("waits while people play with BEN, without running out of time", async () => {
  const id = await benNext("polite"), before = await calls(id);
  const people = () => env.DB.prepare("INSERT INTO ben_use (id, people_at) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET people_at = ?1").bind(Date.now()).run();
  // Longer than a board may otherwise take.
  for (let minutes = 0; minutes < 40; minutes += 4) {
    await people();
    await turn(id, 4 * 60_000);
    await tick();
  }
  expect(asked).toEqual([]);
  expect((await store.getJob("polite"))?.status).toBe("running");
  await turn(id, 5 * 60_000);
  expect(asked).toHaveLength(1);
  expect(await calls(id)).toBe(before + 1);
});

it("gives a resumed job its full time for the board, however long it then waits in the queue", async () => {
  const id = await benNext("queued-behind"), before = await calls(id);
  answer = () => new Response("down", { status: 502 });
  for (let tries = 1; tries <= 5; tries++) await turn(id, 30_000);
  expect((await store.getJob("queued-behind"))?.status).toBe("paused");
  answer = () => Response.json({ bid: "PASS" });
  await coordinator().resume("queued-behind");
  // Another job had the coordinator for longer than a board may take.
  later(45 * 60_000);
  for (let i = 0; i < 4 && await alarmOf(id) === null; i++) { later(15_000); await tick(); }
  expect((await store.getJob("queued-behind"))?.status).toBe("running");
  await turn(id);
  expect(await calls(id)).toBe(before + 1);
});
