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
function swapped(state: TableState, seat: Seat) {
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
    seatSwap: { hand: state.handNumber, cursor: state.game?.history.cursor ?? 0, side: partnership(seat) }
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
  return accept(withoutKeys(state, "swapProposal"), swapped(state, pair.seat));
}

/** Drops a proposal once its two players are no longer humans partnered in their own seats. */
export function checkSwapProposal(state: TableState): TableState {
  const proposal = state.swapProposal;
  return proposal && swapPartner(state, proposal.from)?.partner !== proposal.to ? withoutKeys(state, "swapProposal") : state;
}
