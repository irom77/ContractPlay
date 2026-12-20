import { useState } from "react";
import { summarizeRubber } from "@contractplay/core";
import type { TableView } from "@contractplay/protocol";
import { RubberLimit } from "../RubberLimit.js";
import type { Outgoing } from "./SeatingPanel.js";

export function LimitSettings({ view, send }: { view: TableView; send: (message: Outgoing) => void }) {
  const { limitVote: vote, rubber, handNumber, revision } = view;
  const finished = rubber && !!summarizeRubber(rubber).wonOn;
  const active = rubber?.lastDealer && !finished;
  const current = finished ? view.maxHands : rubber?.maxHands ?? view.maxHands;
  const [choice, setChoice] = useState(current);
  const minimum = active ? rubber.hands.filter(hand => !hand.invalidated).length + 1 : 1;
  const host = !!view.yourSeat && view.host === view.yourSeat;
  const unanimous = active && Object.values(view.seats).filter(s => s.kind === "human").length > 1;
  if (vote) {
    const answer = (approve: boolean) => send({ type: "answerRubberLimit", id: vote.id, approve });
    return <div className="menu-settings" role="group" aria-label="Hand limit vote">
      <p role="status">Maximum hands per rubber changes from <strong>{current ?? "Unlimited"}</strong> to <strong>{vote.maxHands ?? "Unlimited"}</strong> if everyone agrees. {vote.approved} of {vote.required} approved.</p>
      {!vote.voted && <button type="button" className="primary-button" onClick={() => answer(true)}>Approve</button>}
      <button type="button" className="secondary-button" onClick={() => answer(false)}>{host ? "Withdraw proposal" : vote.voted ? "Withdraw approval" : "Decline"}</button>
    </div>;
  }
  if (!host) return <p>Maximum hands per rubber{finished ? " (next rubber)" : ""}: <strong>{current ?? "Unlimited"}</strong></p>;
  return <div className="menu-settings" role="group" aria-label="Rubber limit">
    <RubberLimit value={choice} minimum={minimum} onChange={setChoice} />
    <button type="button" className="secondary-button" disabled={choice === current || (choice !== undefined && choice < minimum)}
      onClick={() => send({ type: "setRubberLimit", handNumber, revision, maxHands: choice ?? null })}>
      {unanimous ? "Propose limit" : "Apply limit"}
    </button>
    <span className="quiet-copy">{finished ? "Applies to the next rubber." : unanimous ? "All seated players must approve." : "Applies immediately."}</span>
  </div>;
}
