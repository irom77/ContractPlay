import { hash } from "./auth.js";
import { AuthStore } from "./auth-store.js";

const HOUR = 3_600_000;
/** For each account, in solo and for the BEN bots it seats online: about 30 hands with three BEN bots. */
export const BEN_REQUESTS_PER_HOUR = 1500;
/** Shorter than the bot's own wait (`BEN_TIMEOUT_MS`), so whoever asked hears of the failure instead of giving up first. */
const BEN_WAIT_MS = 7000;

/** Counts one request for the account; false once it has used up its hour. */
export const admitBen = async (env: Env, accountId: string): Promise<boolean> =>
  new AuthStore(env.DB).admitAuthAttempt(await hash(`ben:${accountId}`), Date.now(), HOUR, BEN_REQUESTS_PER_HOUR);

/** Asks the BEN service: its call, card or message, or undefined for anything else. `signal` gives up early. */
export async function askBen(env: Env, endpoint: string, query: URLSearchParams, signal?: AbortSignal): Promise<Record<string, string> | undefined> {
  const timeout = AbortSignal.timeout(BEN_WAIT_MS);
  try {
    const response = await fetch(`${env.BEN_API_URL}/${endpoint}?${query}`, { headers: { "X-ContractPlay-Key": env.BEN_API_KEY ?? "" }, redirect: "manual", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) return undefined;
    const body = await response.json<Record<string, unknown> | null>();
    if (!body || body.error !== undefined) return undefined;
    for (const field of ["bid", "card", "message"]) if (typeof body[field] === "string") return { [field]: body[field] };
  } catch { /* unreachable, too slow, or not JSON */ }
  return undefined;
}
