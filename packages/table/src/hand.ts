import { applyAction, botCharacter, createDeck, createGameState, deal as dealCards, emptyRubber, nextRubberDeal, playContextFor, recordRubberHand, rewindTo, SEATS, shuffle, summarizeRubber } from "@contractplay/core";
import type { BotConfig, GameAction, GameState, Seat, SkillLevel, Vulnerability } from "@contractplay/core";
import { decisionsAfter, handWeight, hintWeight } from "./assistance.js";
import { highCardPoints, chooseMiniBridgeContract, createBenBot, createBot, ONLINE_BOT, type BenTransport } from "@contractplay/bots";
import { REPLAY_FREQUENCY } from "@contractplay/protocol";
import {
  BOT_PAUSE_MS, TRICK_PAUSE_MS, accept, betweenHands, refuse, scoringOf, seatOf, withoutAutoPlay, withoutClaim, withoutGame, withoutKeys,
  type Outcome, type PlayerId, type TableState
} from "./state.js";

const VULNERABILITY = ["None", "NS", "EW", "Both", "NS", "EW", "Both", "None", "EW", "Both", "None", "NS", "Both", "None", "NS", "EW"] as const;

const dummyOf = (game: GameState): Seat | undefined =>
  game.contract ? SEATS[(SEATS.indexOf(game.contract.declarer) + 2) % 4] : undefined;

/** The id a table's hand has in its rubber. */
export const rubberHandId = (handNumber: number): string => `hand-${handNumber}`;

/** True when every seat is filled and at least one is a human. */
function tableReady(state: TableState): boolean {
  const kinds = SEATS.map((seat) => state.seats[seat].kind);
  return !kinds.includes("empty") && kinds.includes("human");
}

/** Whether this player may start a hand now. */
export function canDeal(state: TableState, player: PlayerId | undefined): boolean {
  return seatOf(state, player) !== undefined && tableReady(state) && betweenHands(state);
}

/**
 * The players whose confirmation the next hand waits for: seated humans who are present and play their own seat.
 * None before the first hand, which is dealt as soon as anyone asks; an away player or a stand-in never holds a deal up.
 */
export function readyNeeded(state: TableState): PlayerId[] {
  if (!state.game || !betweenHands(state)) return [];
  return SEATS.flatMap((seat) => {
    const s = state.seats[seat];
    return s.kind === "human" && s.standIn === undefined && state.awaySince[s.player] === undefined ? [s.player] : [];
  });
}

/** Whether this player's deal request deals the hand now, rather than only confirming they are ready for it. */
export function dealsNow(state: TableState, player: PlayerId | undefined): boolean {
  if (!canDeal(state, player)) return false;
  const ready = state.nextHandReady ?? [];
  return readyNeeded(state).every((needed) => needed === player || ready.includes(needed));
}

/** Whether the next hand meets the selected replay cadence at a table outside a duplicate session. */
export const isReplayHand = (state: TableState): boolean =>
  !state.sessionId && (state.handNumber + 1) % REPLAY_FREQUENCY === 0;

/** The vulnerability a replay must be played at: the rubber's at a rubber table, otherwise the archived deal's own. */
export function replayVulnerability(state: TableState): Vulnerability | undefined {
  return scoringOf(state) === "rubber" ? nextRubberDeal(state.rubber ?? emptyRubber(), "north").vulnerability : undefined;
}

export function dealHand(state: TableState, player: PlayerId, at: number, random: () => number): Outcome {
  if (!seatOf(state, player)) return refuse(state, "not-seated");
  if (!canDeal(state, player)) return refuse(state, "not-ready");
  if (!dealsNow(state, player)) {
    // A finished hand stays on the table until every present human has confirmed, so nobody's review is cut short.
    const ready = state.nextHandReady ?? [];
    return ready.includes(player) ? { state } : accept(state, { nextHandReady: [...ready, player] });
  }
  return startHand(state, at, random);
}

/** Coordinator-only start for a released duplicate board at a fully automated table. */
export function dealBotSessionHand(state: TableState, board: NonNullable<TableState["sessionBoard"]>, at: number): Outcome {
  if (!state.sessionId || scoringOf(state) !== "duplicate" || !betweenHands(state) || board.index !== state.handNumber
    || !SEATS.every((seat) => {
      const occupant = state.seats[seat];
      return occupant.kind === "bot" && !occupant.custom && (occupant.ben !== undefined || occupant.character !== undefined && botCharacter(occupant.character)?.skill === occupant.skill);
    })) return refuse(state, "not-ready");
  return startHand({ ...state, sessionBoard: board }, at);
}

