import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tricksWonBySide, type BiddingStyle, type GameState, type Seat } from "@contractplay/core";
import { buildExpertAuction, buildExpertPlay, buildExpertReplay } from "../expertReplay.js";
import { compactCallLabel, contractText, samePartnership, seatNames, seats } from "./labels.js";
import { TableView } from "./TableView.js";

type Props = {
  game: GameState;
  bottomSeat: Seat;
  biddingStyle?: BiddingStyle;
  /** Deals the hand again for the player. Where it is given, Replay first asks who plays; without it only Expert bots can. */
  onPlayYourself?: (() => void) | undefined;
  /** Added to what playing it yourself means, such as who can watch. */
  playNote?: string | undefined;
};

export function ReplayButton({ onOpenChange, ...props }: Props & { onOpenChange?: (open: boolean) => void }) {
  const [snapshot, setSnapshot] = useState<Props>();
  const button = useRef<HTMLButtonElement>(null);
  if (props.game.phase !== "complete" || !props.game.contract) return null;
  function back() {
    setSnapshot(undefined);
    onOpenChange?.(false);
    button.current?.focus();
  }
  return <>
    <button ref={button} className="secondary-button expert-replay-button" type="button" onClick={() => { setSnapshot(props); onOpenChange?.(true); }}>{props.onPlayYourself ? "Replay" : "Replay with Expert bots"}</button>
    {snapshot && createPortal(<ExpertReplay {...snapshot} onBack={back}
      onPlayYourself={snapshot.onPlayYourself && (() => { back(); snapshot.onPlayYourself!(); })} />, document.body)}
  </>;
}

function outcome(taken: number, target: number) {
  const delta = taken - target;
  return `${taken} (${delta === 0 ? "=" : delta > 0 ? "+" + delta : delta})`;
}

export function ExpertReplay({ game, bottomSeat, biddingStyle, onPlayYourself, playNote, onBack, previewStage }: Props & { onBack(): void; previewStage?: "choose" | "rebid" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // MiniBridge has no auction to rebid.
  const expertStage = game.mode === "minibridge" ? "original" : "choose";
  const [stage, setStage] = useState<"who" | "choose" | "original" | "rebid" | "play">(previewStage ?? (onPlayYourself ? "who" : expertStage));
  const [auction, setAuction] = useState<GameState>();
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
    if (previewStage) return; // Keep the gallery controls interactive.
    element.showModal?.();
    return () => element.close?.();
  }, [previewStage]);

  useEffect(() => {
    if (stage === "who" || stage === "choose" || (stage === "rebid" && auction)) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function prepare() {
      if (stage === "rebid") {
        const result = await buildExpertAuction(game, signal, biddingStyle);
        if (!signal.aborted) setAuction(result);
      } else {
        const positions = auction
          ? await buildExpertPlay(auction, signal, biddingStyle)
          : await buildExpertReplay(game, signal, biddingStyle);
        if (!signal.aborted) setFrames(positions);
      }
    }
    prepare().catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [game, biddingStyle, stage, auction]);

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

  const contract = auction?.contract ?? game.contract!;
  const originalLabel = <>{contractText(game.contract!)} by {seatNames[game.contract!.declarer]}</>;
  const side = samePartnership(contract.declarer, "north") ? "ns" : "ew";
  const original = tricksWonBySide(game)[side];
  const taken = frame ? tricksWonBySide(frame)[side] : 0;
  const target = contract.level + 6;
  const diff = taken - original;
  const comparison = diff === 0 ? "the same number of tricks" :
    `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} trick${Math.abs(diff) === 1 ? "" : "s"}`;

  const backButton = <button type="button" className="secondary-button" onClick={() => { dialog.current?.close?.(); onBack(); }}>Back to result</button>;

  return <dialog ref={dialog} open={previewStage ? true : undefined} className="expert-dialog" aria-label={stage === "who" ? "Replay" : "Expert replay"} onCancel={event => { event.preventDefault(); event.currentTarget.close(); onBack(); }}>
    <div className="app-shell">
      {!frame ? <div className="expert-options">
        {stage === "who" ? <>
          <h2>Replay this hand</h2>
          <p>Original contract · {originalLabel}</p>
          <button type="button" className="primary-button" onClick={onPlayYourself}>Play it yourself</button>
          <button type="button" className="secondary-button" onClick={() => setStage(expertStage)}>Watch Expert bots</button>
          <p>Playing it yourself deals the same cards again. It does not count toward your scores.{playNote ? ` ${playNote}` : ""}</p>
        </> : stage === "choose" ? <>
          <h2>Replay with Expert bots</h2>
          <p>Original contract · {originalLabel}</p>
          <button type="button" className="primary-button" onClick={() => setStage("original")}>Replay original contract</button>
          <button type="button" className="secondary-button" onClick={() => setStage("rebid")}>Rebid with Expert bots</button>
          <p>Review the new auction before deciding whether to play it.</p>
        </> : stage === "rebid" && auction ? <>
          <h2>Expert auction</h2>
          <p>Original contract · {originalLabel}</p>
          <table aria-label="Expert calls">
            <thead><tr>{seats.map(seat => <th key={seat}>{seatNames[seat]}</th>)}</tr></thead>
            <tbody>{Array.from({ length: Math.ceil((seats.indexOf(game.dealer) + auction.auction.length) / 4) }, (_, row) =>
              <tr key={row}>{seats.map((seat, column) => {
                const call = auction.auction[row * 4 + column - seats.indexOf(game.dealer)];
                return <td key={seat}>{call && compactCallLabel(call.bid)}</td>;
              })}</tr>
            )}</tbody>
          </table>
          <strong>{auction.contract ? <>Experts · {contractText(contract)} by {seatNames[contract.declarer]}</> : "Passed out"}</strong>
          {auction.contract && <button type="button" className="primary-button" onClick={() => setStage("play")}>Play Expert contract</button>}
        </> : <p role="status">{failed ? "Unable to prepare this replay." : "Preparing Expert replay…"}</p>}
        {backButton}
      </div> : <>
        <div className="game-layout play-layout">
          <TableView game={frame} handLayout="line" bottomSeat={bottomSeat} botSeats={seats}
            displayedTrick={last || !frame.currentTrick.length ? frame.completedTricks.at(-1) ?? [] : frame.currentTrick}
            showCalls={calls} onToggleCalls={(show) => { if (show) setRunning(false); setCalls(show); }}
            lastTrickOpen={last} onToggleLastTrick={(open) => { if (open) setRunning(false); setLast(open); }}
            statusText={`Trick ${Math.min(13, frame.completedTricks.length + 1)} of 13`} ariaLabel="Expert play" mode={{ label: "Expert replay", frame: "replay" }} cardsDisabled />
        </div>
        <div className="expert-controls">
          <div className="expert-summary" role="status">
            <strong>{contractText(contract)} by {seatNames[contract.declarer]}</strong>
            <span>Original {auction ? originalLabel : outcome(original, target)}</span>
            <span>Experts {done ? outcome(taken, target) : taken}</span>
            {done && !auction && <strong>Declarer took {comparison}</strong>}
          </div>
          <span>Card {cursor} of 52</span>
          <button type="button" className="secondary-button" disabled={!cursor} onClick={() => move(cursor - 1)}>Prev</button>
          <button type="button" className="primary-button" onClick={() => move(done ? 0 : cursor, !running)}>{running ? "Pause" : "Auto-play"}</button>
          <button type="button" className="secondary-button" disabled={done} onClick={() => move(cursor + 1)}>Next</button>
          {backButton}
        </div>
      </>}
    </div>
  </dialog>;
}
