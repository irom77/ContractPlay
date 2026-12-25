import { SEATS } from "@contractplay/core";
import type { Seat } from "@contractplay/core";
import type { CallPerson } from "@contractplay/protocol";
import type { PlayerId, TableState } from "@contractplay/table";

/** Joins and rejoins one account may make in an hour, across tables. A shaky connection rejoins each time it drops. */
export const CALL_JOINS_PER_HOUR = 30;
export const SIGNALS_PER_WINDOW = 120;
export const SIGNAL_WINDOW_MS = 10_000;
/** A member may ask for a new relay password this long after the last one. */
export const RENEW_AFTER_MS = 10 * 60_000;

/** A socket's place in the table's call. `pending` holds it while Cloudflare issues a password, and numbers that join. */
export type CallPlace = { id: string; mic: boolean; relayAt: number; pending?: number };

/** The id others see: from the account and the page's secret, so a member cannot claim another's place. */
export async function publicCallId(accountId: string, callId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`call:${accountId}:${callId}`));
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const callSeat = (state: TableState, player: PlayerId): Seat | undefined =>
  SEATS.find((seat) => { const info = state.seats[seat]; return info.kind === "human" && info.player === player; });

/** Everyone in the call, in seat order, with the name at their seat. */
export function rosterOf(state: TableState, members: readonly { player: PlayerId; place: CallPlace }[]): CallPerson[] {
  return SEATS.flatMap((seat) => {
    const info = state.seats[seat];
    const member = info.kind === "human" ? members.find(({ player, place }) => player === info.player && !place.pending) : undefined;
    return member && info.kind === "human" ? [{ id: member.place.id, seat, name: info.name, mic: member.place.mic }] : [];
  });
}

/** Counts events in fixed windows; false once a window holds more than `limit`. */
export class WindowLimit {
  private readonly counts = new WeakMap<object, { from: number; count: number }>();
  constructor(private readonly limit: number, private readonly windowMs: number) {}
  allow(key: object, now: number): boolean {
    const known = this.counts.get(key);
    if (!known || now - known.from >= this.windowMs) { this.counts.set(key, { from: now, count: 1 }); return true; }
    known.count += 1;
    return known.count <= this.limit;
  }
}