function startHand(state: TableState, at: number, random?: () => number): Outcome {
  const handNumber = state.handNumber + 1;
  const sessionBoard = state.sessionBoard?.index === handNumber - 1 ? state.sessionBoard : undefined;
  if (state.sessionId && !sessionBoard) return refuse(state, "not-ready");
  const replayBoard = !state.sessionId && state.replayBoard?.index === handNumber - 1 ? state.replayBoard : undefined;
  const replay = replayBoard ? { replay: { dealId: replayBoard.dealId, record: replayBoard.record } } : {};
  // Every deal drops the injected board and the last hand's replay; a replayed hand then gets its own.
  const base = withoutKeys(state, "decisions", "hintSeen", "replayBoard", "replay", "nextHandReady", "invalidation");
  const handParticipants = SEATS.flatMap((seat) => state.seats[seat].kind === "human" ? [state.seats[seat].player] : []);
  const deal = sessionBoard?.deal ?? replayBoard?.record.deal ?? dealFreshHand(state, handNumber, random ?? Math.random);
  if (scoringOf(state) === "rubber") {
    // Rubber deals rotate the dealer from North and take vulnerability from games won; a won rubber starts a new one.
    // A replay keeps its own dealer but the rubber's vulnerability, and the rotation carries on as if it had not.
    const next = nextRubberDeal(state.rubber ?? emptyRubber(), "north", state.nextMaxHands === null ? 0 : state.nextMaxHands);
    let game = createGameState({ deal, dealer: replayBoard?.record.dealer ?? next.dealer, vulnerability: next.vulnerability, mode: state.mode ?? "auction" });
    game = autoSelectMiniBridgeContract(game);
    const rubber = { ...next.rubber, activeHandId: rubberHandId(handNumber) };
    const newRubber = state.handNumber === 0 || summarizeRubber(state.rubber ?? emptyRubber()).wonOn !== undefined;
    const tracking = newRubber || state.rubberTracking === true;
    const previous = newRubber ? [] : state.rubberParticipants ?? [];
    const rubberHandParticipants = SEATS.flatMap(seat => {
      const occupant = state.seats[seat];
      if (occupant.kind !== "human") return [];
      const participant = { player: occupant.player, side: seat === "north" || seat === "south" ? "NS" as const : "EW" as const };
      return [participant];
    });
    return accept(base, { handNumber, game, rubber, nextMaxHands: undefined, handParticipants, rubberWeights: newRubber ? [] : state.rubberWeights ?? [],
      ...(tracking ? { rubberTracking: true as const, rubberParticipants: previous, rubberHandParticipants } : { rubberTracking: undefined, rubberParticipants: undefined, rubberHandParticipants: undefined }),
      ...replay, turnSince: at, lastHumanAt: at, trickJustCompleted: false });
  }
  let game = createGameState({
    deal,
    dealer: sessionBoard?.dealer ?? replayBoard?.record.dealer ?? SEATS[(handNumber - 1) % 4]!,
    vulnerability: sessionBoard?.vulnerability ?? replayBoard?.record.vulnerability ?? VULNERABILITY[(handNumber - 1) % 16]!,
    mode: state.sessionId ? "auction" : state.mode ?? "auction"
  });
  game = autoSelectMiniBridgeContract(game);
  return accept(base, { handNumber, game, handParticipants, ...replay, turnSince: at, lastHumanAt: at, trickJustCompleted: false });
}

function dealFreshHand(state: TableState, handNumber: number, random: () => number): ReturnType<typeof dealCards> {
  const humans = SEATS.filter((seat) => state.seats[seat].kind === "human");
  const eligible = state.mode === "minibridge" && !state.sessionId &&
    humans.length === 2 && humans.some((seat) => seat === "north" || seat === "south") &&
    humans.some((seat) => seat === "east" || seat === "west");
  if (!eligible) return dealCards(shuffle(createDeck(), random));

  const target = handNumber % 2 === 1 ? "NS" : "EW";
  for (;;) {
    const deal = dealCards(shuffle(createDeck(), random));
    const points = createGameState({ deal, dealer: "north", vulnerability: "None", mode: "minibridge" }).highCardPoints!;
    const ns = points.north + points.south;
    const ew = points.east + points.west;
    if ((target === "NS" && ns > ew) || (target === "EW" && ew > ns)) return deal;
  }
}

