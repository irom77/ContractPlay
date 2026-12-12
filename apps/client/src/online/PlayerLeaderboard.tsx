import { ContractPlayBrand } from "../ContractPlayBrand.js";
import { Fragment, useEffect, useState } from "react";
import { ReloadButton } from "../table/ReloadButton.js";
import { LeaderboardRatingInfo } from "./LeaderboardRatingInfo.js";
import { getPlayerRatingHistory, type PlayerLeaderboardRating, type PlayerRatingHistory } from "./connection.js";

type HistoryState = Readonly<{ publicId: string; status: "loading" | "error" | "ready"; history?: PlayerRatingHistory }>;

function playerTable(players: readonly PlayerLeaderboardRating[], ranked: boolean, openId: string | undefined,
  onToggle: (publicId: string) => void, historyState: HistoryState | undefined) {
  if (!players.length) return <p className="quiet-copy">No {ranked ? "ranked" : "provisional"} players yet.</p>;
  return <div className="benchmark-rankings player-rankings"><table><thead><tr>{ranked ? <th>Rank</th> : <th>Status</th>}
    <th>Player</th><th>Rating ± RD</th><th>Sessions</th></tr></thead><tbody>
    {players.map((player, index) => <Fragment key={player.publicId}>
      <tr key={player.publicId}>
        <td>{ranked ? index + 1 : "Provisional"}</td>
        <td><button className="text-button" type="button" aria-expanded={openId === player.publicId}
          aria-controls={`player-rating-details-${player.publicId}`} aria-label={`${player.displayName} rating details`}
          onClick={() => onToggle(player.publicId)}>{player.displayName}</button></td>
        <td>{player.rating.toFixed(0)} ± {player.deviation.toFixed(0)}</td>
        <td>{player.sessionsPlayed} sessions · {player.rubberSessions} rubber · {player.duplicateSessions} duplicate</td>
      </tr>
      {openId === player.publicId && <tr key={`${player.publicId}-details`}>
        <td colSpan={4}><section id={`player-rating-details-${player.publicId}`} className="player-rating-details" aria-label={`${player.displayName} rating details`}>
          <p>Glicko-2 compares each completed session with the opposing side’s previous rating. A session counts as one rating period; players on the same side share the result. RD (rating deviation) measures uncertainty: a higher RD means less certainty. Ratings start at 1500 with an RD of 350. A player becomes ranked after 20 sessions and an RD below 100.</p>
          {historyState?.publicId !== player.publicId || historyState.status === "loading" ? <p role="status">Loading rating history…</p>
            : historyState.status === "error" ? <p role="alert">Rating history is unavailable right now. Try again later.</p>
              : historyState.history?.entries.length ? <div className="player-rating-history"><table><thead><tr><th>Date</th><th>Format</th><th>Result</th><th>Opponents</th><th>Rating before</th><th>Rating after</th></tr></thead>
                <tbody>{historyState.history.entries.map((entry, entryIndex) => <tr key={`${entry.completedAt}-${entryIndex}`}>
                  <td>{new Date(entry.completedAt).toLocaleDateString()}</td><td>{entry.format}</td><td>{entry.outcome}{entry.weight !== undefined && <small> · {Number((entry.weight * 100).toFixed(1))}% weight after assistance</small>}</td>
                  <td>{entry.opponents.join(", ") || "—"}</td><td>{entry.beforeRating.toFixed(0)} ± {entry.beforeDeviation.toFixed(0)}</td>
                  <td>{entry.afterRating.toFixed(0)} ± {entry.afterDeviation.toFixed(0)}</td>
                </tr>)}</tbody></table></div> : <p className="quiet-copy">No rating history is available.</p>}
          {historyState?.status === "ready" && historyState.history && historyState.history.entries.length >= 100 && <p className="quiet-copy">Showing the latest 100 sessions.</p>}
        </section></td>
      </tr>}
    </Fragment>)}
  </tbody></table></div>;
}

export function PlayerLeaderboard({ baseUrl }: { baseUrl: string }) {
  const [ratings, setRatings] = useState<readonly PlayerLeaderboardRating[]>();
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const [historyState, setHistoryState] = useState<HistoryState>();

  useEffect(() => {
    let active = true;
    void fetch(`${baseUrl.replace(/\/+$/, "")}/api/players/leaderboard`).then(async response => {
      if (!response.ok) throw new Error("unavailable");
      const body: unknown = await response.json();
      if (typeof body !== "object" || body === null || !Array.isArray((body as { ratings?: unknown }).ratings)) throw new Error("invalid response");
      if (active) setRatings((body as { ratings: PlayerLeaderboardRating[] }).ratings);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [baseUrl]);

  useEffect(() => {
    if (!openId) { setHistoryState(undefined); return; }
    let active = true;
    setHistoryState({ publicId: openId, status: "loading" });
    void getPlayerRatingHistory(baseUrl, openId).then(history => {
      if (active) setHistoryState({ publicId: openId, status: "ready", history });
    }).catch(() => { if (active) setHistoryState({ publicId: openId, status: "error" }); });
    return () => { active = false; };
  }, [baseUrl, openId]);

  const togglePlayer = (publicId: string) => setOpenId(current => current === publicId ? undefined : publicId);

  const ranked = ratings?.filter(player => player.eligible) ?? [];
  const provisional = ratings?.filter(player => !player.eligible) ?? [];
  return <main className="app-shell"><section className="empty-table lobby" aria-label="Human player leaderboard">
    <div className="start-bar"><ContractPlayBrand />
      <span className="table-tools-row"><a className="secondary-button" href="/#/online">Back to lobby</a><ReloadButton /></span></div>
    <section className="lobby-panel player-leaderboard-panel"><div className="section-heading"><h1>Human leaderboard</h1><LeaderboardRatingInfo /></div>
      <p className="quiet-copy">One rating across completed authenticated sessions. Each rubber contributes one result; only server-recorded play counts.</p>
      {error ? <p role="alert">The human leaderboard is unavailable right now. Try again later.</p>
        : ratings === undefined ? <p role="status">Loading human ratings…</p>
          : ratings.length === 0 ? <p className="quiet-copy">Ratings start with sessions recorded after rollout. Finish an eligible online rubber to appear here.</p>
            : <><h2>Ranked players</h2>{playerTable(ranked, true, openId, togglePlayer, historyState)}<h2>Provisional players</h2>{playerTable(provisional, false, openId, togglePlayer, historyState)}</>}
    </section>
  </section></main>;
}
