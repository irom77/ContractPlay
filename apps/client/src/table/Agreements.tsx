import { usePreviewMode } from "../ContractPlayBrand.js";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cardId, type Seat, type TrickCard } from "@contractplay/core";
import { BOT_AGREEMENTS, type AgreementRequest } from "@contractplay/protocol";
import { useBackdropDismiss } from "../dismiss.js";
import { cardLabel, partnerOf, seatNames } from "./labels.js";

type Props = {
  selected?: TrickCard | undefined;
  defenders: Seat[];
  request?: AgreementRequest | undefined;
  onAsk?: (defender: Seat) => void;
  onAnswer?: (answer: string) => void;
  disabled?: boolean;
  onClose(): void;
};

export function Agreements({ selected, defenders, request, onAsk, onAnswer, disabled, onClose }: Props) {
  const preview = usePreviewMode();
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropDismiss(onClose);
  const [answer, setAnswer] = useState("");
  const card = selected?.card ?? request?.card;
  const defender = selected?.seat ?? request?.defender;
  useEffect(() => {
    const node = dialog.current!;
    if (!preview && node.showModal) node.showModal();
    else node.setAttribute("open", "");
    const anchor = card && document.querySelector(`[data-agreement-card="${cardId(card)}"]`);
    function position() {
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = node.offsetWidth;
      const left = rect.right + 12 + width <= innerWidth ? rect.right + 12 : rect.left - width - 12;
      if (left < 0) {
        node.removeAttribute("style");
        return;
      }
      const top = Math.max(0, Math.min(innerHeight - node.offsetHeight, (rect.top + rect.bottom - node.offsetHeight) / 2));
      Object.assign(node.style, { margin: "0", left: left + "px", top: top + "px" });
    }
    position();
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
      node.close?.();
    };
  }, [card, preview]);
  return createPortal(<dialog ref={dialog} className="about-dialog agreements" aria-label="Leads and carding" onCancel={onClose} {...backdrop}>
    <h2>Leads and carding</h2>
    {card && defender && <strong>{seatNames[defender]} played the {cardLabel(card)}</strong>}
    {onAnswer && request ? <>
      <p>Declarer asks about {seatNames[request.defender]}’s play. Explain your partnership’s leads, signals and discards. Leave out your cards and guesses about partner’s hand.</p>
      <textarea aria-label="Partnership agreements" rows={4} maxLength={300} value={answer} onChange={e => setAnswer(e.target.value)} />
      <button className="primary-button" disabled={disabled || !answer.trim()} onClick={() => onAnswer(answer)}>Reply privately</button>
      <button className="secondary-button" disabled={disabled} onClick={() => onAnswer("No partnership agreements on leads or carding.")}>No agreements</button>
    </> : onAsk ? <>
      {request ? <p role="status"><strong>{seatNames[request.responder]} on {seatNames[request.defender]}’s play</strong><br/>
        {request.answer ?? "Waiting for a private reply. Playing a card ends the request."}</p>
        : <p>Ask the defender’s partner about their agreed leads, signals and discards.</p>}
      {(!request || request.answer) && (selected ? [selected.seat] : defenders).filter(s => s !== request?.defender).map(s =>
        <button key={s} className="primary-button" disabled={disabled} onClick={() => onAsk(s)}>Ask {seatNames[partnerOf(s)]} about {seatNames[s]}’s play</button>)}
    </> : <p>{BOT_AGREEMENTS}</p>}
    <button className="secondary-button" onClick={onClose}>Close</button>
  </dialog>, document.body);
}
