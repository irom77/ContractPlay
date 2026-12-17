import type { RubberSummary } from "@contractplay/core";

export function GameProgress({ summary }: { summary: RubberSummary }) {
  const game = summary.games.at(-1);
  if (!game || game.winner) return null;

  return <div className="game-progress" role="group" aria-label="Contract points toward game"
    title="Contract points below the line. First to 100 wins the game.">
    {(["NS", "EW"] as const).map(side =>
      <span key={side}>{side} <strong>{game.below[side]}</strong>/100</span>
    )}
  </div>;
}
