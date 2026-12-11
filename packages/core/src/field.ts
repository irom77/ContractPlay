import type { Deal, Seat } from "./cards.js";
import { applyAction, createGameState, type Contract, type GameState } from "./game.js";
import type { GameAction } from "./history.js";
import { scoreContract } from "./scoring.js";
import type { Vulnerability } from "./types.js";

/** The largest Multiplicity a traveller row may carry; anything larger is treated as invalid. */
export const MAX_MULTIPLICITY = 1000;

/** One result on a board's traveller. `nsScore` is undefined when unknown or irrelevant; `contract` is PBN text such as "4S", "3NTX" or "Pass". */
export type TravellerRow = Readonly<{
  nsScore?: number;
  contract?: string;
  declarer?: Seat;
  tricks?: number;
  multiplicity: number;
  artificial: boolean;
}>;

/** Where a replayed deal came from: the first play, and the result the field row was first recorded with. */
export type ReplayInfo = Readonly<{ dealId: string; firstPlayedAt: number; original: TravellerRow; rescored: boolean }>;

/** A board as played elsewhere: the deal, how the original table played it, and the field's results. */
export type HandRecord = Readonly<{
  board?: string;
  event?: string;
  scoring?: string;
  dealer: Seat;
  vulnerability: Vulnerability;
  deal: Deal;
  /** Expected number of scored field tables when the archive shows uneven board counts. */
  expectedFieldCount?: number;
  /** PBN OptimumScore in North-South score units, when supplied by the archive. */
  doubleDummyPar?: number;
  /** Record status survives PBN imports, board-set backups, and replay. */
  invalidated?: boolean;
  miniBridge?: boolean;
  flags?: readonly string[];
  original?: readonly GameAction[];
  field: readonly TravellerRow[];
  replay?: ReplayInfo;
}>;

const STRAIN_LETTERS = { clubs: "C", diamonds: "D", hearts: "H", spades: "S", notrump: "NT" } as const;

/** PBN-style contract text such as "4S", "3NTX" or "6HXX"; "Pass" when nothing was bid. */
export function contractText(contract: Contract | undefined): string {
  if (!contract) return "Pass";
  return `${contract.level}${STRAIN_LETTERS[contract.strain]}${["", "X", "XX"][contract.doubled]}`;
}

/** The contract for PBN-style text and its declarer; undefined for "Pass" or text that is not a contract. */
export function parseContractText(text: string, declarer: Seat | undefined): Contract | undefined {
  const match = /^([1-7])(NT|[CDHS])(XX|X)?$/i.exec(text.trim());
  if (!match || !declarer) return undefined;
  const letter = match[2]!.toUpperCase();
  const strain = (Object.keys(STRAIN_LETTERS) as (keyof typeof STRAIN_LETTERS)[]).find((key) => STRAIN_LETTERS[key] === letter)!;
  return { level: Number(match[1]) as Contract["level"], strain, declarer, doubled: (match[3]?.length ?? 0) as Contract["doubled"] };
}

/** The row with its North-South score recomputed for a vulnerability; unchanged for passed-out, artificial or incomplete rows. */
export function rescoreRow(row: TravellerRow, vulnerability: Vulnerability): TravellerRow {
  if (row.artificial || row.tricks === undefined) return row;
  const contract = row.contract === undefined ? undefined : parseContractText(row.contract, row.declarer);
  if (!contract) return row;
  return { ...row, nsScore: scoreContract(contract, row.tricks, vulnerability).score };
}

export type FieldMethod = "matchpoints" | "butler" | "butler-2" | "cross";

/** A player's result against the field, always from the player's own side. */
export type FieldComparison = Readonly<{
  method: FieldMethod;
  count: number;
  matchpoints: Readonly<{ points: number; top: number; percentage: number; neuberg: boolean }>;
  butler: Readonly<{ datum: number; imps: number }>;
  cross: Readonly<{ total: number; perComparison: number }>;
}>;

