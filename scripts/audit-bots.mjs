// Run after pnpm build. Redirect stdout to JSONL and diff runs by decision.
import { readFileSync } from "node:fs";
import { createSystem } from "../packages/bots/dist/system.js";
import { trialLead } from "../packages/bots/dist/leadTrial.js";
import { parsePbn } from "../packages/pbn/dist/index.js";
import { applyAction, createGameState, playContextFor, cardId, tricksWonBySide, partnership } from "../packages/core/dist/index.js";
import { createBot, explainBid, explainPlay } from "../packages/bots/dist/index.js";

const boards = parsePbn(readFileSync(process.argv[2], "utf8")).boards;
const counts = { hands: boards.length, skipped: [], errors: [], illegal: 0, agreements: 0, recordedDifferences: 0, bids: 0, leads: 0 };
for (const [index, board] of boards.entries()) {
  const number = index + 1;
  const { deal, dealer, vulnerability, actions } = board;
  if (!deal || !dealer || board.diagnostics.some(d => d.severity === "error")) {
    counts.errors.push(number);
    continue;
  }
  if (!actions.some(a => a.type === "bid")) {
    counts.skipped.push(number);
    continue;
  }
  let state = createGameState({ deal, dealer, vulnerability });
  for (const [step, action] of actions.entries()) {
    const { seat, type } = action;
    if (type !== "bid" && type !== "play") break;
    const recorded = applyAction(state, action);
    if (!recorded.ok) {
      counts.errors.push(number);
      break;
    }
    for (const biddingStyle of ["SAYC", "2/1"]) {
      for (const skill of ["beginner", "intermediate", "advanced", "expert"]) {
        const bot = createBot({ skill, biddingStyle });
        const key = [number, step, biddingStyle, skill];
        if (type === "bid") {
          const bid = await bot.chooseBid(state.hands[seat], state.auction, seat);
          const legal = applyAction(state, { type, seat, bid }).ok;
          const required = createSystem(state.hands[seat], state.auction, seat, biddingStyle, skill).agreed();
          if (required) {
            counts.agreements++;
            if (required !== bid) throw Error("Agreement mismatch at " + key.join("/"));
            if (required !== action.bid) counts.recordedDifferences++;
          }
          const meaning = explainBid(recorded.state.auction, step, biddingStyle, skill);
          console.log(JSON.stringify([...key, action.bid, bid, legal, meaning]));
          if (!legal) counts.illegal++;
          counts.bids++;
        } else {
          const context = playContextFor(state);
          const card = await bot.chooseCard(context);
          if (process.argv.includes("--trial") && biddingStyle === "SAYC" && ["advanced", "expert"].includes(skill)) {
            const candidate = trialLead(context);
            if (candidate && cardId(candidate) !== cardId(card)) {
              const gain = await defensiveTricks(state, candidate, bot) - await defensiveTricks(state, card, bot);
              console.error(number, skill, cardId(card), cardId(candidate), gain);
            }
          }
          const legal = applyAction(state, { type, seat, card }).ok;
          console.log(JSON.stringify([...key, cardId(action.card), cardId(card), legal, explainPlay(context, card)]));
          if (!legal) counts.illegal++;
          counts.leads++;
        }
      }
    }
    if (type === "play") break;
    state = recorded.state;
  }
}
console.error(JSON.stringify(counts));
if (!boards.length || counts.errors.length || counts.illegal) process.exitCode = 1;

async function defensiveTricks(initial, lead, bot) {
  let state = initial;
  while (state.completedTricks.length < 13) {
    const card = state === initial ? lead : await bot.chooseCard(playContextFor(state));
    const result = applyAction(state, { type: "play", seat: state.currentActor, card });
    if (!result.ok) throw new Error("Illegal play during lead comparison");
    state = result.state;
  }
  return tricksWonBySide(state)[partnership(initial.currentActor) === 0 ? "ns" : "ew"];
}
