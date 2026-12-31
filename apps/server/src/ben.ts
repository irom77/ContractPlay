import { hash } from "./auth.js";
import { AuthStore } from "./auth-store.js";

const HOUR = 3_600_000;
/** For each account, in solo and for the BEN bots it seats online: about 30 hands with three BEN bots. */
export const BEN_REQUESTS_PER_HOUR = 1500;
/** Shorter than the bot's own wait (`BEN_TIMEOUT_MS`), so whoever asked hears of the failure instead of giving up first. */
export const BEN_WAIT_MS = 12_000;

/** How much longer the benchmarks wait: nobody is held up, and a built-in bot may not take BEN's turn there. Its hardest bids can take 20 seconds. */
export const BEN_BENCHMARK_WAIT_MS = 60_000;
/** BEN is people's until they have not asked it anything for this long, so that a slow hand isn't taken for the end of one. */
const PEOPLE_MS = 5 * 60_000;
/** The note of people's last request is this rough, to save writes. */
const USE_NOTE_MS = 30_000;

/** Counts one request for the account; false once it has used up its hour. */
export const admitBen = async (env: Env, accountId: string): Promise<boolean> => {
  const [admitted] = await Promise.all([
    new AuthStore(env.DB).admitAuthAttempt(await hash(`ben:${accountId}`), Date.now(), HOUR, BEN_REQUESTS_PER_HOUR),
    // For the benchmarks, which wait for people. People's games never fail with this note.
    env.DB.prepare(`INSERT INTO ben_use (id, people_at) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET people_at = excluded.people_at
      WHERE people_at < excluded.people_at - ${USE_NOTE_MS}`).bind(Date.now()).run().catch(() => {})
  ]);
  return admitted;
};

/** Whether people have been playing with BEN in the last few minutes. */
export async function peoplePlayBen(env: Env, now: number): Promise<boolean> {
  const at = await env.DB.prepare("SELECT people_at FROM ben_use WHERE id = 1").first<number>("people_at");
  return at !== null && now - at < PEOPLE_MS;
}

/** Asks the BEN service: its call, card or message, or undefined for anything else. `signal` gives up early. */
export async function askBen(env: Env, endpoint: string, query: URLSearchParams, signal?: AbortSignal, waitMs = BEN_WAIT_MS): Promise<Record<string, string> | undefined> {
  // Cleared once BEN answers: a timer left running would keep the online table awake for the rest of the wait.
  const timeout = new AbortController(), timer = setTimeout(() => timeout.abort(), waitMs);
  try {
    const response = await fetch(`${env.BEN_API_URL}/${endpoint}?${query}`, { headers: { "X-ContractPlay-Key": env.BEN_API_KEY ?? "" }, redirect: "manual", signal: signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal });
    if (!response.ok) return undefined;
    const body = await response.json<Record<string, unknown> | null>();
    if (!body || body.error !== undefined) return undefined;
    for (const field of ["bid", "card", "message"]) if (typeof body[field] === "string") return { [field]: body[field] };
  } catch { /* unreachable, too slow, or not JSON */
  } finally { clearTimeout(timer); }
  return undefined;
}
