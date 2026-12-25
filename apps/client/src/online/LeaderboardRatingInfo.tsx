/** Small click-to-open explanation for a lobby section. */
export function LobbyInfo({ label, children }: { label: string; children: string }) {
  return <details className="lobby-info">
    <summary aria-label={`About ${label}`} title={`About ${label}`}>i</summary>
    <p>{children}</p>
  </details>;
}

/** Brief explanation shared by the lobby panel and full human leaderboard. */
export function LeaderboardRatingInfo() {
  return <LobbyInfo label="human ratings">Ratings use Glicko-2. A completed online rubber counts against the opposing side’s previous rating. Hints and AutoPlay can reduce your share of the rating change. Hints scale gains and losses alike; AutoPlay only reduces gains. Your first two hinted decisions per deal are free. If you use more, using Hints on at least 80% of your choices in bidding or play cuts that deal’s weight to 75%, or 50% for both phases. AutoPlay making a choice gives the deal zero weight for a rating gain, unless you started with 5 HCP or less, but a rating loss still counts. Forced cards and bid explanations are free. Your average deal weight scales your session update. Ratings are provisional until a player has 20 sessions and rating uncertainty (deviation) falls below 100.</LobbyInfo>;
}
