import { SEATS } from "@contractplay/core";
import type { Deal, GameState, HandRecord, Seat } from "@contractplay/core";
import type { PublicGame, SeatInfo, TableSummary, TableView } from "@contractplay/protocol";
import { sideOf } from "./claim.js";
import { auctionLocked, canDeal, readyNeeded } from "./hand.js";
import { canPlayAgain, isPlayingAgain } from "./play-again.js";
import { swapPartner } from "./partner-swap.js";
import { betweenHands, scoringOf, seatOf, type PlayerId, type SeatState, type TableState } from "./state.js";

const seatInfo = (state: TableState, s: SeatState, viewer?: PlayerId): SeatInfo => {
  if (s.kind === "human") return { kind: "human", name: s.name, away: state.awaySince[s.player] !== undefined,
    ...(viewer !== undefined && s.hints && !s.standIn ? { hints: true as const } : {}),
    ...(s.standIn ? { standIn: s.standIn } : {}), ...(s.autoPlay ? { autoPlay: true as const } : {}) };
  if (s.kind === "empty") return s;
  // Who chose a bot stays with the table: only the owner of a custom bot learns that it is theirs.
  return { kind: "bot", skill: s.skill, ...(s.character ? { character: s.character } : {}), ...(s.ben ? { ben: true as const } : {}),
    ...(s.custom ? { custom: { name: s.custom.name, traits: s.custom.traits, ...(s.custom.owner === viewer ? { id: s.custom.id } : {}) } } : {}) };
};

const seatsFor = (state: TableState, viewer?: PlayerId): Record<Seat, SeatInfo> =>
  Object.fromEntries(SEATS.map((seat) => [seat, seatInfo(state, state.seats[seat], viewer)])) as Record<Seat, SeatInfo>;

export function summaryOf(state: TableState): TableSummary {
  const seats = seatsFor(state);
  const maxHands = state.nextMaxHands === undefined ? state.rubber?.maxHands : state.nextMaxHands;
  return { id: state.id, ...(state.benchmark ? { benchmark: true } : {}), name: state.name, style: state.style, mode: state.mode ?? "auction", scoring: scoringOf(state), ...(maxHands ? { maxHands } : {}), aggression: state.aggression ?? "normal", seats, handInProgress: !betweenHands(state) };
}

/**
 * The game as `viewer` may see it: only own cards, plus dummy once the opening lead is made (dummy sees
 * declarer's cards from then too, so the partners share a view), and, for the claimer's opponents, the claiming side's
 * seat while its claim is pending.
 */
function publicGame(state: TableState, viewerSeat: Seat): PublicGame | undefined {
  const g = state.game;
  if (!g) return undefined;
  const declarer = g.contract?.declarer ?? (g.phase === "contract-choice" ? g.currentActor : undefined);
  const dummy = declarer ? SEATS[(SEATS.indexOf(declarer) + 2) % 4] : undefined;
  const dummyShown = g.completedTricks.length > 0 || g.currentTrick.length > 0 || (g.phase === "contract-choice" && viewerSeat === g.currentActor);
  const viewerIsDummy = dummyShown && viewerSeat === dummy;
  const claimShown = state.pendingClaim !== undefined && sideOf(viewerSeat) !== sideOf(state.pendingClaim.seat);
  const hands = Object.fromEntries(SEATS.map((seat) => [
    seat, seat === viewerSeat || (claimShown && seat === state.pendingClaim!.seat) || (dummyShown && seat === dummy) || (viewerIsDummy && seat === declarer) ? [...g.hands[seat]] : []
  ])) as unknown as Deal;
  return shownGame(g, hands);
}

