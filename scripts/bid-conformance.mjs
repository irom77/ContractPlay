// Bidding conformance check (Phase 5 of docs/superpowers/plans/2026-12-20-stronger-bots.md). Run after pnpm build:
//   node scripts/bid-conformance.mjs [--deals 10000] [--seed 20261223] [--bot expert:SAYC[:aggression[:engine]]] [--examples 5] [--out report.json]
// Four copies of the bot bid each seeded deal. Every call is checked against its own meaning (`meaningOf`): the
// bidder's points and suit lengths must lie in the ranges the call shows. Every pass is checked against `forcedToBid`:
// a pass after partner's forcing call (the next opponent having passed), or below game in a game force, is a
// violation. The same arguments always give the same JSON.
import { writeFileSync } from "node:fs";
import { SEATS, SUITS, applyAction, createDeck, createGameState, deal, shuffle } from "../packages/core/dist/index.js";
import { auctionBounds, cardHcp, createBot, forcedToBid, meaningOf, seededRandom } from "../packages/bots/dist/index.js";

const options = { deals: "10000", seed: "20261223", bot: "expert:SAYC", examples: "5", out: "" };
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index].replace(/^--/, "");
  if (!(flag in options)) throw Error(`Unknown option --${flag}`);
  options[flag] = process.argv[++index];
}
const [skill, biddingStyle = "SAYC", aggression = "normal", engine = "rules"] = options.bot.split(":");
const style = biddingStyle === "2/1" ? "2/1" : "SAYC";
const bot = createBot({ skill, biddingStyle: style, aggression, engine });
const random = seededRandom(Number(options.seed));
const exampleCount = Number(options.examples);
const text = (auction) => auction.map(({ bid }) => bid.replace("notrump", "N").replace(/clubs|diamonds|hearts|spades/, (suit) => suit[0].toUpperCase())
  .replace("pass", "P").replace("double", "X").replace("reX", "XX")).join(" ");
const hcp = (hand) => hand.reduce((total, card) => total + cardHcp(card), 0);

let calls = 0, outside = 0, passes = 0, violations = 0;
const rules = {}, forcing = {}, misses = [];
for (let board = 0; board < Number(options.deals); board += 1) {
  let state = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[board % 4], vulnerability: "None" });
  while (state.phase === "auction") {
    const seat = state.currentActor;
    const bid = await bot.chooseBid(state.hands[seat], state.auction, seat);
    if (bid === "pass") {
      passes += 1;
      const forced = forcedToBid(state.auction, seat, style);
      if (forced) {
        violations += 1;
        const key = `${forced.forcing}: ${forced.call}`;
        forcing[key] ??= { count: 0, examples: [] };
        forcing[key].count += 1;
        if (forcing[key].examples.length < exampleCount) forcing[key].examples.push(`${text(state.auction)} P  (${seat}, ${hcp(state.hands[seat])} HCP)`);
      }
    }
    const result = applyAction(state, { type: "bid", seat, bid });
    if (!result.ok) throw Error(result.error.message);
    state = result.state;
    const index = state.auction.length - 1;
    const meaning = meaningOf(state.auction, index, style);
    const hand = state.hands[seat];
    calls += 1;
    const points = hcp(hand);
    const outOfRange = SUITS.filter((suit) => {
      const length = hand.filter((card) => card.suit === suit).length;
      return length < meaning.len[suit][0] || length > meaning.len[suit][1];
    });
    // A call is out of line when the hand breaks the ranges it shows but kept the ranges shown before it.
    const breaks = (shown) => points < shown.hcp[0] || points > shown.hcp[1] || SUITS.some((suit) => {
      const length = hand.filter((card) => card.suit === suit).length;
      return length < shown.len[suit][0] || length > shown.len[suit][1];
    });
    const earlier = state.auction.slice(0, index).map((call, at) => ({ call, at })).filter(({ call }) => call.seat === seat).at(-1);
    const miss = breaks(meaning) && !(earlier && breaks(meaningOf(state.auction.slice(0, index), earlier.at, style)));
    if (miss) {
      outside += 1;
      if (misses.length < exampleCount * 10) misses.push(`${text(state.auction)}  (${seat}, ${points} HCP, ${SUITS.map((suit) => hand.filter((card) => card.suit === suit).length).join("-")}; shown ${meaning.hcp.join("-")} HCP, ${SUITS.map((suit) => meaning.len[suit].join("-")).join(" ")})`);
    }
    // Each rule's own range, so that a miss is blamed on the rules the hand breaks.
    for (const bound of miss ? auctionBounds(state.auction, seat, style) : []) {
      const entry = rules[bound.rule] ??= { outside: 0, examples: [] };
      const off = (bound.hcp && (points < bound.hcp[0] || points > bound.hcp[1])) ||
        SUITS.some((suit) => bound.len?.[suit] && (hand.filter((card) => card.suit === suit).length < bound.len[suit][0] || hand.filter((card) => card.suit === suit).length > bound.len[suit][1]));
      if (off) {
        entry.outside += 1;
        if (entry.examples.length < exampleCount) entry.examples.push(`${text(state.auction)}  (${seat}, ${points} HCP, ${SUITS.map((suit) => hand.filter((card) => card.suit === suit).length).join("-")})`);
      }
    }
  }
}

const report = {
  schema: "contractplay-bid-conformance-v1",
  config: { deals: Number(options.deals), seed: Number(options.seed), bot: options.bot },
  calls, outside, conformance: Number((1 - outside / calls).toFixed(4)),
  misses,
  passes, forcingViolations: violations,
  forcing: Object.fromEntries(Object.entries(forcing).sort((a, b) => b[1].count - a[1].count)),
  rules: Object.fromEntries(Object.entries(rules).sort((a, b) => b[1].outside - a[1].outside))
};
const json = `${JSON.stringify(report, null, 2)}\n`;
if (options.out) writeFileSync(options.out, json);
else process.stdout.write(json);
