import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Seat } from "@contractplay/core";
import { BOT_AGREEMENTS, type AgreementRequest } from "@contractplay/protocol";
import { partnerOf, seatNames } from "./labels.js";

type Props = {
  defenders: Seat[];
  request?: AgreementRequest | undefined;
  onAsk?: (defender: Seat) => void;
  onAnswer?: (answer: string) => void;
  disabled?: boolean;
  onClose(): void;
};

export function Agreements({ defenders, request, onAsk, onAnswer, disabled, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [answer, setAnswer] = useState("");
  useEffect(() => {
    const node = dialog.current!;
    if (node.showModal) node.showModal();
    else node.setAttribute("open", "");
    return () => node.close?.();
  }, []);
  return createPortal(<dialog ref={dialog} className="about-dialog agreements" aria-label="Leads and carding" onCancel={onClose}>
    <h2>Leads and carding</h2>
    {onAnswer && request ? <>
      <p>Declarer asks about {seatNames[request.defender]}’s play. Explain your partnership’s leads, signals and discards. Leave out your cards and guesses about partner’s hand.</p>
      <textarea aria-label="Partnership agreements" rows={4} maxLength={300} value={answer} onChange={e => setAnswer(e.target.value)} />
      <button className="primary-button" disabled={disabled || !answer.trim()} onClick={() => onAnswer(answer)}>Reply privately</button>
      <button className="secondary-button" disabled={disabled} onClick={() => onAnswer("No partnership agreements on leads or carding.")}>No agreements</button>
    </> : onAsk ? <>
      {request ? <p role="status"><strong>{seatNames[request.responder]} on {seatNames[request.defender]}’s play</strong><br/>
        {request.answer ?? "Waiting for a private reply. Playing a card ends the request."}</p>
        : <p>Ask the defender’s partner about their agreed leads, signals and discards.</p>}
      {(!request || request.answer) && defenders.filter(s => s !== request?.defender).map(s =>
        <button key={s} className="primary-button" disabled={disabled} onClick={() => onAsk(s)}>Ask {seatNames[partnerOf(s)]} about {seatNames[s]}’s play</button>)}
    </> : <p>{BOT_AGREEMENTS}</p>}
    <button className="secondary-button" onClick={onClose}>Close</button>
  </dialog>, document.body);
}
