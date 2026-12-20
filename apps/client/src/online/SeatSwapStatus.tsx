import type { Seat } from "@contractplay/core";
import type { TableView } from "@contractplay/protocol";
import type { Outgoing } from "./SeatingPanel.js";

const nameAt = (view: TableView, seat: Seat) => {
  const occupant = view.seats[seat];
  return occupant.kind === "human" ? occupant.name : "Your partner";
};

/** A pending seat swap between partners, and a notice once partners have swapped during this hand. */
export function SeatSwapStatus({ view, send }: { view: TableView; send: (message: Outgoing) => void }) {
  const proposal = view.swapProposal;
  if (proposal && view.yourSeat) {
    const answer = (approve: boolean) => send({ type: "answerSeatSwap", id: proposal.id, approve });
    return proposal.from === view.yourSeat
      ? <div className="online-status" role="group" aria-label="Seat swap">
        <span>Waiting for {nameAt(view, proposal.to)} to agree to swap seats.</span>
        <button className="secondary-button" type="button" onClick={() => answer(false)}>Withdraw</button>
      </div>
      : <div className="online-status" role="group" aria-label="Seat swap">
        <span>{nameAt(view, proposal.from)} asks to swap seats with you. You would trade seats and hands.</span>
        <button className="primary-button" type="button" onClick={() => answer(true)}>Swap seats</button>
        <button className="secondary-button" type="button" onClick={() => answer(false)}>Decline</button>
      </div>;
  }
  const swap = view.seatSwap;
  // The notice stays until the first trick is complete.
  if (!swap || (view.game?.completedTricks.length ?? 0) > 0) return null;
  const [first, second] = swap.side === "NS" ? ["north", "south"] as const : ["east", "west"] as const;
  const names = `${nameAt(view, first)} and ${nameAt(view, second)}`;
  return <p className="online-status" role="status">
    {swap.reason === "turn" ? `${names} swapped seats so partners take turns declaring.` : `${names} swapped seats.`}
  </p>;
}
