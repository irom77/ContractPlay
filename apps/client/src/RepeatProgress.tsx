import { cardId, impsFor, partnership, scoreContract, SEATS } from "@contractplay/core";
import { savedHandName } from "./handNames.js";
import type { SavedHand } from "@contractplay/persistence";

export function compareAttempts(hands: readonly SavedHand[]) {
  const previous = new Map<string, SavedHand>();
  return [...hands].sort((a, b) => Date.parse(a.savedAt) - Date.parse(b.savedAt)).flatMap(hand => {
    const { game, playerSeat } = hand;
    if (!playerSeat || !game.score || !game.contract || hand.pbnMetadata?.invalidated || !Number.isFinite(Date.parse(hand.savedAt))) return [];
    const key = JSON.stringify([hand.onlineHistory?.ownerPlayerId, playerSeat, game.mode ?? "auction", game.dealer,
      ...SEATS.map(seat => game.initialDeal[seat].map(cardId).sort())]);
    const last = previous.get(key);
    previous.set(key, hand);
    if (!last?.game.score || !last.game.contract || last.id === hand.id) return [];
    const oldScore = scoreContract(last.game.contract, last.game.score.tricksTaken, game.vulnerability).score;
    const role = playerSeat === game.contract.declarer ? "Declarer" : partnership(playerSeat) === partnership(game.contract.declarer) ? "Dummy" : "Defender";
    return [{ hand, last, role, imps: impsFor((game.score.score - oldScore) * (partnership(playerSeat) === "NS" ? 1 : -1)) }];
  });
}

function change(imps: number) {
  return `${imps > 0 ? "+" : ""}${imps} ${Math.abs(imps) === 1 ? "IMP" : "IMPs"}`;
}

export function RepeatProgress({ hands }: { hands: readonly SavedHand[] }) {
  const rows = compareAttempts(hands);
  if (!rows.length) return null;
  const recent = rows.filter(r => Date.parse(r.hand.savedAt) >= Date.now() - 30 * 86400000);
  const summary = (items: typeof rows) => items.length ? <span>{items.filter(r => r.imps > 0).length} improved · {items.filter(r => !r.imps).length} unchanged · {items.filter(r => r.imps < 0).length} worse · {(items.reduce((sum, r) => sum + r.imps, 0) / items.length).toFixed(1)} IMPs on average</span> : "No repeats";
  const trend = rows.slice(-30);
  return <details><summary>Repeated hands · {rows.length} comparisons</summary>
    <p>Compared with your previous result in the same seat on the same deal, rescored at the latest vulnerability. Positive IMPs mean your side did better.</p>
    <p>Last 30 days · {summary(recent)}</p>
    <p>All repeats · {summary(rows)}</p>
    {["Declarer", "Defender", "Dummy"].map(role => {
      const group = rows.filter(r => r.role === role);
      return group.length ? <p key={role}>{role} · {summary(group)}</p> : null;
    })}
    <p>Latest {trend.length} repeats, oldest first</p>
    <svg viewBox="0 0 300 54" width="100%" role="img" aria-label="IMP changes above and below zero">
      <path d="M0 27H300" stroke="currentColor" opacity=".4" />
      {trend.map(({ hand, imps }, i) => <rect key={hand.id} x={(i + .1) * 300 / trend.length} width={240 / trend.length}
        y={27 - Math.max(imps, 0)} height={Math.abs(imps) || 1} fill="currentColor"><title>{change(imps)}</title></rect>)}
    </svg>
    <ul>{rows.reverse().map(({ hand, last, role, imps }) => <li key={hand.id}>
      <strong>{change(imps)}</strong> · {new Date(hand.savedAt).toLocaleDateString()} · {role}
      <br /><span style={{ overflowWrap: "anywhere" }}>{savedHandName(hand)}</span> · {last.assistance ?? "Unknown"} → {hand.assistance ?? "Unknown"}
    </li>)}</ul>
  </details>;
}
