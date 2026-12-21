import { SEATS, impsFor, partnership, scoreContract, type Contract, type Seat, type Vulnerability } from "@contractplay/core";

/**
 * Double-dummy diagnostics that split a bot's losses into bidding and card play. A table result is compared with the
 * double-dummy par of its deal: the auction is judged by what its contract scores with double-dummy play, and each card
 * by how much it changes declarer's double-dummy trick count. Double-dummy results are optimistic for every side, so
 * these figures explain where points go; head-to-head IMP matches decide which bot is stronger.
 */

/** DDS results: `tricks[strain][seat]` with strains S, H, D, C, NT and seats N, E, S, W; par is signed for North–South. */
export type DdTable = Readonly<{ parNS: number; tricks: readonly (readonly number[])[] }>;

export type Side = "NS" | "EW";
export type AuctionCategory =
  | "par" | "gained" | "passed-out" | "overbid" | "missed-slam" | "missed-game" | "wrong-declarer" | "wrong-strain"
  | "outbid" | "bad-double" | "missed-penalty" | "missed-sacrifice" | "other";
export type SideDiagnosis = Readonly<{ category: AuctionCategory; imps: number }>;
export type AuctionDiagnosis = Readonly<{ ddTricks: number | null; ddScoreNS: number; NS: SideDiagnosis; EW: SideDiagnosis }>;
export type PlayPhase = "lead" | "early" | "late";

const STRAINS = ["spades", "hearts", "diamonds", "clubs", "notrump"] as const;
const BID_ORDER = ["clubs", "diamonds", "hearts", "spades", "notrump"] as const;
const sideOf = (seat: Seat): Side => partnership(seat);
const other = (side: Side): Side => side === "NS" ? "EW" : "NS";
const forSide = (scoreNS: number, side: Side): number => side === "NS" ? scoreNS : -scoreNS;
const rankOf = (level: number, strain: Contract["strain"]): number => level * 5 + BID_ORDER.indexOf(strain);
const gameLevel = (strain: Contract["strain"]): number => strain === "notrump" ? 3 : strain === "hearts" || strain === "spades" ? 4 : 5;
const tier = (level: number, strain: Contract["strain"]): number => level >= 6 ? 2 : level >= gameLevel(strain) ? 1 : 0;

export function ddTricks(table: DdTable, contract: Pick<Contract, "strain" | "declarer">): number {
  return table.tricks[STRAINS.indexOf(contract.strain)]![SEATS.indexOf(contract.declarer)]!;
}

type Makeable = Readonly<{ contract: Contract; score: number }>;

/** The side's best-scoring undoubled contract that makes double-dummy, optionally only those that outrank a contract. */
function bestMakeable(table: DdTable, side: Side, vulnerability: Vulnerability, above?: Contract): Makeable | undefined {
  let best: Makeable | undefined;
  for (const declarer of SEATS.filter((seat) => sideOf(seat) === side)) {
    for (const strain of STRAINS) {
      const tricks = ddTricks(table, { strain, declarer });
      const top = tricks - 6;
      if (top < 1) continue;
      for (let level = top; level >= 1; level -= 1) {
        if (above && rankOf(level, strain) <= rankOf(above.level, above.strain)) break;
        const contract: Contract = { level: level as Contract["level"], strain, declarer, doubled: 0 };
        const score = forSide(scoreContract(contract, tricks, vulnerability).score, side);
        if (!best || score > best.score) best = { contract, score };
        break; // The highest level that makes scores at least as much as any lower one.
      }
    }
  }
  return best;
}

function category(table: DdTable, contract: Contract | null, loser: Side, loserScore: number, vulnerability: Vulnerability): AuctionCategory {
  if (!contract) return "passed-out";
  const tricks = ddTricks(table, contract);
  const made = tricks >= contract.level + 6;
  if (sideOf(contract.declarer) === loser) {
    if (!made) return "overbid";
    const best = bestMakeable(table, loser, vulnerability);
    if (!best) return "other";
    const reached = tier(contract.level, contract.strain);
    const possible = tier(best.contract.level, best.contract.strain);
    if (possible === 2 && reached < 2) return "missed-slam";
    if (possible >= 1 && reached === 0) return "missed-game";
    const partner = SEATS[(SEATS.indexOf(contract.declarer) + 2) % 4]!;
    if (ddTricks(table, { strain: contract.strain, declarer: partner }) > tricks) return "wrong-declarer";
    if (best.contract.strain !== contract.strain && best.score > loserScore) return "wrong-strain";
    return "other";
  }
  if (made && contract.doubled > 0) return "bad-double";
  const outbid = bestMakeable(table, loser, vulnerability, contract);
  if (outbid && outbid.score > loserScore) return "outbid";
  return made ? "missed-sacrifice" : "missed-penalty";
}

/**
 * Judges an auction by its contract's double-dummy score against par. The side below par lost IMPs in the auction and
 * gets a category naming the likely mistake; the other side gained the same IMPs. A passed-out board is passed `null`.
 */
export function auctionDiagnosis(table: DdTable, contract: Contract | null, vulnerability: Vulnerability): AuctionDiagnosis {
  const tricks = contract ? ddTricks(table, contract) : null;
  const ddScoreNS = contract ? scoreContract(contract, tricks!, vulnerability).score : 0;
  const impsNS = impsFor(ddScoreNS - table.parNS);
  if (impsNS === 0) return { ddTricks: tricks, ddScoreNS, NS: { category: "par", imps: 0 }, EW: { category: "par", imps: 0 } };
  const loser: Side = impsNS < 0 ? "NS" : "EW";
  const lost = { category: category(table, contract, loser, forSide(ddScoreNS, loser), vulnerability), imps: -Math.abs(impsNS) };
  const gained = { category: "gained" as const, imps: Math.abs(impsNS) };
  return { ddTricks: tricks, ddScoreNS, [loser]: lost, [other(loser)]: gained } as AuctionDiagnosis;
}

/**
 * The tricks each card cost its own side. `ddAfter[0]` is declarer's double-dummy trick count before the first card
 * and `ddAfter[i + 1]` after card `i` (as DDS `AnalysePlay` reports it); cards past the end of the analysis cost nothing.
 */
export function cardLosses(ddAfter: readonly number[], players: readonly Seat[], declarer: Seat): number[] {
  return players.map((seat, index) => {
    const before = ddAfter[index], after = ddAfter[index + 1];
    if (before === undefined || after === undefined) return 0;
    const drop = before - after;
    return (sideOf(seat) === sideOf(declarer) ? drop : -drop) || 0;
  });
}

/** The opening lead, the rest of tricks 1 to 7, and tricks 8 to 13. */
export function playPhase(cardIndex: number): PlayPhase {
  return cardIndex === 0 ? "lead" : cardIndex < 28 ? "early" : "late";
}
