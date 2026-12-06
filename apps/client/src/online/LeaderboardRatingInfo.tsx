/** Small click-to-open explanation for a lobby section. */
export function LobbyInfo({ label, children }: { label: string; children: string }) {
  return <details className="lobby-info">
    <summary aria-label={`About ${label}`} title={`About ${label}`}>i</summary>
    <p>{children}</p>
  </details>;
}

/** Brief explanation shared by the lobby panel and full human leaderboard. */
export function LeaderboardRatingInfo() {
  return <LobbyInfo label="human ratings">Ratings use Glicko-2. Each completed session is one result against the opposing side’s previous rating. Players on the same side share the result. Ratings are provisional until a player has 20 sessions and rating uncertainty (deviation) falls below 100.</LobbyInfo>;
}
