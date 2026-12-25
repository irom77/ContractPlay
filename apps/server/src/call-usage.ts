import { AuthStore } from "./auth-store.js";
import { isAdmin, isBootstrapAdmin } from "./auth.js";
import type { VerifiedAccount } from "./table-object.js";
import { configuredMailer } from "./mailer.js";
import { relayConfigured } from "./turn.js";

export const GB = 1e9;
export const FREE_GB = 1000;
export const MAX_RAISED_GB = 10_000;
/** 60 kbps for each voice a member receives (each receives every other voice, so people × (people − 1) of them): 40 for sound, plus packet and relay overhead. */
export const VOICE_BYTES_PER_MS = 7.5;
const HOUR = 60 * 60_000;
/** Cloudflare's count, read at least hourly, is out of date after this long. */
export const MEASURE_STALE_MS = 2 * HOUR;
/** After this long without it, only admins may use calls: our own estimate cannot see misuse outside the app. */
export const MEASURE_NEEDED_MS = 24 * HOUR;

/** Share of the limit (percent) at which something changes: 70 and 90 warn, 95 refuses new joins, 98 ends all calls. */
export const LEVELS = [70, 90, 95, 98] as const;
export type CallLevel = 0 | (typeof LEVELS)[number];
const EMAILED: readonly CallLevel[] = [70, 90, 98];

export const monthOf = (now: number): string => new Date(now).toISOString().slice(0, 7);
export const levelOf = (used: number, limit: number): CallLevel => [...LEVELS].reverse().find((level) => used * 100 >= limit * level) ?? 0;

type UsageRow = { estimated: number; measured: number | null; estimatedAtMeasure: number; checkedAt: number; raisedGb: number | null; alerted: number };
export type CallUsage = {
  month: string; limitGb: number; standingLimitGb: number; raisedGb: number | null; paused: boolean;
  usedBytes: number; forecastBytes: number; estimatedBytes: number; measuredBytes: number | null; measuredAt: number | null; checkedAt: number;
  level: CallLevel; calls: number; people: number;
};

/** The higher of the two counts; traffic estimated since Cloudflare's count was read is added to that count. */
export const usedBytes = (row: Pick<UsageRow, "estimated" | "measured" | "estimatedAtMeasure">): number =>
  Math.max(row.estimated, row.measured === null ? 0 : row.measured + Math.max(0, row.estimated - row.estimatedAtMeasure));

/** This month's total if the rest of the month goes like the part so far. */
export function forecast(used: number, now: number): number {
  const date = new Date(now);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1), end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  return Math.round(used * (end - start) / Math.max(HOUR, now - start));
}

const lastMeasured = (db: D1Database) => db.prepare("SELECT MAX(measured_at) AS at FROM call_usage");

export class CallUsageStore {
  constructor(private readonly db: D1Database) {}

  /** Adds a call's traffic since it was last counted, then records how many people are in it now (0: it ended). */
  async settle(tableId: string, people: number, now: number): Promise<void> {
    // One transaction, and the sum is made in SQL, so a check and a table counting at once cannot add the same minutes twice.
    await this.db.batch([
      this.db.prepare(`INSERT INTO call_usage (month, estimated_bytes)
        SELECT ?, CAST(people * (people - 1) * MAX(0, ? - since) * ${VOICE_BYTES_PER_MS} AS INTEGER) FROM active_calls WHERE table_id = ?
        ON CONFLICT(month) DO UPDATE SET estimated_bytes = estimated_bytes + excluded.estimated_bytes`).bind(monthOf(now), now, tableId),
      people > 0
        ? this.db.prepare("INSERT INTO active_calls (table_id, people, since) VALUES (?, ?, ?) ON CONFLICT(table_id) DO UPDATE SET people = excluded.people, since = excluded.since").bind(tableId, people, now)
        : this.db.prepare("DELETE FROM active_calls WHERE table_id = ?").bind(tableId)
    ]);
  }

  /** Adds the traffic of every call in progress. */
  async settleAll(now: number): Promise<void> {
    await this.db.batch([
      this.db.prepare(`INSERT INTO call_usage (month, estimated_bytes)
        SELECT ?, CAST(COALESCE(SUM(people * (people - 1) * MAX(0, ? - since)), 0) * ${VOICE_BYTES_PER_MS} AS INTEGER) FROM active_calls WHERE true
        ON CONFLICT(month) DO UPDATE SET estimated_bytes = estimated_bytes + excluded.estimated_bytes`).bind(monthOf(now), now),
      this.db.prepare("UPDATE active_calls SET since = ?").bind(now)
    ]);
  }

