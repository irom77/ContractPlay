// Offline bot strength harness (Phase 1 of docs/superpowers/plans/2026-12-20-stronger-bots.md). Run after pnpm build:
//   node scripts/bot-bench.mjs [--boards 200] [--seed 20261220] [--candidate expert:SAYC] [--baseline advanced:SAYC]
//                              [--mode full|play|bid] [--out report.json] [--rows]
//                              [--samples 20] [--weight 2] [--margin 0.1,0.25] [--bid-samples 20] [--bid-margin 0.5] [--bid-sim both|candidate] [--contested both|candidate|off] [--skip-equal]
// A bot is skill:style[:aggression[:engine]], with engine rules (default) or sim. Each board is played at two tables: the candidate sits North–South at table A and
// East–West at table B. Modes: full plays both auctions and both hands; play gives both tables the baseline's auction so
// only card play differs; bid scores both auctions by double-dummy tricks so only bidding differs. IMPs are the
// candidate's. Double-dummy analysis (bridge-dds) sees all hands here only, after each board is over.
// A sim bot plays by sampling (PIMC) with WASM DDS; --samples, --weight and --margin set its PimcOptions. It also
// judges game and slam by simulation; --bid-samples and --bid-margin set its SimBidOptions, and --bid-sim candidate
// keeps the baseline's sim bots to rules bidding (to measure the simulated bidding in real play). --contested does the
// same for the competitive decisions, or turns them off for both. With --skip-equal, a
// board whose two auctions are the same is not played (both tables score the double-dummy result, 0 IMPs): use it only
// when both engines play alike, so identical auctions would give identical play.
// The same arguments always give the same JSON; timing goes to stderr.
import { writeFileSync } from "node:fs";
import { SEATS, applyAction, createDeck, createGameState, contractText, deal, impsFor, partnership, playContextFor, shuffle, tricksWonBySide } from "../packages/core/dist/index.js";
import { PIMC_DEFAULTS, SIM_BID_DEFAULTS, createBot, seededRandom } from "../packages/bots/dist/index.js";
import { auctionDiagnosis, cardLosses, ddTricks, playPhase } from "../packages/benchmark/dist/index.js";
import { DDS_SOURCE, cardCode, dds, ddsDeal, ddsSolver, ddsStrains, direction, vulnerable } from "./lib/dds.mjs";

const SCHEMA = "contractplay-bot-bench-v1";
const options = { boards: "200", seed: "20261220", candidate: "expert:SAYC", baseline: "advanced:SAYC", mode: "full", out: "", rows: false,
  samples: String(PIMC_DEFAULTS.samples), weight: String(PIMC_DEFAULTS.contractWeight), margin: `${PIMC_DEFAULTS.margin.declarer},${PIMC_DEFAULTS.margin.defender}`,
  "bid-samples": String(SIM_BID_DEFAULTS.samples), "bid-margin": String(SIM_BID_DEFAULTS.margin), "bid-sim": "both", contested: "both", "skip-equal": false };
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index].replace(/^--/, "");
  if (!(flag in options)) throw Error(`Unknown option --${flag}`);
  options[flag] = typeof options[flag] === "boolean" ? true : process.argv[++index];
}
const boardCount = Number(options.boards), seed = Number(options.seed);
if (!Number.isInteger(boardCount) || boardCount < 1 || !Number.isInteger(seed)) throw Error("--boards and --seed must be integers");
if (!["full", "play", "bid"].includes(options.mode)) throw Error("--mode must be full, play or bid");

