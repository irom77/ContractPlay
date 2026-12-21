import { describe, expect, it } from "vitest";
import { diagnosticOutcome, parseBaseline } from "./benchmark-double-dummy.js";

describe("double-dummy table diagnostics", () => {
  const input = { source: "bridge-dds-1.4.0" as const, parNS: -620,
    tricks: [[0, 0, 0, 0], [8, 10, 8, 9], [4, 4, 5, 4], [3, 4, 6, 4], [2, 6, 8, 7]] };
  it("judges the auction for each partnership against par, and the play against the contract's double-dummy tricks", () => {
    const contract = { declarer: "east", strain: "hearts", doubled: 0, level: 4 } as const;
    expect(diagnosticOutcome(input, contract, 8, "EW")).toEqual({
      auction: { NS: { gap: 0, imps: 0, category: "par" }, EW: { gap: 0, imps: 0, category: "par" } },
      declarerShortfall: 2, defenseTricksPrevented: 2 });
    // Stopping in 2H with ten tricks: 170 instead of the vulnerable game's 620.
    expect(diagnosticOutcome(input, { ...contract, level: 2 }, 10, "EW")).toEqual({
      auction: { NS: { gap: 450, imps: 10, category: "gained" }, EW: { gap: -450, imps: -10, category: "missed-game" } },
      declarerShortfall: 0, defenseTricksPrevented: 0 });
    // North–South double the making game: 790.
    expect(diagnosticOutcome(input, { ...contract, doubled: 1 }, 10, "EW").auction.NS).toEqual({ gap: -170, imps: -5, category: "bad-double" });
    expect(diagnosticOutcome(input, null, null, "Both")).toEqual({
      auction: { NS: { gap: 620, imps: 12, category: "gained" }, EW: { gap: -620, imps: -12, category: "passed-out" } },
      declarerShortfall: null, defenseTricksPrevented: null });
  });

  it("accepts only complete numeric results for the supported solver", () => {
    expect(parseBaseline(input)).toEqual(input);
    for (const patch of [{ parNS: 0.1 }, { parNS: 8000 }, { source: "unknown" }, { tricks: [] },
      { tricks: input.tricks.map(() => [3, "4", 6, 4]) }, { tricks: input.tricks.map(() => [14, 4, 6, 4]) }]) {
      expect(parseBaseline({ ...input, ...patch })).toBeNull();
    }
  });
});
