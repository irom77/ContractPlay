import type { Hand, Suit } from "@contractplay/core";

const suitOrder: readonly Suit[] = ["spades", "hearts", "diamonds", "clubs"];

/** Chooses a simple MiniBridge contract from declarer's hand, dummy, and their combined HCP. */
export function chooseMiniBridgeContract(
  declarerHand: Hand,
  dummy: Hand,
  partnershipHcp: number
): Readonly<{ level: number; strain: Suit | "notrump" }> {
  const fit = suitOrder.find((suit) =>
    declarerHand.filter((card) => card.suit === suit).length + dummy.filter((card) => card.suit === suit).length >= 8
  );
  const strain = fit ?? "notrump";
  if (partnershipHcp < 25) return { level: 1, strain };
  return { level: strain === "notrump" ? 3 : strain === "hearts" || strain === "spades" ? 4 : 5, strain };
}
