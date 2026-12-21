import { SEATS, partnership } from "@contractplay/core";
import type { Contract, Vulnerability } from "@contractplay/core";
import { auctionDiagnosis, type AuctionCategory, type BenchmarkTableAssignment, type Side } from "@contractplay/benchmark";
import type { DuplicateSessionBoard } from "@contractplay/table";
import { isRecord } from "./deal-input.js";

const source = "bridge-dds-1.4.0";
/**
 * v2 judges the auction for each seat's partnership against par: a signed point gap, its IMPs, and a category naming
 * the likely mistake (`auctionDiagnosis` in `@contractplay/benchmark`). v1 rows stored |score - par| for every seat.
 */
export const DD_METRIC_VERSION = "dd-metrics-v2";
const maxTableResults = 128;
// D1 bound strings are large enough, but keep each JSON payload well below the statement limits.
const metricRowsPerStatement = 256;
type Baseline = Readonly<{ source: typeof source; parNS: number; tricks: number[][] }>;
type SideOutcome = Readonly<{ gap: number; imps: number; category: AuctionCategory }>;

export function parseBaseline(input: unknown): Baseline | null {
  if (!isRecord(input) || input.source !== source || typeof input.parNS !== "number" ||
    !Number.isSafeInteger(input.parNS) || Math.abs(input.parNS) > 7600 || input.parNS % 10 !== 0 ||
    !Array.isArray(input.tricks) || input.tricks.length !== 5 ||
    !input.tricks.every((row) => Array.isArray(row) && row.length === 4 &&
      row.every((n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 13))) return null;
  return { source, parNS: input.parNS, tricks: input.tricks as number[][] };
}

/** The auction for each partnership against par, and declarer's tricks against the contract's double-dummy tricks. */
export function diagnosticOutcome(baseline: Omit<Baseline, "source">, contract: Contract | null, tricks: number | null, vulnerability: Vulnerability) {
  if (contract && tricks === null) throw new Error("A completed contract requires a trick result");
  const diagnosis = auctionDiagnosis(baseline, contract, vulnerability);
  const gapNS = diagnosis.ddScoreNS - baseline.parNS;
  const side = (name: Side, gap: number): SideOutcome => ({ gap, imps: diagnosis[name].imps, category: diagnosis[name].category });
  const auction = { NS: side("NS", gapNS), EW: side("EW", -gapNS || 0) };
  if (!contract) return { auction, declarerShortfall: null, defenseTricksPrevented: null };
  const shortfall = diagnosis.ddTricks! - tricks!;
  return { auction, declarerShortfall: shortfall, defenseTricksPrevented: shortfall };
}

export async function analysisBoard(db: D1Database, job: string, index: number) {
  const row = await db.prepare(`SELECT b.board_number AS number, b.dealer, b.vulnerability, b.deal_json AS deal,
    d.baseline_id AS analyzed FROM benchmark_boards b JOIN benchmark_jobs j ON j.id = b.job_id
    LEFT JOIN benchmark_dd_baselines d ON d.job_id=b.job_id AND d.board_index=b.board_index
    WHERE b.job_id=? AND b.board_index=? AND j.status='completed'`).bind(job, index)
    .first<{ number: number; dealer: DuplicateSessionBoard["dealer"]; vulnerability: Vulnerability; deal: string | null; analyzed: string | null }>();
  if (!row) return null;
  if (row.analyzed) return { analyzed: true };
  if (!row.deal) return null;
  return { analyzed: false, board: { number: row.number, dealer: row.dealer, vulnerability: row.vulnerability, deal: JSON.parse(row.deal) } };
}

type AnalyzedRow = { baselineId: string; parNS: number; tricksJson: string; tableIndex: number; contract: string | null;
  tricks: number | null; assignments: string; finishedAt: number; vulnerability: Vulnerability };

/**
 * Rewrites the current-version metric rows for a completed job's analyzed boards (one board, or all of them) from the
 * stored baselines and released results. Compaction keeps both, so old jobs can be refreshed after a metric change.
 * Three D1 statements whatever the job's size. Returns the number of table results measured.
 */
export async function refreshMetrics(db: D1Database, job: string, index?: number): Promise<number> {
  const { results } = await db.prepare(`SELECT d.baseline_id AS baselineId, d.par_ns AS parNS, d.tricks_json AS tricksJson,
    r.table_index AS tableIndex, r.contract_json AS contract, r.tricks, t.seats_json AS assignments,
    r.completed_at AS finishedAt, b.vulnerability
    FROM benchmark_dd_baselines d JOIN benchmark_jobs j ON j.id=d.job_id
    JOIN benchmark_boards b ON b.job_id=d.job_id AND b.board_index=d.board_index
    JOIN benchmark_results r ON r.job_id=d.job_id AND r.board_index=d.board_index
    JOIN benchmark_table_assignments t ON t.job_id=r.job_id AND t.table_index=r.table_index
    WHERE d.job_id=?1 AND (?2 IS NULL OR d.board_index=?2) AND j.status='completed' AND r.released_at IS NOT NULL
    ORDER BY d.board_index, r.table_index`).bind(job, index ?? null).all<AnalyzedRow>();
  const rows = results.flatMap((result) => {
    const contract = result.contract ? JSON.parse(result.contract) as Contract : null;
    const assignments = JSON.parse(result.assignments) as BenchmarkTableAssignment;
    const outcome = diagnosticOutcome({ parNS: result.parNS, tricks: JSON.parse(result.tricksJson) }, contract, result.tricks, result.vulnerability);
    return SEATS.map((seat) => {
      const auction = outcome.auction[partnership(seat)];
      return {
        baselineId: result.baselineId, tableIndex: result.tableIndex, profileId: assignments[seat].profileId,
        version: assignments[seat].version, finishedAt: result.finishedAt,
        auctionGap: auction.gap, auctionImps: auction.imps, auctionCategory: auction.category,
        declarerShortfall: contract?.declarer === seat ? outcome.declarerShortfall : null,
        defenseExcess: contract && partnership(seat) !== partnership(contract.declarer) ? outcome.defenseTricksPrevented : null
      };
    });
  });
  const statements = [];
  for (let start = 0; start < rows.length; start += metricRowsPerStatement) {
    statements.push(db.prepare(`INSERT INTO benchmark_dd_metrics (baseline_id, table_index, profile_id, version, finished_at,
        metric_version, auction_gap, auction_imps, auction_category, declarer_shortfall, defense_excess)
      SELECT value->>'$.baselineId', value->>'$.tableIndex', value->>'$.profileId', value->>'$.version', value->>'$.finishedAt',
        ?2, value->>'$.auctionGap', value->>'$.auctionImps', value->>'$.auctionCategory',
        value->>'$.declarerShortfall', value->>'$.defenseExcess' FROM json_each(?1) WHERE true
      ON CONFLICT (baseline_id, table_index, profile_id, version) DO UPDATE SET finished_at=excluded.finished_at,
        metric_version=excluded.metric_version, auction_gap=excluded.auction_gap, auction_imps=excluded.auction_imps,
        auction_category=excluded.auction_category, declarer_shortfall=excluded.declarer_shortfall,
        defense_excess=excluded.defense_excess`).bind(JSON.stringify(rows.slice(start, start + metricRowsPerStatement)), DD_METRIC_VERSION));
  }
  if (statements.length) await db.batch(statements);
  return results.length;
}

export async function recordAnalysis(db: D1Database, job: string, index: number, baseline: Baseline) {
  const released = await db.prepare(`SELECT COUNT(*) AS count FROM benchmark_results r JOIN benchmark_jobs j ON r.job_id=j.id
    WHERE r.job_id=? AND r.board_index=? AND j.status='completed' AND r.released_at IS NOT NULL`).bind(job, index).first<number>("count");
  if (!released) return "missing";
  const id = crypto.randomUUID();
  const board = await db.batch<{ source: string; parNS: number; tricks: string }>([
    db.prepare(`INSERT INTO benchmark_dd_baselines (job_id, board_index, baseline_id, source, par_ns, tricks_json)
      SELECT job_id, board_index, ?3, ?4, ?5, ?6 FROM benchmark_boards WHERE job_id=?1 AND board_index=?2 AND deal_json IS NOT NULL
      ON CONFLICT DO NOTHING`).bind(job, index, id, source, baseline.parNS, JSON.stringify(baseline.tricks)),
    db.prepare(`SELECT source, par_ns AS parNS, tricks_json AS tricks FROM benchmark_dd_baselines
      WHERE job_id=? AND board_index=?`).bind(job, index)
  ]);
  const saved = board[1]?.results[0];
  if (!saved) return "missing";
  if (saved.source !== source || saved.parNS !== baseline.parNS || saved.tricks !== JSON.stringify(baseline.tricks)) return "conflict";
  await refreshMetrics(db, job, index);
  return board[0]!.meta.changes ? "created" : "existing";
}

export async function profileDiagnostics(db: D1Database, profile: string, version: string) {
  const sample = `WITH sample AS (SELECT auction_gap, auction_imps, auction_category, declarer_shortfall, defense_excess
    FROM benchmark_dd_metrics WHERE profile_id=?1 AND version=?2 AND metric_version=?3
    ORDER BY finished_at DESC, baseline_id, table_index LIMIT ?4)`;
  const [summary, losses] = await db.batch([
    db.prepare(`${sample} SELECT COUNT(*) AS count, AVG(auction_imps) AS meanImps, AVG(MAX(0, -auction_imps)) AS lostImps,
      AVG(auction_gap) AS meanGap, COUNT(declarer_shortfall) AS declarerCount, AVG(declarer_shortfall) AS meanShortfall,
      COUNT(defense_excess) AS defenseCount, AVG(defense_excess) AS meanExcess FROM sample`)
      .bind(profile, version, DD_METRIC_VERSION, maxTableResults),
    db.prepare(`${sample} SELECT auction_category AS category, COUNT(*) AS count, SUM(auction_imps) AS imps FROM sample
      WHERE auction_imps < 0 GROUP BY auction_category ORDER BY SUM(auction_imps), auction_category`)
      .bind(profile, version, DD_METRIC_VERSION, maxTableResults)
  ]);
  const row = summary!.results[0] as { count: number; meanImps: number | null; lostImps: number | null; meanGap: number | null;
    declarerCount: number; meanShortfall: number | null; defenseCount: number; meanExcess: number | null };
  return { source, metricVersion: DD_METRIC_VERSION, maxTableResults, analyzedTableResults: row.count,
    auction: { samples: row.count, meanImpsVsPar: row.meanImps, impsLostPerTable: row.lostImps, meanPointsVsPar: row.meanGap,
      losses: losses!.results as { category: AuctionCategory; count: number; imps: number }[] },
    declarer: { samples: row.declarerCount, meanTricksBelowOptimum: row.meanShortfall },
    defense: { samples: row.defenseCount, meanTricksPreventedVsDoubleDummy: row.meanExcess } };
}
