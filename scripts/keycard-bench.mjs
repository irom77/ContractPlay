// Key-card Blackwood check (Phase 5 of docs/superpowers/plans/2026-12-20-stronger-bots.md). Run after pnpm build:
//   node scripts/keycard-bench.mjs [--deals 50000] [--seed 20261222] [--style SAYC] [--simulate] [--out report.json]
// Four Expert sim bots bid each deal with plain Blackwood, and again with key cards when that auction held 4NT or a
// slam. Both contracts score double-dummy tricks; IMPs are the key-card side's. 4NT is rare (about 1 deal in 400), so
// this counts only the deals it changes. Deals where neither side holds 26 points are dealt but not bid. --simulate
// adds simulated game and slam decisions, which is some hundred times slower. The same arguments give the same JSON.
import { writeFileSync } from "node:fs";
import { SEATS, applyAction, contractText, createDeck, createGameState, deal, impsFor, partnership, scoreContract, shuffle } from "../packages/core/dist/index.js";
import { cardHcp, createBot, seededRandom } from "../packages/bots/dist/index.js";
import { ddTricks } from "../packages/benchmark/dist/index.js";
import { dds, ddsDeal, ddsSolver } from "./lib/dds.mjs";

const options = { deals: "50000", seed: "20261222", style: "SAYC", simulate: false, out: "" };
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index].replace(/^--/, "");
  if (!(flag in options)) throw Error(`Unknown option --${flag}`);
  options[flag] = typeof options[flag] === "boolean" ? true : process.argv[++index];
}
const services = options.simulate ? { doubleDummy: ddsSolver() } : {};
const bot = (keyCards) => createBot({ skill: "expert", biddingStyle: options.style, engine: "sim", keyCards }, services);
const plain = bot(false), keyed = bot(true);
async function bidOut(board, player) {
  let state = createGameState(board);
  while (state.phase === "auction") {
    const seat = state.currentActor;
    const result = applyAction(state, { type: "bid", seat, bid: await player.chooseBid(state.hands[seat], state.auction, seat) });
    if (!result.ok) throw Error(result.error.message);
    state = result.state;
  }
  return state;
}
const random = seededRandom(Number(options.seed));
const rows = [];
for (let index = 0; index < Number(options.deals); index += 1) {
  const board = { deal: deal(shuffle(createDeck(), random)), dealer: SEATS[index % 4], vulnerability: ["None", "NS", "EW", "Both"][(index + Math.floor(index / 4)) % 4] };
  const northSouth = [...board.deal.north, ...board.deal.south].reduce((total, card) => total + cardHcp(card), 0);
  if (Math.max(northSouth, 40 - northSouth) < 26) continue;
  const before = await bidOut(board, plain);
  if (!before.auction.some(({ bid }) => bid === "4notrump" || bid.startsWith("6"))) continue;
  const after = await bidOut(board, keyed);
  const split = after.auction.findIndex(({ bid }, at) => bid !== before.auction[at]?.bid);
  if (split < 0) continue;
  const { resTable: tricks } = dds.CalcDDTablePBN({ cards: ddsDeal(board.deal) });
  const score = ({ contract }) => contract ? scoreContract(contract, ddTricks({ tricks }, contract), board.vulnerability).score : 0;
  const side = partnership(after.auction[split].seat) === "NS" ? 1 : -1;
  const name = ({ contract }) => contract ? contractText(contract) : "Pass";
  rows.push({ deal: index, plain: name(before), keyCards: name(after), imps: impsFor(side * (score(after) - score(before))) });
}
const total = rows.reduce((sum, { imps }) => sum + imps, 0);
const spread = 1.96 * Math.sqrt(rows.reduce((sum, { imps }) => sum + imps * imps, 0));
const report = { schema: "contractplay-keycard-bench-v1", config: { deals: Number(options.deals), seed: Number(options.seed), style: options.style, simulate: options.simulate },
  auctionsChanged: rows.length, contractsChanged: rows.filter((row) => row.plain !== row.keyCards).length, imps: total, ci95: [Math.round(total - spread), Math.round(total + spread)],
  rows: rows.filter((row) => row.plain !== row.keyCards) };
const json = `${JSON.stringify(report, null, 2)}\n`;
if (options.out) writeFileSync(options.out, json);
else process.stdout.write(json);
