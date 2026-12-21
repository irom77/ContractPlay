// Opening-lead benchmark (Phase 3 of docs/superpowers/plans/2026-12-20-stronger-bots.md). Run after pnpm build:
//   node scripts/lead-bench.mjs [--boards 2000] [--seed 20261222] [--leaders expert,sim] [--out report.json] [--rows] [--cache leads.json]
// Expert bots bid each board (SAYC and 2/1 on alternate boards). DDS then scores every card the opening leader could
// lead, and each leader is charged the defenders' double-dummy tricks its lead gives away against the best lead.
// Leaders: "expert" is the rules Expert bot's first card, which ignores the auction; "sim" is Expert with the sim engine,
// whose lead reads it (chooseLead); "lead" is chooseLead with the rules lead as fallback. --cache saves each lead's context and DDS scores for fitting LEAD_WEIGHTS. DDS sees all hands here only.
// The default seed is not one the weights were fitted on.
import { writeFileSync } from "node:fs";
import { RANKS, SEATS, SUITS, applyAction, contractText, createDeck, createGameState, deal, playContextFor, shuffle } from "../packages/core/dist/index.js";
import { chooseLead, createBot, seededRandom } from "../packages/bots/dist/index.js";
import { DDS_SOURCE, dds, ddsDeal, ddsStrains } from "./lib/dds.mjs";

const options = { boards: "2000", seed: "20261222", leaders: "expert,sim", out: "", rows: false, cache: "" };
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index].replace(/^--/, "");
  if (!(flag in options)) throw Error(`Unknown option --${flag}`);
  options[flag] = typeof options[flag] === "boolean" ? true : process.argv[++index];
}
const boardCount = Number(options.boards), seed = Number(options.seed);
const leaderNames = options.leaders.split(",");
const styles = ["SAYC", "2/1"];
const bots = Object.fromEntries(styles.map((style) => [style, createBot({ skill: "expert", biddingStyle: style })]));
const simBots = Object.fromEntries(styles.map((style) => [style, createBot({ skill: "expert", biddingStyle: style, engine: "sim" })]));
const leaders = {
  expert: (context, style) => bots[style].chooseCard(context),
  sim: (context, style) => simBots[style].chooseCard(context),
  lead: (context, style) => chooseLead(context, style) ?? bots[style].chooseCard(context)
};
for (const name of leaderNames) if (!leaders[name]) throw Error(`Unknown leader ${name}`);

function advance(state, action) {
  const result = applyAction(state, action);
  if (!result.ok) throw Error(result.error.message);
  return result.state;
}

/** Defenders' double-dummy tricks after each possible lead, keyed by card id. */
function leadScores(state) {
  const solved = dds.SolveBoardPBN({ trump: ddsStrains.indexOf(state.contract.strain), first: SEATS.indexOf(state.currentActor),
    currentTrickSuit: [0, 0, 0], currentTrickRank: [0, 0, 0], remainCards: ddsDeal(state.hands) }, -1, 3, 1);
  const scores = new Map();
  for (let card = 0; card < solved.cards; card += 1) {
    const ranks = [solved.rank[card], ...[...Array(15).keys()].filter((rank) => solved.equals[card] & (1 << rank))];
    for (const rank of ranks) scores.set(`${RANKS[rank - 2]}${SUITS[solved.suit[card]][0].toUpperCase()}`, solved.score[card]);
  }
  return scores;
}
const id = (card) => `${card.rank}${card.suit[0].toUpperCase()}`;

const random = seededRandom(seed);
const rows = [];
const cache = [];
const started = Date.now();
for (let index = 0; index < boardCount; index += 1) {
  const board = { deal: deal(shuffle(createDeck(), random)), dealer: SEATS[index % 4], vulnerability: ["None", "NS", "EW", "Both"][(index + Math.floor(index / 4)) % 4] };
  const style = styles[index % 2];
  let state = createGameState(board);
  while (state.phase === "auction") {
    const seat = state.currentActor;
    state = advance(state, { type: "bid", seat, bid: await bots[style].chooseBid(state.hands[seat], state.auction, seat) });
  }
  if (state.phase !== "play") continue;
  const context = playContextFor(state);
  const scores = leadScores(state);
  const best = Math.max(...scores.values());
  const row = { board: index + 1, style, contract: contractText(state.contract) + state.contract.declarer[0].toUpperCase(), notrump: state.contract.strain === "notrump", best, leads: {} };
  for (const name of leaderNames) {
    const card = await leaders[name](context, style);
    row.leads[name] = { card: id(card), loss: best - scores.get(id(card)) };
  }
  rows.push(row);
  if (options.cache) cache.push({ style, context, scores: Object.fromEntries(scores), best });
}
if (options.cache) writeFileSync(options.cache, JSON.stringify(cache));

function bootstrap(values, rounds = 2000) {
  const draw = seededRandom(seed ^ 0x9e3779b9);
  const means = [];
  for (let round = 0; round < rounds; round += 1) {
    let total = 0;
    for (let index = 0; index < values.length; index += 1) total += values[Math.floor(draw() * values.length)];
    means.push(total / values.length);
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(rounds * 0.025)], means[Math.floor(rounds * 0.975)]];
}
const round = (value) => Number(value.toFixed(3));
const mean = (values) => values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null;
const summary = (name, subset) => ({ leads: subset.length, meanLoss: mean(subset.map((row) => row.leads[name].loss)),
  bestLeadShare: subset.length ? round(subset.filter((row) => row.leads[name].loss === 0).length / subset.length) : null });
const report = {
  schema: "contractplay-lead-bench-v1", dds: DDS_SOURCE, config: { boards: boardCount, seed, leaders: leaderNames },
  leaders: Object.fromEntries(leaderNames.map((name) => [name, { all: summary(name, rows), notrump: summary(name, rows.filter((row) => row.notrump)),
    suit: summary(name, rows.filter((row) => !row.notrump)), ci95: bootstrap(rows.map((row) => row.leads[name].loss)).map(round) }])),
  ...(leaderNames.length === 2 ? { difference: (() => {
    const [a, b] = leaderNames;
    const diffs = rows.map((row) => row.leads[b].loss - row.leads[a].loss);
    return { of: `${b} - ${a}`, mean: mean(diffs), ci95: bootstrap(diffs).map(round), changed: rows.filter((row) => row.leads[a].card !== row.leads[b].card).length,
      better: diffs.filter((value) => value < 0).length, worse: diffs.filter((value) => value > 0).length };
  })() } : {}),
  ...(options.rows ? { rows } : {})
};
const text = JSON.stringify(report, null, 2) + "\n";
if (options.out) writeFileSync(options.out, text); else process.stdout.write(text);
process.stderr.write(`done: ${rows.length} leads from ${boardCount} boards in ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