function autoSelectMiniBridgeContract(game: GameState): GameState {
  if (game.phase !== "contract-choice") return game;
  const declarer = game.currentActor;
  const dummy = SEATS[(SEATS.indexOf(declarer) + 2) % 4]!;
  const choice = chooseMiniBridgeContract(game.hands[declarer], game.hands[dummy], game.highCardPoints![declarer] + game.highCardPoints![dummy]);
  const selected = applyAction(game, { type: "chooseContract", seat: declarer, ...choice });
  return selected.ok ? selected.state : game;
}

/** The seat whose holder decides for `seat`, including a human dummy taking over for a bot declarer. */
export function deciderOf(state: TableState, seat: Seat): Seat {
  const game = state.game;
  if (game?.phase !== "play" || !game.contract) return seat;
  const declarer = game.contract.declarer;
  const dummy = dummyOf(game)!;
  const declarerState = state.seats[declarer];
  const dummyState = state.seats[dummy];
  const dummyCanTakeOver = declarerState.kind === "bot" && dummyState.kind === "human" &&
    (dummyState.standIn !== undefined || state.awaySince[dummyState.player] === undefined);
  if (dummyCanTakeOver && (seat === declarer || seat === dummy)) return dummy;
  return seat === dummy ? declarer : seat;
}

/** Whether the seated human controls this play, including both declaring hands after a bot declares. */
function controls(state: TableState, player: PlayerId, seat: Seat): boolean {
  const actingSeat = deciderOf(state, seat);
  const s = state.seats[actingSeat];
  return s.kind === "human" && s.player === player && s.standIn === undefined && actingSeat === seatOf(state, player);
}

/** Records an action that already passed the controller check; refuses when the rules do. Clears any claim notice. */
export function record(state: TableState, action: GameAction, at: number, byHuman: boolean): Outcome {
  if (!state.game) return refuse(state, "illegal");
  const result = applyAction(state.game, action);
  if (!result.ok) return refuse(state, result.error.code === "wrong-actor" ? "not-your-turn" : "illegal");
  const game = result.state;
  const trickJustCompleted = action.type === "play" && game.phase === "play" && game.currentTrick.length === 0;
  let totals = state.totals;
  const rubber = state.rubber && (game.phase === "complete" || game.phase === "passed-out") ? { rubber: recordRubberHand(state.rubber, rubberHandId(state.handNumber), game) } : {};
  const decisions = decisionsAfter(state, action, deciderOf(state, action.seat));
  const weights = [...(state.rubberWeights ?? [])];
  if (game.phase === "complete" && state.rubberTracking) {
    for (const { player } of state.rubberHandParticipants ?? []) {
      const seat = seatOf(state, player);
      const events = decisions.filter(d => d.player === player);
      const weight = seat ? handWeight(events, highCardPoints(game.initialDeal[seat])) : 1;
      const index = weights.findIndex(w => w.player === player);
      const previous = weights[index];
      const entry = { player, sum: (previous?.sum ?? 0) + weight,
        lossSum: (previous?.lossSum ?? previous?.sum ?? 0) + (seat ? hintWeight(events) : 1), count: (previous?.count ?? 0) + 1 };
      if (index < 0) weights.push(entry);
      else weights[index] = entry;
    }
  }
  const completedRubberParticipants = (game.phase === "complete" || game.phase === "passed-out") && state.rubberTracking
    ? { rubberParticipants: [...(state.rubberParticipants ?? []), ...(state.rubberHandParticipants ?? []).filter(participant =>
      !(state.rubberParticipants ?? []).some(existing => existing.player === participant.player && existing.side === participant.side))], rubberHandParticipants: undefined }
    : {};
  if (scoringOf(state) === "duplicate" && game.phase === "complete" && game.score && game.contract) {
    // score is signed from North-South's side: the side that scored plus is credited
    const { score } = game.score;
    totals = score >= 0 ? { ...totals, ns: totals.ns + score } : { ...totals, ew: totals.ew - score };
  }
  // Auto play lasts for one hand: when the last card is played, or the hand is passed out, those players get their seats back.
  let seats = game.phase === "complete" || game.phase === "passed-out" ? withoutAutoPlay(state.seats) : state.seats;
  // Record assistance for this decision before switching hints off for everyone.
  if (action.type === "bid" || action.type === "play") {
    for (const seat of SEATS) {
      const occupant = seats[seat];
      if (occupant.kind === "human" && occupant.hints) seats = { ...seats, [seat]: { ...occupant, hints: false } };
    }
  }
  const invalidation = game.phase === "complete" && scoringOf(state) === "rubber" && !state.sessionId ? { invalidation: {
    participants: state.handParticipants ?? SEATS.flatMap((seat) => state.seats[seat].kind === "human" ? [state.seats[seat].player] : []), votes: [], invalidated: false
  } } : {};
  return accept(withoutClaim(state), { game, decisions, hintSeen: undefined, rubberWeights: weights, totals, ...rubber, ...completedRubberParticipants, ...invalidation, seats, turnSince: at, trickJustCompleted, ...(action.type === "play" ? { ledHand: state.handNumber } : {}), ...(byHuman ? { lastHumanAt: at } : {}) });
}

