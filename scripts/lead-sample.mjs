// After pnpm build. Each row pairs two continuations of the same generated auction.
import { createDeck, shuffle, deal, SEATS, createGameState, applyAction, playContextFor, cardId, tricksWonBySide, partnership } from "../packages/core/dist/index.js";
import { createBot } from "../packages/bots/dist/index.js";
import { trialLead } from "../packages/bots/dist/leadTrial.js";

let seed = 20261212;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
function advance(state, action) {
  const result = applyAction(state, action);
  if (!result.ok) throw Error(result.error.message);
  return result.state;
}
async function defend(state, card, bot) {
  const side = partnership(state.currentActor) === 0 ? "ns" : "ew";
  state = advance(state, { type: "play", seat: state.currentActor, card });
  while (state.phase === "play") {
    state = advance(state, { type: "play", seat: state.currentActor, card: await bot.chooseCard(playContextFor(state)) });
  }
  return tricksWonBySide(state)[side];
}

for (let i = 0; i < 5000; i++) {
  const initial = createGameState({ deal: deal(shuffle(createDeck(), random)), dealer: SEATS[i % 4],
    vulnerability: ["None", "NS", "EW", "Both"][Math.floor(i / 4) % 4] });
  for (const skill of ["advanced", "expert"]) {
    const biddingStyle = Math.floor(i / 16) % 2 ? "2/1" : "SAYC";
    const bot = createBot({ skill, biddingStyle });
    let state = initial;
    while (state.phase === "auction") {
      const seat = state.currentActor;
      const bid = await bot.chooseBid(state.hands[seat], state.auction, seat);
      state = advance(state, { type: "bid", seat, bid });
    }
    const row = { board: i + 1, skill, biddingStyle, phase: state.phase };
    if (state.phase === "play") {
      const context = playContextFor(state);
      const lead = await bot.chooseCard(context);
      const candidate = trialLead(context);
      if (candidate && cardId(candidate) !== cardId(lead)) {
        row.from = cardId(lead);
        row.to = cardId(candidate);
        row.gain = await defend(state, candidate, bot) - await defend(state, lead, bot);
      }
    }
    console.log(JSON.stringify(row));
  }
}
