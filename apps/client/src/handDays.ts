import type { SavedHand } from "@contractplay/persistence";

export type HandDay = { key: string; label: string; hands: SavedHand[] };

/** Groups hands, already sorted newest first, by the local calendar day they were played. */
export function groupByDay(hands: readonly SavedHand[], now = new Date()): HandDay[] {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString();
  const days: HandDay[] = [];
  for (const hand of hands) {
    const played = new Date(hand.savedAt);
    const key = played.toDateString();
    const last = days.at(-1);
    if (last?.key === key) { last.hands.push(hand); continue; }
    const label = key === now.toDateString() ? "Today" : key === yesterday ? "Yesterday"
      : played.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
    days.push({ key, label, hands: [hand] });
  }
  return days;
}
