import type { SavedHand } from "@contractplay/persistence";

export const isOnlineHand = (hand: SavedHand): boolean => hand.id.startsWith("online-");
export const newestHands = (hands: readonly SavedHand[]): SavedHand[] => [...hands].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt) || b.id.localeCompare(a.id));

/** Keep a newest-first view without discarding any saved hands. */
export function retainHandHistory(hands: readonly SavedHand[]): SavedHand[] {
  return newestHands(hands);
}
