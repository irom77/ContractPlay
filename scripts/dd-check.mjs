// Checks the TypeScript double-dummy solver against bridge-dds, card by card. Run after pnpm build:
//   node scripts/dd-check.mjs [--positions 2000] [--seed 20261221] [--min-left 1] [--max-left 13] [--fixture file.json]
// Positions come from seeded deals with random legal cards played into them, from full deals down to the last trick,
// sometimes partway through a trick. Prints a summary with timings; exits non-zero on any disagreement.
import { writeFileSync } from "node:fs";
import { RANKS, SEATS, SUITS, createDeck, createGameState, deal, shuffle } from "../packages/core/dist/index.js";
import { applyAction } from "../packages/core/dist/index.js";
import { handMasks, scoreMoves, seededRandom } from "../packages/bots/dist/index.js";
import { dds } from "./lib/dds.mjs";

const options = { positions: "2000", seed: "20261221", "min-left": "1", "max-left": "13", fixture: "" };
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index].replace(/^--/, "");
  if (!(flag in options)) throw Error(`Unknown option --${flag}`);
  options[flag] = process.argv[++index];
}
const count = Number(options.positions), minLeft = Number(options["min-left"]), maxLeft = Number(options["max-left"]);
const random = seededRandom(Number(options.seed));
const strains = [...SUITS, "notrump"];
const pbnHands = (hands) => "N:" + SEATS.map((seat) => SUITS.map((suit) => hands[seat].filter((card) => card.suit === suit)
  .sort((a, b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank)).map((card) => card.rank).join("")).join(".")).join(" ");

function randomPosition() {
  const strain = strains[Math.floor(random() * 5)];
  const declarer = SEATS[Math.floor(random() * 4)];
  const leader = SEATS[(SEATS.indexOf(declarer) + 1) % 4];
  let state = { ...createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: declarer, vulnerability: "None" }),
    phase: "play", contract: { level: 1, strain, declarer, doubled: 0 }, currentActor: leader, trickLeader: leader };
  const left = minLeft + Math.floor(random() * (maxLeft - minLeft + 1));
  const plays = (13 - left) * 4 + Math.floor(random() * 4);
  for (let index = 0; index < plays; index += 1) {
    const seat = state.currentActor, led = state.currentTrick[0]?.card.suit;
    const legal = state.hands[seat].filter((card) => !led || card.suit === led);
    const choices = legal.length ? legal : state.hands[seat];
    const result = applyAction(state, { type: "play", seat, card: choices[Math.floor(random() * choices.length)] });
    if (!result.ok) throw Error(result.error.message);
    state = result.state;
  }
  return state;
}

const fixture = [];
let mismatches = 0, cards = 0, ours = 0, theirs = 0, worst = 0;
for (let index = 0; index < count; index += 1) {
  const state = randomPosition();
  const trump = state.contract.strain === "notrump" ? -1 : SUITS.indexOf(state.contract.strain);
  const toCode = ({ suit, rank }) => ({ suit: SUITS.indexOf(suit), rank: RANKS.indexOf(rank) });
  const position = { hands: handMasks(SEATS.map((seat) => state.hands[seat].map(toCode))), trump, leader: SEATS.indexOf(state.trickLeader),
    trick: state.currentTrick.map(({ seat, card }) => ({ seat: SEATS.indexOf(seat), ...toCode(card) })) };
  let started = performance.now();
  const mine = scoreMoves(position, { maxNodes: Number.MAX_SAFE_INTEGER });
  const elapsed = performance.now() - started;
  ours += elapsed;
  worst = Math.max(worst, elapsed);
  const trick = [0, 1, 2].map((slot) => position.trick[slot]);
  started = performance.now();
  const solved = dds.SolveBoardPBN({ trump: trump < 0 ? 4 : trump, first: position.leader,
    currentTrickSuit: trick.map((play) => play?.suit ?? 0), currentTrickRank: trick.map((play) => play ? play.rank + 2 : 0),
    remainCards: pbnHands(state.hands) }, -1, 3, 1);
  theirs += performance.now() - started;
  const expected = new Map();
  for (let card = 0; card < solved.cards; card += 1) {
    const suit = solved.suit[card], ranks = [solved.rank[card], ...[...Array(15).keys()].filter((rank) => solved.equals[card] & (1 << rank))];
    for (const rank of ranks) expected.set((rank - 2) * 4 + suit, solved.score[card]);
  }
  cards += expected.size;
  const differs = expected.size !== mine.size || [...expected].some(([card, score]) => mine.get(card) !== score);
  if (differs) {
    mismatches += 1;
    if (mismatches <= 5) console.error("Mismatch", JSON.stringify({ position, expected: [...expected], ours: [...mine] }));
  }
  if (options.fixture && fixture.length < 60) fixture.push({ position, scores: [...expected].sort((a, b) => a[0] - b[0]) });
}
if (options.fixture) writeFileSync(options.fixture, JSON.stringify(fixture) + "\n");
console.log(JSON.stringify({ positions: count, cards, mismatches, msPerPositionOurs: +(ours / count).toFixed(2),
  worstMsOurs: +worst.toFixed(1), msPerPositionDds: +(theirs / count).toFixed(2) }));
if (mismatches) process.exitCode = 1;
