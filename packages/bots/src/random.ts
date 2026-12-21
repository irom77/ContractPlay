import { cardId, type Card, type PlayContext } from "@contractplay/core";

/**
 * Repeatable randomness for bots that sample. A bot seeds it from what it can see, so the same position always gives
 * the same choice: replays, snapshot tests and benchmark runs repeat exactly, and the seed cannot depend on hidden cards.
 */

/** A linear congruential generator (the constants of `scripts/lead-sample.mjs`), returning values in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const sorted = (cards: readonly Card[] | undefined): string => (cards ?? []).map(cardId).sort().join(",");

/** A 32-bit FNV-1a hash of everything the player to act can see. Cards a player holds are hashed in a fixed order. */
export function contextSeed(context: PlayContext): number {
  const tricks = context.tricks
    ? context.tricks.map((trick) => trick.map(({ seat, card }) => `${seat}:${cardId(card)}`).join(",")).join("/")
    : (context.played ?? []).map(cardId).join(",");
  const text = [
    context.seat,
    sorted(context.hand),
    sorted(context.visibleHand),
    (context.auction ?? []).map(({ seat, bid }) => `${seat}:${bid}`).join(","),
    tricks,
    context.currentTrick.map(({ seat, card }) => `${seat}:${cardId(card)}`).join(","),
    context.contract ? `${context.contract.level}${context.contract.strain}${context.contract.doubled}${context.contract.declarer}` : `${context.trump ?? ""}${context.declarer ?? ""}`,
    context.dealer ?? "",
    context.vulnerability ?? ""
  ].join("|");
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}