const shownGame = (g: GameState, hands: Deal): PublicGame => ({
    phase: g.phase, mode: g.mode ?? "auction", ...(g.highCardPoints ? { highCardPoints: g.highCardPoints } : {}), dealer: g.dealer, vulnerability: g.vulnerability, currentActor: g.currentActor,
    auction: g.auction, ...(g.contract ? { contract: g.contract } : {}), hands,
    currentTrick: g.currentTrick, completedTricks: g.completedTricks, ...(g.score ? { score: g.score } : {}),
    trickLeader: g.trickLeader, ...(g.claim ? { claim: g.claim } : {})
});

/**
 * A replayed hand's notice for everyone at the table. Only once it is over: the original result, whether earlier
 * results were rescored, and the earlier results themselves (without the original play).
 */
function replayOf(state: TableState): TableView["replay"] {
  const record = state.replay?.record;
  if (!record?.replay) return undefined;
  const { firstPlayedAt, rescored, original } = record.replay;
  const shown = Object.fromEntries(Object.entries(record).filter(([key]) => key !== "original")) as HandRecord;
  return betweenHands(state) ? { firstPlayedAt, rescored, original, record: shown } : { firstPlayedAt };
}

/** Between hands after one has been played: the seats that have confirmed the next hand and those it still waits for. */
function nextHandOf(state: TableState): TableView["nextHand"] {
  if (!state.game || !betweenHands(state)) return undefined;
  const ready = state.nextHandReady ?? [];
  const needed = readyNeeded(state);
  const seatsWhere = (test: (player: PlayerId) => boolean) => SEATS.filter((seat) => {
    const s = state.seats[seat];
    return s.kind === "human" && test(s.player);
  });
  return { ready: seatsWhere((player) => ready.includes(player)), waitingOn: seatsWhere((player) => needed.includes(player) && !ready.includes(player)) };
}

/**
 * What a client sees. Whoever plays the finished hand again sees that hand as at any table, with the table's own totals
 * and next deal; the others see the finished hand, with the replay beside it.
 */
export function viewFor(state: TableState, player: PlayerId | undefined, session?: NonNullable<TableView["session"]>): TableView {
  const view = tableView(state, player, session);
  const again = state.playAgain;
  const allowed = canPlayAgain(state, player) ? { canPlayAgain: true as const } : {};
  if (!again) return { ...view, ...allowed };
  const { seat, table } = again;
  const by = { seat, name: (table.seats[seat] as Extract<SeatState, { kind: "human" }>).name };
  if (isPlayingAgain(state, player)) {
    const { score, contract } = state.game!;
    return { ...tableView(table, player), listed: view.listed, totals: view.totals, canDeal: view.canDeal,
      ...(view.nextHand ? { nextHand: view.nextHand } : {}), ...allowed,
      playAgain: { by, ...(score && contract ? { original: { contract, score } } : {}) } };
  }
  // Everyone at the table has seen the whole deal, so those watching see every hand.
  return { ...view, ...allowed, ...(view.revealed && table.game
    ? { playAgain: { by, watch: { game: shownGame(table.game, table.game.hands), seats: seatsFor(table) } } } : {}) };
}