/** Lower bounds of the Law 78B IMP scale; the first is worth 1 IMP, the last 24. */
const IMP_THRESHOLDS = [
  20, 50, 90, 130, 170, 220, 270, 320, 370, 430, 500, 600, 750, 900, 1100, 1300, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000
] as const;

/** IMPs for a point difference, signed like the difference. */
export function impsFor(difference: number): number {
  const size = Math.abs(difference);
  const imps = IMP_THRESHOLDS.filter((threshold) => threshold <= size).length;
  return difference < 0 ? -imps : imps;
}

/** North-South scores that count, each repeated by its multiplicity; artificial and unscored rows are left out. */
export function fieldScores(rows: readonly TravellerRow[]): number[] {
  return rows.flatMap((row) =>
    row.artificial || row.nsScore === undefined ? [] : Array<number>(row.multiplicity).fill(row.nsScore)
  );
}

/** The comparison a PBN Scoring tag asks for; anything unrecognised is matchpoints. */
export function fieldMethod(scoring: string | undefined): FieldMethod {
  const tokens = (scoring ?? "").toLowerCase().split(/[;,\s]+/).filter(Boolean);
  if (tokens.some((token) => token.startsWith("cross"))) return "cross";
  if (tokens.includes("butler-2")) return "butler-2";
  return tokens.some((token) => token === "imp" || token === "butler") ? "butler" : "matchpoints";
}

/** Rounds to the nearest 10, halves away from zero. */
const roundToTen = (value: number): number => (Math.sign(value) * Math.round(Math.abs(value) / 10) * 10) || 0;

/** Compares a score with the field; undefined when the field has no real scores. The player's score counts as an extra table in matchpoints. */
export function compareWithField(
  rows: readonly TravellerRow[],
  nsScore: number,
  side: "NS" | "EW",
  method: FieldMethod,
  expectedFieldCount?: number
): FieldComparison | undefined {
  const sign = side === "NS" ? 1 : -1;
  const counted = rows
    .filter((row) => !row.artificial && row.nsScore !== undefined)
    .map((row) => ({ score: sign * row.nsScore!, weight: row.multiplicity }));
  const count = counted.reduce((sum, { weight }) => sum + weight, 0);
  if (count === 0) return undefined;
  const mine = sign * nsScore;
  const rawPoints = counted.reduce((sum, { score, weight }) => sum + weight * (score < mine ? 2 : score === mine ? 1 : 0), 0);
  const neuberg = method === "matchpoints" && expectedFieldCount !== undefined && expectedFieldCount > count;
  const expected = neuberg ? expectedFieldCount! + 1 : count + 1;
  const actual = count + 1;
  const points = neuberg ? (rawPoints * expected + expected - actual) / actual : rawPoints;
  const top = 2 * (expected - 1);
  let datumTotal = counted.reduce((sum, { score, weight }) => sum + score * weight, 0);
  let datumCount = count;
  if (method === "butler-2" && count > 2) {
    const { lowest, highest } = counted.reduce(({ lowest: low, highest: high }, { score }) => ({ lowest: Math.min(low, score), highest: Math.max(high, score) }), { lowest: Infinity, highest: -Infinity });
    datumTotal -= lowest + highest;
    datumCount -= 2;
  }
  const datum = roundToTen(datumTotal / datumCount);
  const total = counted.reduce((sum, { score, weight }) => sum + weight * impsFor(mine - score), 0);
  return {
    method,
    count,
    matchpoints: { points, top, percentage: (100 * points) / top, neuberg },
    butler: { datum, imps: impsFor(mine - datum) },
    cross: { total, perComparison: total / count }
  };
}

/** The game after the original table's actions, or undefined when there are none or one is rejected. */
export function replayOriginal(record: HandRecord): GameState | undefined {
  if (!record.original || record.original.length === 0) return undefined;
  let state = createGameState(record);
  for (const action of record.original) {
    const result = applyAction(state, action);
    if (!result.ok) return undefined;
    state = result.state;
  }
  return state;
}
