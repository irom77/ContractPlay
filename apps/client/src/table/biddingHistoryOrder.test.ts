import { describe, expect, it } from "vitest";
import { loadBiddingHistoryOrder, saveBiddingHistoryOrder } from "./biddingHistoryOrder.js";

describe("bidding history order preference", () => {
  it("defaults to newest first and remembers chronological order", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    expect(loadBiddingHistoryOrder(storage)).toBe("newest");
    saveBiddingHistoryOrder(storage, "chronological");
    expect(loadBiddingHistoryOrder(storage)).toBe("chronological");
  });

  it("falls back to newest first for invalid values or inaccessible storage", () => {
    const invalid = { getItem: () => "reverse" };
    const throwing = { getItem: () => { throw new Error("unavailable"); } };
    expect(loadBiddingHistoryOrder(invalid)).toBe("newest");
    expect(loadBiddingHistoryOrder(throwing)).toBe("newest");
  });
});
