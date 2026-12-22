import { useId, useRef, useState } from "react";
import type { Rubber, RubberSummary } from "@contractplay/core";
import { useDismiss } from "../dismiss.js";

/** Count only earlier valid deals so recording the result never advances the displayed hand. */
export function rubberHandLabel(rubber: Rubber): string {
  let number = 1;
  for (const hand of rubber.hands) {
    if (hand.handId === rubber.activeHandId) break;
    if (!hand.invalidated) number++;
  }
  return rubber.maxHands ? `Hand ${number} of ${rubber.maxHands}` : `Hand ${number}`;
}

export function GameProgress({ summary }: { summary: RubberSummary }) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const button = useRef<HTMLButtonElement>(null);
  // Tapping plain felt on a tablet need not take focus away, so blur alone would leave it open.
  useDismiss(open, (target) => !!button.current?.contains(target), () => setOpen(false));

  const game = summary.games.at(-1);
  if (!game || game.winner) return null;
  const won = summary.gamesWon;
  const gamesLabel = (["NS", "EW"] as const)
    .map(side => `${side} ${won[side]} ${won[side] === 1 ? "game" : "games"} won`).join(", ");

  return <button ref={button} type="button" className="game-progress"
    aria-label={`Contract points toward game, NS ${game.below.NS}, EW ${game.below.EW}. Games won: ${gamesLabel}`}
    aria-describedby={open ? tooltipId : undefined}
    onPointerEnter={event => { if (event.pointerType === "mouse") setOpen(true); }}
    onPointerLeave={event => { if (event.pointerType === "mouse") setOpen(false); }}
    onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}
    onBlur={() => setOpen(false)}
    onClick={event => { event.currentTarget.focus(); setOpen(true); }}>
    {(["NS", "EW"] as const).map(side =>
      <span key={side}><span className="side-label">{side}</span> <span className="games-won" aria-hidden="true">
        {[0, 1].map(index => index < won[side] ? "●" : "○").join("")}
      </span> <strong>{game.below[side]}</strong>/100</span>
    )}
    {open && <span id={tooltipId} role="tooltip">
      <strong>Contract points toward game</strong>
      NS needs {100 - game.below.NS} more points.<br />
      EW needs {100 - game.below.EW} more points.<br />
      Partial contracts add up until one side reaches 100. Then both counters reset.<br />
      Games won: NS {won.NS}, EW {won.EW}. The first side to win two games wins the rubber.
    </span>}
  </button>;
}
