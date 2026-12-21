import type { Bid, Hand, PublicBid, Seat } from "@contractplay/core";
import { createView, evaluate, isSuit, levelOf, rank, toBid, type Letter, type Style, type Token } from "./auction.js";

/**
 * Calls for two passes the rule bots make with a strong hand, which the conformance check (`scripts/bid-conformance.mjs`)
 * finds outside what a pass means:
 * - a defender with 17 or more points passing the opponents' one-level opening, the only bid so far;
 * - opener with 18 or more passing partner's 1NT response.
 * Returns undefined when neither applies.
 */
export function strongPass(hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style): Bid | undefined {
  const h = evaluate(hand);
  const v = createView(auction, seat, style, "expert");
  const { tokens } = v;
  const legal = (token: Token | undefined): Bid | undefined => token && token !== "P" && v.legal(token) ? toBid(token) : undefined;
  const opening = tokens[0];
  if (!opening || h.hcp < 17) return undefined;
  const bids = tokens.filter((token) => token !== "P");

  // Over the opponents' one-level suit opening, with nothing else bid.
  if (!v.opened && bids.length === 1 && levelOf(opening) === 1 && isSuit(opening[1])) {
    const theirs = opening[1] as Letter;
    if (h.balanced && h.hcp <= 18 && h.stopper(theirs)) return legal("1N") ?? legal("X");
    const long = h.byLength.find((suit) => suit !== theirs && h[suit] >= 5);
    const overcall = long && v.cheapest(long);
    if (overcall && levelOf(overcall) <= 2 && !h.balanced) return legal(overcall) ?? legal("X");
    return legal("X");
  }

  // Opener after 1x – (pass) – 1NT – (pass).
  if (v.opened && tokens.length === 4 && tokens[1] === "P" && tokens[2] === "1N" && tokens[3] === "P" && levelOf(opening) === 1 && isSuit(opening[1])) {
    const opened = opening[1] as Letter;
    if (h[opened] >= 6 && rank(`3${opened}`) > rank("1N")) return legal(h.hcp >= 19 && (opened === "H" || opened === "S") ? `4${opened}` : `3${opened}`);
    return legal(h.hcp >= 19 ? "3N" : "2N");
  }
  return undefined;
}
