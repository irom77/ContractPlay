import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tricksWonBySide, type BiddingStyle, type GameState, type Seat } from "@contractplay/core";
import { buildExpertReplay } from "../expertReplay.js";
import { contractText, samePartnership, seatNames, seats } from "./labels.js";
import { TableView } from "./TableView.js";

type Props = { game: GameState; bottomSeat: Seat; biddingStyle?: BiddingStyle };

export function ExpertReplayButton(props: Props) {
  const [snapshot, setSnapshot] = useState<Props>();
  const button = useRef<HTMLButtonElement>(null);
  if (props.game.phase !== "complete" || !props.game.contract) return null;
  function back() {
    setSnapshot(undefined);
    button.current?.focus();
  }
  return <>
    <button ref={button} className="secondary-button" type="button" onClick={() => setSnapshot(props)}>Replay with Expert bots</button>
    {snapshot && createPortal(<ExpertReplay {...snapshot} onBack={back} />, document.body)}
  </>;
}

function outcome(taken: number, target: number) {
  const delta = taken - target;
  return `${taken} (${delta === 0 ? "=" : delta > 0 ? "+" + delta : delta})`;
}

export function ExpertReplay({ game, bottomSeat, biddingStyle, onBack }: Props & { onBack(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [frames, setFrames] = useState<readonly GameState[]>();
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [running, setRunning] = useState(false);
  const [calls, setCalls] = useState(false);
  const [last, setLast] = useState(false);
  const frame = frames?.[cursor];
  const done = cursor === 52;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal?.();
    const controller = new AbortController();
    buildExpertReplay(game, controller.signal, biddingStyle).then(
      positions => { if (!controller.signal.aborted) setFrames(positions); },
      () => { if (!controller.signal.aborted) setFailed(true); }
    );
    return () => { controller.abort(); element.close?.(); };
  }, [game, biddingStyle]);

  function move(to: number, auto = false) {
    setLast(false);
    setCalls(false);
    setRunning(auto && to < 52);
    setCursor(to);
  }

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => move(cursor + 1, true), cursor && cursor % 4 === 0 ? 2000 : 1000);
    return () => window.clearTimeout(timer);
  }, [running, cursor]);

  const contract = game.contract!;
  const side = samePartnership(contract.declarer, "north") ? "ns" : "ew";
  const original = tricksWonBySide(game)[side];
  const taken = frame ? tricksWonBySide(frame)[side] : 0;
  const target = contract.level + 6;
  const diff = taken - original;
  const comparison = diff === 0 ? "the same number of tricks" :
    `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} trick${Math.abs(diff) === 1 ? "" : "s"}`;

  return <dialog ref={dialog} className="expert-dialog" aria-label="Expert replay" onCancel={event => { event.preventDefault(); event.currentTarget.close(); onBack(); }}>
    <div className="app-shell">
      {frame ? <div className="game-layout online-table play-layout">
        <TableView game={frame} handLayout="line" bottomSeat={bottomSeat} fixedSeatHands showBottomHand={false} botSeats={seats}
          displayedTrick={last || !frame.currentTrick.length ? frame.completedTricks.at(-1) ?? [] : frame.currentTrick}
          showCalls={calls} onToggleCalls={() => { setRunning(false); setCalls(!calls); }}
          lastTrickOpen={last} onToggleLastTrick={() => { setRunning(false); setLast(!last); }}
          statusText="Expert replay" ariaLabel="Expert play" cardsDisabled />
      </div> : <p className="expert-loading" role="status">{failed ? "Unable to prepare this replay." : "Preparing Expert replay…"}</p>}
      <div className="expert-controls">
        {frame && <>
          <div className="expert-summary" role="status">
            <strong>{contractText(contract)} by {seatNames[contract.declarer]}</strong>
            <span>Original {outcome(original, target)}</span>
            <span>Experts {done ? outcome(taken, target) : taken}</span>
            {done && <strong>Declarer took {comparison}</strong>}
          </div>
          <span>Card {cursor} of 52</span>
          <button type="button" className="secondary-button" disabled={!cursor} onClick={() => move(cursor - 1)}>Prev</button>
          <button type="button" className="primary-button" disabled={done} onClick={() => { setLast(false); setCalls(false); setRunning(!running); }}>{running ? "Pause" : "Auto-play"}</button>
          <button type="button" className="secondary-button" disabled={done} onClick={() => move(cursor + 1)}>Next</button>
        </>}
        <button type="button" className="secondary-button" onClick={() => { dialog.current?.close?.(); onBack(); }}>Back to result</button>
      </div>
    </div>
  </dialog>;
}