function parseBot(text) {
  const [skill, biddingStyle = "SAYC", aggression = "normal", engine = "rules"] = text.split(":");
  if (!["beginner", "intermediate", "advanced", "expert"].includes(skill) || !["SAYC", "2/1"].includes(biddingStyle) ||
    !["conservative", "normal", "aggressive"].includes(aggression) || !["rules", "sim"].includes(engine)) throw Error(`Bad bot ${text}`);
  return { skill, biddingStyle, aggression, engine };
}
const engines = { candidate: parseBot(options.candidate), baseline: parseBot(options.baseline) };
const [declarerMargin, defenderMargin] = options.margin.split(",").map(Number);
const pimc = { samples: Number(options.samples), contractWeight: Number(options.weight), margin: { declarer: declarerMargin, defender: defenderMargin } };
if (!Number.isInteger(pimc.samples) || pimc.samples < 1 || [pimc.contractWeight, declarerMargin, defenderMargin].some((value) => !Number.isFinite(value))) {
  throw Error("--samples must be a positive integer, --weight a number and --margin two numbers");
}
const simBid = { samples: Number(options["bid-samples"]), margin: Number(options["bid-margin"]) };
if (!["both", "candidate"].includes(options["bid-sim"])) throw Error("--bid-sim must be both or candidate");
if (!["both", "candidate", "off"].includes(options.contested)) throw Error("--contested must be both, candidate or off");
if (!Number.isInteger(simBid.samples) || simBid.samples < 1 || !Number.isFinite(simBid.margin)) throw Error("--bid-samples must be a positive integer and --bid-margin a number");
/** The solver the sim engine samples with; its time is reported on stderr only. */
const solver = ddsSolver();
/** Seats for a table: which engine plays North–South. */
const seating = (ns) => Object.fromEntries(SEATS.map((seat) => [seat, partnership(seat) === "NS" ? ns : ns === "candidate" ? "baseline" : "candidate"]));
const botsFor = (seats) => Object.fromEntries(SEATS.map((seat) => {
  const partner = SEATS[(SEATS.indexOf(seat) + 2) % 4];
  return [seat, Object.assign(createBot({ ...engines[seats[seat]], partnerSkill: engines[seats[partner]].skill }, { doubleDummy: solver, pimc, simBid: seats[seat] === "baseline" && options["bid-sim"] === "candidate" ? false : simBid,
    ...(options["bid-sim"] === "candidate" && seats[seat] === "baseline" || options.contested === "off" || options.contested === "candidate" && seats[seat] === "baseline" ? { contested: false } : {}) }), { engineName: seats[seat] })];
}));

function advance(state, action) {
  const result = applyAction(state, action);
  if (!result.ok) throw Error(`Illegal ${action.type} by ${action.seat}: ${result.error.message}`);
  return result.state;
}
async function bidOut(state, bots) {
  while (state.phase === "auction") {
    const seat = state.currentActor;
    state = advance(state, { type: "bid", seat, bid: await bots[seat].chooseBid(state.hands[seat], state.auction, seat, state.vulnerability) });
  }
  return state;
}
/** Milliseconds each engine spent choosing each card, reported on stderr only. */
const cardTimes = { candidate: [], baseline: [] };
async function playOut(state, bots) {
  const plays = [];
  while (state.phase === "play") {
    const seat = state.currentActor;
    const started = performance.now();
    const card = await bots[seat].chooseCard(playContextFor(state, seat));
    cardTimes[bots[seat].engineName]?.push(performance.now() - started);
    plays.push({ seat, card });
    state = advance(state, { type: "play", seat, card });
  }
  return { state, plays };
}

/** Declarer's double-dummy tricks before the first card and after each card, checked against the DD table. */
function analysePlay(cards, contract, plays, table) {
  const first = SEATS[(SEATS.indexOf(contract.declarer) + 1) % 4];
  const { tricks } = dds.AnalysePlayPBN({ trump: ddsStrains.indexOf(contract.strain), first: SEATS.indexOf(first),
    currentTrickSuit: [0, 0, 0], currentTrickRank: [0, 0, 0], remainCards: cards }, { cards: plays.map(({ card }) => cardCode(card)).join("") });
  if (tricks[0] !== ddTricks(table, contract)) throw Error(`AnalysePlay start ${tricks[0]} disagrees with the DD table`);
  return tricks;
}

