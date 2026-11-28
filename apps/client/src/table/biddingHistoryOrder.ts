export type BiddingHistoryOrder = "newest" | "chronological";

export const biddingHistoryOrderStorageKey = "contractplay.biddingHistoryOrder";

export function loadBiddingHistoryOrder(storage: Pick<Storage, "getItem"> | undefined): BiddingHistoryOrder {
  try { return storage?.getItem(biddingHistoryOrderStorageKey) === "chronological" ? "chronological" : "newest"; }
  catch { return "newest"; }
}

export function saveBiddingHistoryOrder(storage: Pick<Storage, "setItem"> | undefined, order: BiddingHistoryOrder): void {
  try { storage?.setItem(biddingHistoryOrderStorageKey, order); } catch { /* the choice just won't be remembered */ }
}
