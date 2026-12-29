import { useEffect, useState } from "react";
import type { BenTransport } from "@contractplay/bots";
import { serviceUrl } from "./online/connection.js";
import type { CustomEngine } from "./soloSetup.js";

/** Failures in a row before BEN is left alone, and for how long: a dead service must not slow down every turn. */
const FAILURES = 2, REST_MS = 60_000;

/** Asks BEN through this site's server. Keep one for the whole page: it remembers whether BEN has been failing. */
export function benTransport({ baseUrl = serviceUrl(), fetcher = (...args) => fetch(...args), now = Date.now }: {
  baseUrl?: string | undefined; fetcher?: typeof fetch; now?: () => number } = {}): BenTransport {
  let failures = 0, restUntil = 0;
  return async ({ endpoint, params }, signal) => {
    if (baseUrl === undefined || now() < restUntil) throw new Error("BEN is resting");
    try {
      const response = await fetcher(`${baseUrl}/api/bots/ben/${endpoint}?${new URLSearchParams(params)}`, { credentials: "same-origin", signal });
      if (!response.ok) throw new Error(`BEN answered ${response.status}`);
      const answer: unknown = await response.json();
      failures = 0;
      return answer;
    } catch (error) {
      // A turn the player dropped (by taking a card back, say) says nothing about BEN.
      if (signal.aborted && (signal.reason as { name?: unknown } | undefined)?.name !== "TimeoutError") throw error;
      failures += 1;
      if (failures >= FAILURES) restUntil = now() + REST_MS;
      throw error;
    }
  };
}

/** The page's own connection to BEN. */
export const askBen = benTransport();

/** Whether this player can use BEN here: the site has it set up, and they are signed in. */
export async function benAvailable(baseUrl: string | undefined = serviceUrl(), fetcher: typeof fetch = (...args) => fetch(...args)): Promise<boolean> {
  if (baseUrl === undefined) return false;
  try {
    const response = await fetcher(`${baseUrl}/api/bots/ben`, { credentials: "same-origin" });
    return response.ok && (await response.json() as { available?: unknown } | null)?.available === true;
  } catch {
    return false;
  }
}

/** Who plays the custom bots' seats. Shown only where BEN is available; the choice is kept when it isn't. */
export function CustomEngineField({ value, onChange, check = benAvailable }: { value: CustomEngine; onChange(value: CustomEngine): void; check?: () => Promise<boolean> }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    void check().then((found) => { if (active) setAvailable(found); });
    return () => { active = false; };
    // Asked once, when the settings open.
  }, []);
  if (!available) return null;
  return <>
    <label>Custom bots play with<select aria-label="Custom bots play with" value={value} onChange={(event) => onChange(event.target.value as CustomEngine)}>
      <option value="built-in">Built-in</option><option value="ben">BEN (beta)</option>
    </select></label>
    {value === "ben" ? <p className="quiet-copy">BEN, a neural-network bridge engine, bids and plays for your custom bots over the internet. Call explanations and hints still come from the built-in bots, and so do the bots’ turns if BEN doesn’t answer.</p> : null}
  </>;
}