/** One table: its result, and each side's auction and card-play diagnosis. */
async function playTable(board, seats, table, cards, given, bid, skipPlay = false) {
  const bots = botsFor(seats);
  const auctioned = given ?? bid ?? await bidOut(createGameState(board), bots);
  const contract = auctioned.contract ?? null;
  const diagnosis = auctionDiagnosis(table, contract, board.vulnerability);
  const row = { ns: seats.north, declarerSide: contract ? partnership(contract.declarer) : null, contract: contract ? contractText(contract) + contract.declarer[0].toUpperCase() : "Pass",
    ddTricks: diagnosis.ddTricks, ddScoreNS: diagnosis.ddScoreNS, auction: given ? null : { NS: diagnosis.NS, EW: diagnosis.EW } };
  if (!contract || options.mode === "bid" || skipPlay) return { ...row, scoreNS: options.mode === "bid" || skipPlay ? diagnosis.ddScoreNS : 0 };
  const { state, plays } = await playOut(auctioned, bots);
  const ddAfter = analysePlay(cards, contract, plays, table);
  const losses = cardLosses(ddAfter, plays.map(({ seat }) => seat), contract.declarer);
  const won = tricksWonBySide(state)[partnership(contract.declarer) === "NS" ? "ns" : "ew"];
  const loss = { lead: 0, early: 0, late: 0 };
  const bySide = { NS: { ...loss }, EW: { ...loss } };
  plays.forEach(({ seat }, index) => { bySide[partnership(seat)][playPhase(index)] += losses[index]; });
  return { ...row, tricks: won, shortfall: diagnosis.ddTricks - won, scoreNS: state.score.score, cardLoss: bySide };
}

function bootstrap(values, rounds = 2000) {
  const random = seededRandom(seed ^ 0x9e3779b9);
  const means = [];
  for (let round = 0; round < rounds; round += 1) {
    let total = 0;
    for (let index = 0; index < values.length; index += 1) total += values[Math.floor(random() * values.length)];
    means.push(total / values.length);
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(rounds * 0.025)], means[Math.floor(rounds * 0.975)]];
}
const round = (value, places = 3) => value === null ? null : Number(value.toFixed(places));

