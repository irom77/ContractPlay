import { useEffect, useState } from "react";
import { ReloadButton } from "../table/ReloadButton.js";
import { LeaderboardRatingInfo } from "./LeaderboardRatingInfo.js";

type PlayerRating = Readonly<{
  displayName: string;
  rating: number;
  deviation: number;
  eligible: boolean;
  sessionsPlayed: number;
  rubberSessions: number;
  duplicateSessions: number;
}>;

function playerTable(players: readonly PlayerRating[], ranked: boolean) {
  if (!players.length) return <p className="quiet-copy">No {ranked ? "ranked" : "provisional"} players yet.</p>;
  return <div className="benchmark-rankings player-rankings"><table><thead><tr>{ranked ? <th>Rank</th> : <th>Status</th>}
    <th>Player</th><th>Rating ± RD</th><th>Sessions</th></tr></thead><tbody>
    {players.map((player, index) => <tr key={`${player.displayName}:${index}`}>
      <td>{ranked ? index + 1 : "Provisional"}</td><td>{player.displayName}</td>
      <td>{player.rating.toFixed(0)} ± {player.deviation.toFixed(0)}</td>
      <td>{player.sessionsPlayed} sessions · {player.rubberSessions} rubber · {player.duplicateSessions} duplicate</td>
    </tr>)}
  </tbody></table></div>;
}

export function PlayerLeaderboard({ baseUrl }: { baseUrl: string }) {
  const [ratings, setRatings] = useState<readonly PlayerRating[]>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`${baseUrl.replace(/\/+$/, "")}/api/players/leaderboard`).then(async response => {
      if (!response.ok) throw new Error("unavailable");
      const body: unknown = await response.json();
      if (typeof body !== "object" || body === null || !Array.isArray((body as { ratings?: unknown }).ratings)) throw new Error("invalid response");
      if (active) setRatings((body as { ratings: PlayerRating[] }).ratings);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [baseUrl]);

  const ranked = ratings?.filter(player => player.eligible) ?? [];
  const provisional = ratings?.filter(player => !player.eligible) ?? [];
  return <main className="app-shell"><section className="empty-table lobby" aria-label="Human player leaderboard">
    <div className="start-bar"><span className="brand"><span className="brand-mark">C</span>ContractPlay</span>
      <span className="table-tools-row"><a className="secondary-button" href="/#/online">Back to lobby</a><ReloadButton /></span></div>
    <section className="lobby-panel player-leaderboard-panel"><div className="section-heading"><h1>Human leaderboard</h1><LeaderboardRatingInfo /></div>
      <p className="quiet-copy">One rating across completed authenticated sessions. Each rubber contributes one result; only server-recorded play counts.</p>
      {error ? <p role="alert">The human leaderboard is unavailable right now. Try again later.</p>
        : ratings === undefined ? <p role="status">Loading human ratings…</p>
          : ratings.length === 0 ? <p className="quiet-copy">Ratings start with sessions recorded after rollout. Finish an eligible online rubber to appear here.</p>
            : <><h2>Ranked players</h2>{playerTable(ranked, true)}<h2>Provisional players</h2>{playerTable(provisional, false)}</>}
    </section>
  </section></main>;
}
