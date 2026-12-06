/** Brief explanation shared by the lobby panel and full human leaderboard. */
export function LeaderboardRatingInfo() {
  return <details className="leaderboard-rating-info">
    <summary aria-label="How human ratings are calculated" title="How ratings are calculated">i</summary>
    <p>Ratings use Glicko-2. Each completed session is one result against the opposing side’s previous rating. Players on the same side share the result. Ratings are provisional until a player has 20 sessions and rating uncertainty (deviation) falls below 100.</p>
  </details>;
}
