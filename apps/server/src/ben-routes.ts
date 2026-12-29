import { authenticatedAccount, authRequestAllowed, hash } from "./auth.js";
import { AuthStore } from "./auth-store.js";
import { askBen, BEN_REQUESTS_PER_HOUR } from "./ben.js";

const HOUR = 3_600_000;
/** The longest real value, an auction, is well under this. */
const MAX_VALUE = 400;
const PATH = "/api/bots/ben";
const ENDPOINTS: readonly string[] = ["bid", "lead", "play"];
const PARAMS = ["hand", "dummy", "seat", "dealer", "vul", "ctx", "played", "ourSystem", "theirSystem"] as const;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * BEN, the neural-network engine a solo player can give their custom bots (online tables ask it themselves). It runs as a service of its own
 * (`docs/ben-bot-service.md`); this passes on what a bot can see, and never who is asking. `GET /api/bots/ben` says
 * whether it is set up, and `GET /api/bots/ben/{bid|lead|play}` asks it.
 */
export async function benRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url), endpoint = url.pathname.slice(PATH.length + 1);
  if (!authRequestAllowed(request, env)) return json({ error: "forbidden" }, 403);
  if (endpoint && !ENDPOINTS.includes(endpoint)) return json({ error: "not-found" }, 404);
  if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
  try {
    const account = await authenticatedAccount(request, env);
    if (!account) return json({ error: "unauthenticated" }, 401);
    if (!endpoint) return json({ available: !!env.BEN_API_URL });
    if (!env.BEN_API_URL) return json({ error: "ben-unavailable" }, 503);
    const query = new URLSearchParams();
    for (const name of PARAMS) {
      const values = url.searchParams.getAll(name);
      if (values.length > 1 || (values[0]?.length ?? 0) > MAX_VALUE) return json({ error: "bad-request" }, 400);
      if (values[0] !== undefined) query.set(name, values[0]);
    }
    if (!await new AuthStore(env.DB).admitAuthAttempt(await hash(`ben:${account.id}`), Date.now(), HOUR, BEN_REQUESTS_PER_HOUR)) return json({ error: "too-many-requests" }, 429);
    const answer = await askBen(env, endpoint, query);
    return answer ? json(answer) : json({ error: "ben-failed" }, 502);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
