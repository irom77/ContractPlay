// Node 24, after pnpm build. DDS sees all hands only in this offline retrospective.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { parsePbn } from "../packages/pbn/dist/index.js";
import { SEATS, SUITS, applyAction, createGameState, partnership, playContextFor } from "../packages/core/dist/index.js";
import { createBot } from "../packages/bots/dist/index.js";

// bridge-dds 1.4 ships an extensionless relative ESM import.
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === "./lib/dds" ? "./lib/dds.js" : specifier, context);
}});
const { Dds, loadDds } = await import("../apps/client/node_modules/bridge-dds/dist/api.js");
hook.deregister();
const dds = new Dds(await loadDds());
const strains = [...SUITS, "notrump"];
const code = card => card.suit[0].toUpperCase() + card.rank;
const skills = ["beginner", "intermediate", "advanced", "expert"];
const bots = skills.map(skill => createBot({ skill, biddingStyle: "SAYC" }));

function replay(board, strain) {
  let state = createGameState(board);
  let tokens;
  const first = SEATS.indexOf(board.playStartSeat);
  if (strain) {
    // ContractPlay exports four fixed seat columns starting at the opening leader.
    // Level is a placeholder and never used to score these records.
    const declarer = SEATS[(first + 3) % 4];
    state = { ...state, phase: "play", contract: { declarer, strain, level: 1, doubled: 0 },
      currentActor: board.playStartSeat, trickLeader: board.playStartSeat };
    tokens = board.playText.trim().split(/\s+/);
    if (tokens.length !== 52 || first < 0) throw Error("Expected complete play columns");
  }
  const plays = [];
  for (const [i, entry] of (tokens ?? board.actions).entries()) {
    let action = entry;
    if (tokens) {
      const seat = state.currentActor;
      const token = tokens[i - i % 4 + (SEATS.indexOf(seat) - first + 4) % 4];
      action = { type: "play", seat, card: state.hands[seat].find(c => code(c) === token) };
    }
    if (action.type === "play" && !action.card) return;
    const result = applyAction(state, action);
    if (!result.ok) return;
    if (action.type === "play") plays.push({ state, card: action.card });
    state = result.state;
  }
  if (state.phase === "complete") return plays;
}

const { boards } = parsePbn(readFileSync(process.argv[2], "utf8"));
if (!boards.length || boards.some(b => b.diagnostics.some(d => d.severity === "error"))) throw Error("Invalid PBN input");
for (const [i, board] of boards.entries()) {
  const variants = (board.auctionText ? [undefined] : strains).map(s => replay(board, s)).filter(Boolean);
  if (!variants.length) throw Error("Cannot replay hand " + (i + 1));
  for (const plays of variants) {
    const start = plays[0].state;
    const { strain, declarer } = start.contract;
    const { tricks } = dds.AnalysePlayPBN({
      trump: strains.indexOf(strain), first: SEATS.indexOf(start.currentActor),
      currentTrickSuit: [0,0,0], currentTrickRank: [0,0,0],
      remainCards: board.tags.find(t => t.name === "Deal").value
    }, { cards: plays.map(p => code(p.card)).join("") });
    // DDS stops before the forced last trick.
    if (tricks.length !== Math.min(49, plays.length + 1)) throw Error("Incomplete analysis on " + (i + 1));
    for (const [j, { state, card }] of plays.entries()) {
      const ctx = playContextFor(state);
      const choices = await Promise.all(bots.map(bot => bot.chooseCard(ctx)));
      if (choices.some(c => !applyAction(state, { type: "play", seat: ctx.seat, card: c }).ok)) throw Error("Illegal proposal");
      const loss = j >= 48 ? 0 : (tricks[j] - tricks[j+1]) * (partnership(ctx.seat) === partnership(declarer) ? 1 : -1);
      console.log(JSON.stringify({ hand: i+1, strain, inferred: !board.auctionText, declarer, seat: ctx.seat,
        trick: 1+Math.floor(j/4), prior: ctx.currentTrick.map(p => code(p.card)), holding: ctx.hand.map(code),
        recorded: code(card), choices: choices.map(code), loss }));
    }
  }
}
