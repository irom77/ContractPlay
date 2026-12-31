import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { BENCHMARK_ENGINE_VERSION, createBenchmarkProfile, createBenProfile } from "@contractplay/benchmark";
import tables from "../migrations/0006_bot_benchmarks.sql?raw";
import cohortMigration from "../migrations/0018_ben_benchmark.sql?raw";
import { BenchmarkStore } from "./benchmark-store.js";

const run = (sql: string) => env.DB.exec(sql.replace(/--[^\n]*/g, "").replace(/\n/g, " "));

it("gives BEN a cohort beside three of the Main cohort's bots, where those exist", async () => {
  const store = new BenchmarkStore(env.DB);
  await run(tables);
  await run(cohortMigration);
  expect(await store.listCohorts()).toEqual([]);
  expect(await store.listProfiles()).toEqual([]);
  const built = ([["expert", "normal"], ["advanced", "aggressive"], ["advanced", "conservative"]] as const).map(([skill, aggression]) =>
    createBenchmarkProfile({ skill, aggression, biddingStyle: "SAYC", version: "v2", engineVersion: BENCHMARK_ENGINE_VERSION }));
  for (const profile of built) await store.addProfileVersion(profile, 1);
  await run(cohortMigration);
  const ben = createBenProfile({ biddingStyle: "SAYC", version: "v1" });
  // The stored snapshot is the one the admin form would write.
  expect(await store.addProfileVersion(ben, 9)).toBe("existing");
  const [cohort] = await store.listCohorts();
  expect(cohort).toMatchObject({ name: "BEN", boardCount: 8, maxTables: 2, biddingStyle: "SAYC", scoring: "imps", intervalMinutes: null });
  expect((await store.startJob({ id: "first", cohortId: cohort!.id, roundIndex: null, now: 10 }))?.profiles).toEqual([ben, ...built]);
});
