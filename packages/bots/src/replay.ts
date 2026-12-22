import { cardId, type Bid, type Hand, type PlayContext, type PublicBid, type Seat } from "@contractplay/core";
import type { Style } from "./auction.js";
import { beliefFrom, sampleLayouts } from "./belief.js";
import type { Layout } from "./dd/layouts.js";
import { seededRandom } from "./random.js";

/**
 * The layouts the bidding simulations judge (`simBid.ts`, `contested.ts`): deals of the unseen hands on which the
 * bidding rules would have made every call the other players made. The ranges alone (`belief.ts`) are too loose, so
 * without that check the simulations promise more than they deliver.
 */

/** The bidding rules without simulation: the call a seat makes with a hand after an auction. */
export type RuleBidder = (hand: Hand, auction: readonly PublicBid[], seat: Seat) => Promise<Bid>;

/** A 32-bit FNV-1a hash of the bidder's hand and the auction, so the same position always samples the same layouts. */
export function bidSeed(hand: Hand, auction: readonly PublicBid[], seat: Seat): number {
  const text = `${seat}|${hand.map(cardId).sort().join(",")}|${auction.map(({ seat: caller, bid }) => `${caller}:${bid}`).join(",")}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}

/**
 * Up to `samples` layouts that fit the auction and on which the rules would have made every call the other three seats
 * made, from at most `deals` dealt. The auction must hold every call from the dealer's.
 */
export async function consistentLayouts(
  hand: Hand, auction: readonly PublicBid[], seat: Seat, style: Style, rules: RuleBidder, { samples, deals }: Readonly<{ samples: number; deals: number }>
): Promise<Layout[]> {
  const context: PlayContext = { seat, hand, auction, tricks: [], currentTrick: [], played: [] };
  const belief = beliefFrom(context, style);
  const random = seededRandom(bidSeed(hand, auction, seat));
  const found: Layout[] = [];
  const batch = 100;
  for (let dealt = 0; dealt < deals && found.length < samples; dealt += batch) {
    const sample = sampleLayouts(context, belief, { count: batch, random, tries: 4000 });
    if (!sample || sample.loosened >= 2) break;
    for (const layout of sample.layouts) {
      let agrees = true;
      // The latest calls say the most about the hands, so they rule a layout out soonest.
      for (let at = auction.length - 1; at >= 0 && agrees; at -= 1) {
        const { seat: caller, bid } = auction[at]!;
        if (caller !== seat) agrees = await rules(layout[caller], auction.slice(0, at), caller) === bid;
      }
      if (agrees && found.push(layout) >= samples) break;
    }
  }
  return found;
}