  async activeTables(): Promise<string[]> {
    return (await this.db.prepare("SELECT table_id AS id FROM active_calls").all<{ id: string }>()).results.map(({ id }) => id);
  }

  async usage(now: number): Promise<CallUsage & { alerted: number }> {
    const month = monthOf(now);
    const [settings, row, active, last] = await this.db.batch([
      this.db.prepare("SELECT limit_gb AS limitGb, paused FROM call_settings WHERE id = 1"),
      this.db.prepare(`SELECT estimated_bytes AS estimated, measured_bytes AS measured, estimated_at_measure AS estimatedAtMeasure,
        checked_at AS checkedAt, raised_gb AS raisedGb, alerted FROM call_usage WHERE month = ?`).bind(month),
      this.db.prepare("SELECT COUNT(*) AS calls, COALESCE(SUM(people), 0) AS people FROM active_calls"),
      lastMeasured(this.db)
    ]);
    const { limitGb, paused } = settings!.results[0] as { limitGb: number; paused: number };
    const { calls, people } = active!.results[0] as { calls: number; people: number };
    const known = (row!.results[0] as UsageRow | undefined) ?? { estimated: 0, measured: null, estimatedAtMeasure: 0, checkedAt: 0, raisedGb: null, alerted: 0 };
    const used = usedBytes(known), limit = known.raisedGb ?? limitGb;
    return { month, limitGb: limit, standingLimitGb: limitGb, raisedGb: known.raisedGb, paused: paused === 1, usedBytes: used, forecastBytes: forecast(used, now),
      estimatedBytes: known.estimated, measuredBytes: known.measured, measuredAt: (last!.results[0] as { at: number | null }).at, checkedAt: known.checkedAt,
      level: levelOf(used, limit * GB), calls, people, alerted: known.alerted };
  }

  /** When Cloudflare's count was last read, in any month. */
  async lastMeasured(): Promise<number | null> {
    return (await lastMeasured(this.db).first<{ at: number | null }>())!.at;
  }

  async setMeasured(bytes: number, now: number): Promise<void> {
    await this.db.prepare(`INSERT INTO call_usage (month, measured_bytes, measured_at) VALUES (?, ?, ?)
      ON CONFLICT(month) DO UPDATE SET measured_bytes = excluded.measured_bytes, measured_at = excluded.measured_at, estimated_at_measure = estimated_bytes`)
      .bind(monthOf(now), bytes, now).run();
  }

  async setChecked(now: number): Promise<void> {
    await this.db.prepare("INSERT INTO call_usage (month, checked_at) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET checked_at = excluded.checked_at").bind(monthOf(now), now).run();
  }

  /** True for the one caller that should email about `level` this month. */
  async claimAlert(level: CallLevel, now: number): Promise<boolean> {
    return (await this.db.prepare("UPDATE call_usage SET alerted = ? WHERE month = ? AND alerted < ?").bind(level, monthOf(now), level).run()).meta.changes > 0;
  }

  /** Nobody could be told, so the next check tries again. */
  async releaseAlert(level: CallLevel, previous: number, now: number): Promise<void> {
    await this.db.prepare("UPDATE call_usage SET alerted = ? WHERE month = ? AND alerted = ?").bind(previous, monthOf(now), level).run();
  }

  async setPaused(paused: boolean): Promise<void> {
    await this.db.prepare("UPDATE call_settings SET paused = ? WHERE id = 1").bind(paused ? 1 : 0).run();
  }

  /** `raisedGb` is for this month only. A changed limit starts its warnings afresh. */
  async setLimits(limits: { limitGb?: number; raisedGb?: number | null }, now: number): Promise<void> {
    await this.db.batch([
      ...(limits.limitGb === undefined ? [] : [this.db.prepare("UPDATE call_settings SET limit_gb = ? WHERE id = 1").bind(limits.limitGb)]),
      this.db.prepare("INSERT INTO call_usage (month) VALUES (?) ON CONFLICT(month) DO UPDATE SET alerted = 0").bind(monthOf(now)),
      ...(limits.raisedGb === undefined ? [] : [this.db.prepare("UPDATE call_usage SET raised_gb = ? WHERE month = ?").bind(limits.raisedGb, monthOf(now))])
    ]);
  }
}

export const measuringConfigured = (env: Env): boolean => !!env.REALTIME_ACCOUNT_ID && !!env.REALTIME_ANALYTICS_TOKEN;

/**
 * Whether tables offer calls to this signed-in player at all. Our own estimate cannot see a relay password misused outside
 * the app, so calls open to every player only while Cloudflare's count is being read too; otherwise they are for admins.
 */
