import { env } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import { BENCHMARK_ENGINE_VERSION, createBenchmarkProfile } from "@contractplay/benchmark";
import type { SkillLevel, Aggression } from "@contractplay/core";
import tables from "../migrations/0006_bot_benchmarks.sql?raw";
import upgrade from "../migrations/0015_benchmark_engine_v2.sql?raw";
import { BenchmarkStore } from "./benchmark-store.js";

const run = (sql: string) => env.DB.exec(sql.replace(/--[^\n]*/g, "").replace(/\n/g, " "));
const roster: [SkillLevel, Aggression][] = [["expert", "normal"], ["advanced", "aggressive"], ["advanced", "conservative"], ["intermediate", "normal"]];
const versions = (version: string, engineVersion: string) => roster.map(([skill, aggression]) => createBenchmarkProfile({ skill, aggression, biddingStyle: "SAYC", version, engineVersion }));

beforeAll(() => run(tables));

it("moves active cohorts to version 2 of their bots and retires version 1, keeping its history", async () => {
  const store = new BenchmarkStore(env.DB);
  const old = versions("v1", "contractplay-bots-v1");
  const retired = createBenchmarkProfile({ skill: "expert", aggression: "aggressive", biddingStyle: "SAYC", version: "pbn-test", engineVersion: "contractplay-bots-v1" });
  for (const profile of [...old, retired]) await store.addProfileVersion(profile, 1);
  const cohort = { name: "Main", profiles: old.map(({ profileId, version }) => ({ profileId, version })), boardCount: 8, maxTables: 2, biddingStyle: "SAYC", scoring: "imps", rotationSeed: 5, importId: null, intervalMinutes: null } as const;
  expect(await store.createCohort("main", cohort, 1)).toBe(true);
  expect(await store.createCohort("old", cohort, 1)).toBe(true);
  await store.retireCohort("old", 2);
  await store.retireProfileVersion(retired, 2);

  await run(upgrade);

  const next = versions("v2", BENCHMARK_ENGINE_VERSION);
  for (const profile of next) {
    expect(await store.getProfile(profile)).toMatchObject({ profile, status: "active" });
    // The stored snapshot is the one the admin form would write.
    expect(await store.addProfileVersion(profile, 9)).toBe("existing");
  }
  for (const profile of old) expect(await store.getProfile(profile)).toMatchObject({ profile, status: "retired" });
  expect(await store.getProfile({ profileId: "dex", version: "v2" })).toBeNull();
  expect(await store.getCohort("main")).toMatchObject({ ...cohort, profiles: next.map(({ profileId }) => ({ profileId, version: "v2" })) });
  expect((await store.getCohort("old"))?.profiles).toEqual(cohort.profiles);
  const job = await store.startJob({ id: "first", cohortId: "main", roundIndex: null, now: 10 });
  expect(job?.profiles).toEqual(next);
});
