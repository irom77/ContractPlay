import { requireAdmin } from "./admin-routes.js";
import { CallUsageStore, checkCallUsage, endCalls, FREE_GB, MAX_RAISED_GB, MEASURE_STALE_MS } from "./call-usage.js";
import { isRecord, readLimited } from "./deal-input.js";
import { relayConfigured } from "./turn.js";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const whole = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;

/** `/api/admin/calls`: this month's call traffic, the pause switch and the limits. */
export async function callAdminRoute(request: Request, env: Env): Promise<Response> {
  try {
    const gate = await requireAdmin(request, env);
    if ("denied" in gate) return gate.denied;
    const store = new CallUsageStore(env.DB);
    const now = Date.now();
    if (request.method === "PUT") {
      let body: unknown;
      try { body = JSON.parse(await readLimited(request, 1024) ?? ""); } catch { body = undefined; }
      if (!isRecord(body)) return json({ error: "bad-request" }, 400);
      const { paused, limitGb, raisedGb } = body;
      if ((paused !== undefined && typeof paused !== "boolean") || (limitGb !== undefined && !whole(limitGb, 1, FREE_GB))
        || (raisedGb !== undefined && raisedGb !== null && !whole(raisedGb, 1, MAX_RAISED_GB))
        || (paused === undefined && limitGb === undefined && raisedGb === undefined)) return json({ error: "bad-request" }, 400);
      if (limitGb !== undefined || raisedGb !== undefined) {
        await store.setLimits({ ...(limitGb === undefined ? {} : { limitGb }), ...(raisedGb === undefined ? {} : { raisedGb }) }, now);
      }
      if (paused !== undefined) await store.setPaused(paused);
      if (paused) await endCalls(env, "paused", now);
      await checkCallUsage(env, now, true);
    } else if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
    const { alerted: _alerted, ...usage } = await store.usage(now);
    return json({ ...usage, configured: relayConfigured(env), adminsOnly: env.CALLS_FOR === "admins",
      measuring: !env.REALTIME_ACCOUNT_ID || !env.REALTIME_ANALYTICS_TOKEN ? "off" : usage.measuredAt === null || now - usage.measuredAt > MEASURE_STALE_MS ? "stale" : "ok" });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