const started = Date.now();
const random = seededRandom(seed);
const rows = [];
let skipped = 0;
for (let index = 0; index < boardCount; index += 1) {
  const board = { deal: deal(shuffle(createDeck(), random)), dealer: SEATS[index % 4],
    vulnerability: ["None", "NS", "EW", "Both"][(index + Math.floor(index / 4)) % 4] };
  const cards = ddsDeal(board.deal);
  const { resTable } = dds.CalcDDTablePBN({ cards });
  const table = { parNS: dds.DealerPar({ resTable }, direction[board.dealer], vulnerable[board.vulnerability]).score, tricks: resTable };
  const given = options.mode === "play" ? await bidOut(createGameState(board), botsFor(Object.fromEntries(SEATS.map((seat) => [seat, "baseline"])))) : undefined;
  let tables;
  if (options["skip-equal"] && options.mode === "full") {
    const bids = [await bidOut(createGameState(board), botsFor(seating("candidate"))), await bidOut(createGameState(board), botsFor(seating("baseline")))];
    const same = bids[0].auction.map(({ bid }) => bid).join() === bids[1].auction.map(({ bid }) => bid).join();
    tables = [await playTable(board, seating("candidate"), table, cards, undefined, bids[0], same), await playTable(board, seating("baseline"), table, cards, undefined, bids[1], same)];
    if (same) skipped += 1;
  } else tables = [await playTable(board, seating("candidate"), table, cards, given), await playTable(board, seating("baseline"), table, cards, given)];
  rows.push({ board: index + 1, dealer: board.dealer, vulnerability: board.vulnerability, parNS: table.parNS,
    ...(given ? { auction: given.contract ? contractText(given.contract) + given.contract.declarer[0].toUpperCase() : "Pass" } : {}),
    imps: impsFor(tables[0].scoreNS - tables[1].scoreNS), tables });
  if ((index + 1) % 25 === 0) process.stderr.write(`${index + 1}/${boardCount} boards, ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
}

function engineSummary(engine) {
  const sides = rows.flatMap((row) => row.tables.flatMap((tableRow) => ["NS", "EW"].map((side) => ({ row, tableRow, side,
    engine: side === "NS" ? tableRow.ns : tableRow.ns === "candidate" ? "baseline" : "candidate" }))))
    .filter((entry) => entry.engine === engine);
  const categories = {};
  let auctionImps = 0, auctionSides = 0;
  for (const { tableRow, side } of sides) {
    if (!tableRow.auction) continue;
    auctionSides += 1;
    const { category, imps } = tableRow.auction[side];
    if (imps < 0) {
      auctionImps += imps;
      categories[category] ??= { count: 0, imps: 0 };
      categories[category].count += 1;
      categories[category].imps += imps;
    }
  }
  const role = (declaring) => {
    const played = sides.filter(({ tableRow, side }) => tableRow.cardLoss && (tableRow.declarerSide === side) === declaring);
    const per = (phase) => played.length ? round(played.reduce((total, { tableRow, side }) => total + tableRow.cardLoss[side][phase], 0) / played.length) : null;
    const total = played.length ? round(played.reduce((sum, { tableRow, side }) => sum + Object.values(tableRow.cardLoss[side]).reduce((a, b) => a + b, 0), 0) / played.length) : null;
    return { hands: played.length, tricksLostPerHand: total, lead: per("lead"), early: per("early"), late: per("late"),
      ...(declaring ? { meanShortfall: played.length ? round(played.reduce((sum, { tableRow }) => sum + tableRow.shortfall, 0) / played.length) : null } : {}) };
  };
  return {
    bot: options[engine],
    auction: auctionSides ? { sides: auctionSides, impsLostPerSide: round(-auctionImps / auctionSides),
      losses: Object.fromEntries(Object.entries(categories).sort(([, a], [, b]) => a.imps - b.imps)) } : null,
    declarer: role(true), defence: role(false)
  };
}

const imps = rows.map((row) => row.imps);
const report = {
  schema: SCHEMA, dds: DDS_SOURCE, config: { boards: boardCount, seed, mode: options.mode, candidate: options.candidate, baseline: options.baseline,
    ...(Object.values(engines).some((bot) => bot.engine === "sim") ? { pimc, simBid, bidSim: options["bid-sim"], contested: options.contested } : {}),
    ...(options["skip-equal"] ? { skipEqual: true, boardsSkipped: skipped } : {}) },
  match: { impsPerBoard: round(imps.reduce((a, b) => a + b, 0) / imps.length), ci95: bootstrap(imps).map((value) => round(value)),
    totalImps: imps.reduce((a, b) => a + b, 0), boardsWon: imps.filter((value) => value > 0).length, boardsLost: imps.filter((value) => value < 0).length },
  candidate: engineSummary("candidate"), baseline: engineSummary("baseline"),
  ...(options.rows ? { rows } : {})
};
const text = JSON.stringify(report, null, 2) + "\n";
if (options.out) writeFileSync(options.out, text); else process.stdout.write(text);
const percentile = (values, share) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))].toFixed(2) : "-";
for (const [engine, times] of Object.entries(cardTimes)) {
  process.stderr.write(`${engine} card ms: p50 ${percentile(times, 0.5)}, p95 ${percentile(times, 0.95)}, p99 ${percentile(times, 0.99)}, max ${percentile(times, 1)}\n`);
}
if (solver.stats.solves) process.stderr.write(`DDS: ${solver.stats.solves} solves, ${(solver.stats.ms / solver.stats.solves).toFixed(1)} ms each\n`);
process.stderr.write(`done: ${boardCount} boards in ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