/** Records one captured human participant's vote. A unanimous vote marks the rubber entry without hiding the hand. */
export function invalidateHand(state: TableState, player: PlayerId): Outcome {
  const review = state.invalidation;
  if (scoringOf(state) !== "rubber" || state.sessionId || !state.game || state.game.phase !== "complete" || !review || !review.participants.includes(player)) return refuse(state, "not-allowed");
  if (review.votes.includes(player) || review.invalidated) return { state };
  const votes = [...review.votes, player];
  const invalidated = review.participants.every((participant) => votes.includes(participant));
  const rubber = state.rubber && invalidated ? { rubber: { ...state.rubber, hands: state.rubber.hands.map((hand) => hand.handId === rubberHandId(state.handNumber) ? { ...hand, invalidated: true } : hand) } } : {};
  return accept(state, { invalidation: { ...review, votes, invalidated }, ...rubber });
}

export function act(state: TableState, player: PlayerId, message: { handNumber: number; revision: number; action: GameAction }, at: number): Outcome {
  if (!seatOf(state, player)) return refuse(state, "not-seated");
  if (state.pendingClaim) return refuse(state, "not-allowed");
  if (message.handNumber !== state.handNumber || message.revision !== state.revision) return refuse(state, "stale");
  if (!controls(state, player, message.action.seat)) return refuse(state, "not-your-turn");
  return record(state, message.action, at, true);
}

/**
 * Whether calls can no longer be taken back: the opening lead has shown the declaring side's hands, and another person
 * at the table would be bid against (or with) on that knowledge. It stays locked if the lead itself is taken back.
 */
export function auctionLocked(state: TableState): boolean {
  const game = state.game;
  if (!game?.contract || SEATS.filter((seat) => state.seats[seat].kind === "human").length < 2) return false;
  return state.ledHand === state.handNumber || game.completedTricks.length > 0 || game.currentTrick.length > 0;
}

/**
 * Takes back the sender's most recent call or card in the live hand, together with every bot action made since.
 * Refused when another human (not a stand-in bot) has acted after it, so nobody else's decision is ever undone, and
 * for a call once the auction is locked.
 */
export function takeBack(state: TableState, player: PlayerId, at: number): Outcome {
  const mine = seatOf(state, player);
  if (!mine) return refuse(state, "not-seated");
  const game = state.game;
  const own = state.seats[mine];
  if (!game || betweenHands(state) || (own.kind === "human" && own.standIn !== undefined)) return refuse(state, "not-allowed");
  // Partners who swapped seats this hand may not undo what the other made from that seat before the swap.
  const swapCursor = state.seatSwap?.hand === state.handNumber ? state.seatSwap.cursor : 0;
  const locked = auctionLocked(state);
  for (let count = game.history.cursor - 1; count >= swapCursor; count--) {
    const before = rewindTo(game, count);
    if (before.phase === "auction" && locked) return refuse(state, "not-allowed");
    const decider = deciderOf({ ...state, game: before }, game.history.actions[count]!.seat);
    if (decider === mine) return accept(withoutClaim(state), { game: before, decisions: state.decisions?.filter(d => d.cursor < count) ?? [], hintSeen: undefined, turnSince: at, lastHumanAt: at, trickJustCompleted: false });
    const s = state.seats[decider];
    if (s.kind === "human" && s.standIn === undefined) return refuse(state, "not-allowed");
  }
  return refuse(state, "not-allowed");
}

/** The host abandons the hand in progress: it is not scored, any replay is dropped, and the table returns to seating. */
export function cancelHand(state: TableState, player: PlayerId, at: number): Outcome {
  if (!seatOf(state, player)) return refuse(state, "not-seated");
  if (state.host !== player || betweenHands(state)) return refuse(state, "not-allowed");
  return accept(withoutGame(withoutClaim(state)), { seats: withoutAutoPlay(state.seats), turnSince: at, lastHumanAt: at, trickJustCompleted: false });
}

