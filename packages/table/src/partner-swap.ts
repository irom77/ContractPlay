import { partnership, SEATS, type Seat } from "@contractplay/core";
import { accept, betweenHands, refuse, seatOf, withoutKeys, type Outcome, type PlayerId, type TableState } from "./state.js";

const partnerSeat = (seat: Seat): Seat => SEATS[(SEATS.indexOf(seat) + 2) % 4]!;

/** Duplicate sessions and benchmarks keep their seats fixed. */
const fixedSeats = (state: TableState) => state.sessionId !== undefined || state.benchmark !== undefined;

/** The human playing `seat` themselves: not away behind a stand-in and not on Auto play. */
function ownPlayer(state: TableState, seat: Seat): PlayerId | undefined {
  const occupant = state.seats[seat];
  return occupant.kind === "human" && occupant.standIn === undefined ? occupant.player : undefined;
}

/**
 * Whether partners at `seat` may agree to swap now without either learning hidden cards: between hands, or in the play
 * when they are the declaring side and dummy is face up, so each has already seen what the other's seat shows.
 */
function swapRevealsNothing(state: TableState, seat: Seat): boolean {
  const game = state.game;
  if (!game || betweenHands(state)) return true;
  return game.phase === "play" && !!game.contract && partnership(game.contract.declarer) === partnership(seat)
    && (game.completedTricks.length > 0 || game.currentTrick.length > 0);
}

/** The partner `player` may agree to swap seats with now: both are humans playing their own seats, and a swap reveals no hidden cards. */
export function swapPartner(state: TableState, player: PlayerId): { seat: Seat; partner: PlayerId } | undefined {
  const seat = seatOf(state, player);
  if (fixedSeats(state) || !seat || ownPlayer(state, seat) !== player || !swapRevealsNothing(state, seat)) return undefined;
  const partner = ownPlayer(state, partnerSeat(seat));
  return partner === undefined ? undefined : { seat, partner };
}

/** The seats with `seat` and its partner's occupants exchanged, and the swap recorded so it cannot be taken back across. */
function swapped(state: TableState, seat: Seat, reason: "turn" | "agreed") {
  const other = partnerSeat(seat);
  // A hint seen, or shown, for a seat's pending decision stays with that seat: whoever moves into it decides with that help.
  const hinted = [seat, other].find(s => {
    const occupant = state.seats[s];
    return occupant.kind === "human" && (state.hintSeen === occupant.player || !!occupant.hints);
  });
  const heir = hinted && state.seats[partnerSeat(hinted)];
  return {
    seats: { ...state.seats, [seat]: state.seats[other], [other]: state.seats[seat] },
    ...(heir?.kind === "human" ? { hintSeen: heir.player } : {}),
    seatSwap: { hand: state.handNumber, cursor: state.game?.history.cursor ?? 0, reason, side: partnership(seat) }
  };
}

/** Asks the sender's partner to swap seats. The revision stays, so nobody's pending call or card goes stale. */
export function proposeSwap(state: TableState, player: PlayerId): Outcome {
  const pair = swapPartner(state, player);
  if (!pair || state.swapProposal || state.pendingClaim) return refuse(state, "not-allowed");
  return { state: { ...state, swapProposal: { id: state.revision, from: player, to: pair.partner } } };
}

/** The partner accepts or declines; the proposer may withdraw with `approve: false`. */
export function answerSwap(state: TableState, player: PlayerId, id: number, approve: boolean): Outcome {
  const proposal = state.swapProposal;
  if (!proposal || proposal.id !== id) return refuse(state, "stale");
  if (player !== proposal.from && player !== proposal.to) return refuse(state, "not-allowed");
  if (!approve) return { state: withoutKeys(state, "swapProposal") };
  const pair = swapPartner(state, proposal.from);
  if (player !== proposal.to || !pair || pair.partner !== proposal.to || state.pendingClaim) return refuse(state, "not-allowed");
  const change = swapped(state, pair.seat, "agreed");
  // Once this hand's contract is set, whoever now holds the declaring seat is the side's declarer.
  const contract = state.game?.contract;
  const holder = contract && state.declarerTurn?.hand === state.handNumber && partnership(contract.declarer) === partnership(pair.seat)
    ? change.seats[contract.declarer] : undefined;
  const declarers = holder?.kind === "human" ? { declarers: { ...state.declarers, [partnership(pair.seat)]: holder.player } } : {};
  return accept(withoutKeys(state, "swapProposal"), { ...change, ...declarers });
}

/**
 * Once a hand's contract is set, before the opening lead: when both partners on the declaring side are humans playing
 * their own seats and the same one declared the side's last such contract, they swap seats so the other declares.
 */
export function takeDeclarerTurn(state: TableState): TableState {
  const game = state.game;
  if (!game?.contract || game.phase !== "play" || fixedSeats(state) || state.declarerTurn?.hand === state.handNumber
    || game.completedTricks.length > 0 || game.currentTrick.length > 0) return state;
  const declarer = game.contract.declarer;
  const side = partnership(declarer);
  const declarerTurn = { hand: state.handNumber, cursor: game.history.cursor, ...(state.declarers ? { before: state.declarers } : {}) };
  const player = ownPlayer(state, declarer);
  const partner = ownPlayer(state, partnerSeat(declarer));
  if (player === undefined || partner === undefined) return { ...state, declarerTurn };
  if (state.declarers?.[side] !== player) return { ...state, declarerTurn, declarers: { ...state.declarers, [side]: player } };
  return { ...withoutKeys(state, "agreement", "swapProposal"), ...swapped(state, declarer, "turn"), declarerTurn, declarers: { ...state.declarers, [side]: partner } };
}

/** The declarer record as it was before this hand's contract, for when the contract is taken back or the hand cancelled. */
export function undoDeclarerTurn(state: TableState, cursor = 0): Partial<Record<keyof TableState, unknown>> {
  const turn = state.declarerTurn;
  return turn?.hand === state.handNumber && cursor < turn.cursor ? { declarers: turn.before, declarerTurn: undefined } : {};
}

/** Drops a proposal once its two players are no longer humans partnered in their own seats. */
export function checkSwapProposal(state: TableState): TableState {
  const proposal = state.swapProposal;
  return proposal && swapPartner(state, proposal.from)?.partner !== proposal.to ? withoutKeys(state, "swapProposal") : state;
}