export async function callsOpenTo(env: Env, account: Pick<VerifiedAccount, "id"> | undefined): Promise<boolean> {
  if (!account || !relayConfigured(env)) return false;
  try {
    return !adminsOnly(env, await new CallUsageStore(env.DB).lastMeasured(), Date.now()) || await isAdmin(account, env);
  } catch { return false; }
}
export const adminsOnly = (env: Env, measuredAt: number | null, now: number): boolean =>
  env.CALLS_FOR === "admins" || !measuringConfigured(env) || measuredAt === null || now - measuredAt > MEASURE_NEEDED_MS;

/** Checked again for every relay password: a table connection can outlive the account's access. */
export async function mayCall(env: Env, accountId: string): Promise<boolean> {
  const auth = new AuthStore(env.DB);
  const account = await auth.findAccount(accountId);
  return !!account && !await auth.isBlocked(account.email) && callsOpenTo(env, account);
}

/** Why the monthly cap stops a member now, or undefined. Someone already in a call keeps it until every call ends. */
export async function callStop(env: Env, now: number, inCall: boolean): Promise<"paused" | "limit" | undefined> {
  const { paused, level } = await new CallUsageStore(env.DB).usage(now);
  return paused ? "paused" : level >= (inCall ? 98 : 95) ? "limit" : undefined;
}

/** Bytes Cloudflare says its relay sent this month, for the whole account; undefined when not set up or not answering. */
export async function measureRelay(env: Env, now: number): Promise<number | undefined> {
  if (!measuringConfigured(env)) return undefined;
  try {
    const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${env.REALTIME_ANALYTICS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query($account: string!, $from: Date!, $to: Date!) { viewer { accounts(filter: { accountTag: $account }) {
          callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $from, date_leq: $to }) { sum { egressBytes } } } } }`,
        variables: { account: env.REALTIME_ACCOUNT_ID, from: `${monthOf(now)}-01`, to: new Date(now).toISOString().slice(0, 10) }
      })
    });
    const body = await response.json<{ data?: { viewer?: { accounts?: { callsTurnUsageAdaptiveGroups?: { sum?: { egressBytes?: unknown } }[] }[] } }; errors?: unknown[] | null }>();
    const groups = body.data?.viewer?.accounts?.[0]?.callsTurnUsageAdaptiveGroups;
    if (!response.ok || body.errors?.length || !groups) throw new Error("bad answer");
    const bytes = groups[0]?.sum?.egressBytes ?? 0;
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) throw new Error("bad count");
    return Math.round(bytes);
  } catch {
    console.warn("calls: Cloudflare's traffic count is unavailable; using our estimate");
    return undefined;
  }
}

/** Ends every call in progress. A table that cannot be reached stays listed, so the next check tries it again. */
export async function endCalls(env: Env, reason: "paused" | "limit", now: number): Promise<void> {
  const store = new CallUsageStore(env.DB);
  for (const id of await store.activeTables()) {
    try {
      await env.TABLES.get(env.TABLES.idFromName(id)).endCalls(reason);
      await store.settle(id, 0, now);
    } catch { console.error("calls: could not end a call", id); }
  }
}

/** Updates this month's traffic, ends calls at the cap, and emails admins once per level. Hourly when nobody is in a call. */
export async function checkCallUsage(env: Env, now: number, force = false): Promise<void> {
  if (!relayConfigured(env)) return;
  const store = new CallUsageStore(env.DB);
  const before = await store.usage(now);
  // The cron runs every five minutes; the slack keeps an hourly check from slipping to the next run.
  if (!force && before.calls === 0 && now - before.checkedAt < HOUR - 60_000) return;
  await store.settleAll(now);
  const measured = await measureRelay(env, now);
  if (measured !== undefined) await store.setMeasured(measured, now);
  await store.setChecked(now);
  const usage = await store.usage(now);
  if (usage.paused || usage.level >= 98) await endCalls(env, usage.paused ? "paused" : "limit", now);
  const level = [...EMAILED].reverse().find((each) => each <= usage.level);
  if (!level || !await store.claimAlert(level, now)) return;
  const auth = new AuthStore(env.DB);
  const admins = (await auth.listAccounts()).filter((account) => account.grantedAdmin || isBootstrapAdmin(account.id, env));
  const mailer = configuredMailer(env);
  const sent = await Promise.allSettled(admins.map(({ email }) => mailer.sendCallUsage({ to: email, percent: level,
    usedGb: Math.round(usage.usedBytes / GB), limitGb: usage.limitGb, ended: level === 98, url: `${env.AUTH_PUBLIC_ORIGIN ?? ""}/admin#calls` })));
  if (!sent.some(({ status }) => status === "fulfilled")) {
    console.error("calls: no admin could be emailed about usage");
    await store.releaseAlert(level, usage.alerted, now);
  }
}
