import { useEffect, useState } from "react";
import { benRest, type BenTransport } from "@contractplay/bots";
import { serviceUrl } from "./online/connection.js";
import type { CustomEngine } from "./soloSetup.js";

/** Asks BEN through this site's server. Keep one for the whole page: it remembers whether BEN has been failing. */
export function benTransport({ baseUrl = serviceUrl(), fetcher = (...args) => fetch(...args), now = Date.now }: {
  baseUrl?: string | undefined; fetcher?: typeof fetch; now?: () => number } = {}): BenTransport {
  return benRest(now)(async ({ endpoint, params }, signal) => {
    if (baseUrl === undefined) throw new Error("No server to ask BEN through");
    const response = await fetcher(`${baseUrl}/api/bots/ben/${endpoint}?${new URLSearchParams(params)}`, { credentials: "same-origin", signal });
    if (!response.ok) throw new Error(`BEN answered ${response.status}`);
    return await response.json() as unknown;
  });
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
