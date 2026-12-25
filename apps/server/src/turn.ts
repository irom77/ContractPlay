import type { IceServer } from "@contractplay/protocol";

/** How long a relay password works. A member renews it well before, and it is cancelled when they leave. */
export const RELAY_TTL_MS = 60 * 60_000;
export const RELAY_RENEW_MS = 45 * 60_000;

export const relayConfigured = (env: Env): boolean => !!env.TURN_KEY_ID && !!env.TURN_KEY_API_TOKEN;

const call = (env: Env, path: string, body?: unknown) =>
  fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/${path}`, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

/** A fresh relay password, or undefined when Cloudflare does not give one. */
export async function issueRelay(env: Env): Promise<{ username: string; iceServers: IceServer[] } | undefined> {
  try {
    const response = await call(env, "generate-ice-servers", { ttl: RELAY_TTL_MS / 1000, customIdentifier: "table-call" });
    if (!response.ok) { await response.body?.cancel(); console.error("relay password refused", response.status); return undefined; }
    // Players only ever connect through the relay, so its address-discovery (STUN) servers are left out.
    const servers = (await response.json<{ iceServers: IceServer[] }>()).iceServers.filter((server) => server.username && server.credential);
    return servers[0] ? { username: servers[0].username!, iceServers: servers } : undefined;
  } catch {
    console.error("relay password request failed");
    return undefined;
  }
}

/** Cancels a relay password; false when it may still work and should be tried again. */
export async function revokeRelay(env: Env, username: string): Promise<boolean> {
  try {
    const response = await call(env, `${encodeURIComponent(username)}/revoke`);
    await response.body?.cancel();
    return response.status === 204 || response.status === 404;
  } catch { return false; }
}