export function applyBotEvent(state: TableState, revision: number, action: GameAction, at: number): Outcome {
  if (revision !== state.revision || botToAct(state) !== action.seat) return { state };
  return record(state, action, at, false);
}

/** Skill of the bot deciding for a seat: its own bot or stand-in, or its controller's bot for dummy. */
function botSkill(state: TableState, seat: Seat): SkillLevel | undefined {
  const s = state.seats[deciderOf(state, seat)];
  if (s.kind === "bot") return s.skill;
  return s.kind === "human" ? s.standIn : undefined;
}

/** How the bot deciding for a seat bids and plays: a custom bot's dials, a named bot's preset, or the table's settings. */
function botConfig(state: TableState, seat: Seat): Pick<BotConfig, "aggression" | "traits"> {
  const s = state.seats[deciderOf(state, seat)];
  if (s.kind === "bot" && s.custom) return { traits: s.custom.traits };
  const character = s.kind === "bot" ? botCharacter(s.character) : undefined;
  return { aggression: character?.aggression ?? state.aggression ?? "normal" };
}

export function botToAct(state: TableState): Seat | undefined {
  const game = state.game;
  if (!game || (game.phase !== "auction" && game.phase !== "contract-choice" && game.phase !== "play") || state.pendingClaim) return undefined;
  return botSkill(state, game.currentActor) === undefined ? undefined : game.currentActor;
}

/** Takes no turn for BEN. */
const refuseTurn = async (): Promise<never> => { throw new Error("BEN didn't answer"); };
const NOBODY = { chooseBid: refuseTurn, chooseCard: refuseTurn };

/** The player who seated the BEN bot deciding this turn, or undefined when it isn't BEN's turn. */
export function benToAct(state: TableState): PlayerId | undefined {
  const seat = botToAct(state);
  const s = seat && state.seats[deciderOf(state, seat)];
  return s && s.kind === "bot" ? s.ben?.owner : undefined;
}

/**
 * What the bot to act does. `ben` is how to ask the BEN engine on a BEN seat's turn; the seat's Expert plays without it,
 * or when BEN fails. With `only`, nobody plays for a failing BEN and the promise rejects. `timeoutMs` is how long to wait for
 * it. Rejects with the reason of `ben.signal` if that aborts first.
 */
export async function chooseBotAction(state: TableState, ben?: Readonly<{ ask: BenTransport; signal?: AbortSignal; timeoutMs?: number; only?: true }>): Promise<GameAction | undefined> {
  const seat = botToAct(state);
  const game = state.game;
  if (seat === undefined || !game) return undefined;
  if (game.phase === "contract-choice") {
    const dummy = SEATS[(SEATS.indexOf(seat) + 2) % 4]!;
    const partnershipHcp = game.highCardPoints![seat] + game.highCardPoints![dummy];
    return { type: "chooseContract", seat, ...chooseMiniBridgeContract(game.hands[seat], game.hands[dummy], partnershipHcp) };
  }
  const skill = botSkill(state, seat)!;
  const partner = SEATS[(SEATS.indexOf(seat) + 2) % 4]!;
  // Expert bots add the endgame solver, key-card Blackwood and forcing passes to their rules. Benchmark tables play
  // the same bots, so a noticeable change here needs a new ladder version (`BENCHMARK_ENGINE_VERSION` in `packages/benchmark`).
  const engine = skill === "expert" ? "sim" : "rules";
  const config = { skill, partnerSkill: botSkill(state, partner) ?? "expert", biddingStyle: state.style, ...botConfig(state, seat), engine } as const;
  const builtIn = createBot(config, ONLINE_BOT);
  const bot = ben && benToAct(state) !== undefined ? createBenBot(config, ben.ask, ben.only ? NOBODY : builtIn,
    { ...(ben.signal ? { signal: ben.signal } : {}), ...(ben.timeoutMs ? { timeoutMs: ben.timeoutMs } : {}) }) : builtIn;
  if (game.phase === "auction") return { type: "bid", seat, bid: await bot.chooseBid(game.hands[seat], game.auction, seat, game.vulnerability) };
  return { type: "play", seat, card: await bot.chooseCard(playContextFor(game, seat)) };
}

/** When the next bot decision is due, or undefined when no bot is to act. */
export function botWake(state: TableState): number | undefined {
  return botToAct(state) === undefined ? undefined : state.turnSince + BOT_PAUSE_MS + (state.trickJustCompleted ? TRICK_PAUSE_MS : 0);
}
