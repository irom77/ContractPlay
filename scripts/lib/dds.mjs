// Loads bridge-dds (a client dependency) in Node 24 for offline analysis scripts.
import { registerHooks } from "node:module";
import { RANKS, SEATS, SUITS } from "../../packages/core/dist/index.js";

// bridge-dds 1.4 ships an extensionless relative ESM import.
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === "./lib/dds" ? "./lib/dds.js" : specifier, context);
}});
const api = await import("../../apps/client/node_modules/bridge-dds/dist/api.js");
hook.deregister();

export const dds = new api.Dds(await api.loadDds());
export const { Direction, Vulnerable } = api;
export const DDS_SOURCE = "bridge-dds-1.4.0";
/** DDS trump index: S, H, D, C, NT. */
export const ddsStrains = [...SUITS, "notrump"];
export const direction = { north: Direction.North, east: Direction.East, south: Direction.South, west: Direction.West };
export const vulnerable = { None: Vulnerable.None, Both: Vulnerable.Both, NS: Vulnerable.NorthSouth, EW: Vulnerable.EastWest };
export const cardCode = (card) => card.suit[0].toUpperCase() + card.rank;

/** The PBN deal DDS reads: North first, S.H.D.C suits, ranks descending (as `apps/client/src/ddsDeal.ts`). */
export function ddsDeal(deal) {
  return "N:" + SEATS.map((seat) => SUITS.map((suit) => deal[seat].filter((card) => card.suit === suit)
    .sort((a, b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank)).map((card) => card.rank).join("")).join(".")).join(" ");
}

/**
 * The bots' `DoubleDummySolver` on WASM DDS, for offline runs of the `sim` engine. `stats.ms` and `stats.solves` count
 * the time spent, so a benchmark can report it.
 */
export function ddsSolver(stats = { ms: 0, solves: 0 }) {
  return {
    stats,
    async scoreCards(positions, options = {}) {
      return positions.map((position) => {
        const trick = [0, 1, 2].map((slot) => position.currentTrick[slot]?.card);
        const started = performance.now();
        const solved = dds.SolveBoardPBN({ trump: position.trump ? SUITS.indexOf(position.trump) : 4, first: SEATS.indexOf(position.leader),
          currentTrickSuit: trick.map((card) => card ? SUITS.indexOf(card.suit) : 0),
          currentTrickRank: trick.map((card) => card ? RANKS.indexOf(card.rank) + 2 : 0),
          remainCards: ddsDeal(position.hands) }, -1, options.best ? 1 : 3, 1);
        stats.ms += performance.now() - started;
        stats.solves += 1;
        const scores = new Map();
        for (let card = 0; card < solved.cards; card += 1) {
          const ranks = [solved.rank[card], ...[...Array(15).keys()].filter((rank) => solved.equals[card] & (1 << rank))];
          for (const rank of ranks) scores.set(`${SUITS[solved.suit[card]]}:${RANKS[rank - 2]}`, solved.score[card]);
        }
        return scores;
      });
    }
  };
}