/** Builds the game data of one table for a client. */
function tableView(state: TableState, player: PlayerId | undefined, session?: NonNullable<TableView["session"]>): TableView {
  const yourSeat = seatOf(state, player);
  const mine = state.decisions?.filter(d => d.player === player);
  const hints = mine?.some(d => d.hinted);
  const auto = mine?.some(d => d.auto);
  const hostSeat = seatOf(state, state.host);
  const game = yourSeat ? publicGame(state, yourSeat) : undefined;
  const pending = state.pendingClaim;
  const replay = replayOf(state);
  const nextHand = nextHandOf(state);
  const waitingOn = pending ? pending.responders.filter((seat) => !pending.accepted.includes(seat)) : [];
  const review = state.invalidation;
  const proposal = state.swapProposal;
  const canProposeSwap = !!player && !proposal && !state.pendingClaim && swapPartner(state, player) !== undefined;
  return {
    ...summaryOf(state),
    seats: seatsFor(state, player),
    listed: state.listed, revision: state.revision, handNumber: state.handNumber, totals: { ...state.totals },
    ...(state.rubber ? { rubber: state.rubber } : {}),
    ...(review ? { invalidation: { votes: review.votes.length, required: review.participants.length, eligible: !!player && review.participants.includes(player), voted: !!player && review.votes.includes(player), invalidated: review.invalidated } } : {}),
    ...(state.limitVote && yourSeat ? { limitVote: {
      id: state.limitVote.id, maxHands: state.limitVote.maxHands, approved: state.limitVote.approved.length,
      required: state.limitVote.participants.length, voted: !!player && state.limitVote.approved.includes(player)
    } } : {}),
    ...(proposal && (player === proposal.from || player === proposal.to)
      ? { swapProposal: { id: proposal.id, from: seatOf(state, proposal.from)!, to: seatOf(state, proposal.to)! } } : {}),
    ...(yourSeat && auctionLocked(state) ? { auctionLocked: true as const } : {}),
    ...(canProposeSwap ? { canProposeSwap: true as const } : {}),
    ...(yourSeat && state.seatSwap?.hand === state.handNumber ? { seatSwap: { side: state.seatSwap.side } } : {}),
    ...(hostSeat ? { host: hostSeat } : {}),
    ...(yourSeat ? { yourSeat } : {}),
    ...(yourSeat && mine && betweenHands(state) ? { assistance: auto ? hints ? "Both" : "AutoPlay" : hints ? "Hints" : "Unaided" } : {}),
    canDeal: canDeal(state, player) && (!state.sessionId || (session !== undefined && !session.complete && !session.waitingForTables && session.completedBoards === state.handNumber)),
    ...(game ? { game } : {}),
    ...(yourSeat && state.agreement && (yourSeat === state.agreement.asker || yourSeat === state.agreement.responder)
      ? { agreement: state.agreement } : {}),
    ...(pending ? { claim: { seat: pending.seat, tricks: pending.tricks, waitingOn, madeAt: pending.madeAt } } : {}),
    ...(state.claimRejected ? { claimRejected: { ...state.claimRejected } } : {}),
    ...(session ? { session } : {}),
    ...(replay ? { replay } : {}),
    ...(nextHand ? { nextHand } : {}),
    ...((yourSeat || (!!player && review?.participants.includes(player))) && state.game && betweenHands(state) ? { revealed: state.game.initialDeal } : {})
  };
}

/** A listed benchmark table as an unseated public observer may see it. Never use a synthetic player seat here. */
export function observerViewFor(state: TableState, session?: NonNullable<TableView["session"]>): TableView {
  const source = state.game;
  const game = source ? {
    phase: source.phase, dealer: source.dealer, vulnerability: source.vulnerability, currentActor: source.currentActor,
    auction: source.auction, ...(source.contract ? { contract: source.contract } : {}),
    hands: { north: [], east: [], south: [], west: [] },
    currentTrick: source.currentTrick, completedTricks: source.completedTricks,
    ...(source.score ? { score: source.score } : {}), trickLeader: source.trickLeader,
    ...(source.claim ? { claim: source.claim } : {})
  } satisfies NonNullable<TableView["game"]> : undefined;
  const completed = (source?.phase === "complete" || source?.phase === "passed-out")
    && state.benchmark?.boardSource === "generated" && state.sessionBoard !== undefined
    && session !== undefined && session.completedBoards > state.sessionBoard.index;
  return {
    ...summaryOf(state), listed: state.listed, revision: state.revision, handNumber: state.handNumber,
    totals: { ...state.totals }, canDeal: false, observer: true,
    ...(game ? { game } : {}), ...(completed ? { revealed: source!.initialDeal } : {}),
    ...(state.invalidation ? { invalidation: { votes: state.invalidation.votes.length, required: state.invalidation.participants.length, eligible: false, voted: false, invalidated: state.invalidation.invalidated } } : {})
  };
}
