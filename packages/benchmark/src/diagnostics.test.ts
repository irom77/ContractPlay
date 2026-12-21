import { describe, expect, it } from "vitest";
import type { Contract, Seat } from "@contractplay/core";
import { auctionDiagnosis, cardLosses, ddTricks, playPhase, type DdTable } from "./diagnostics.js";

// Rows S, H, D, C, NT; columns N, E, S, W (the DDS layout).
type Row = [number, number, number, number];
function table(rows: Partial<Record<"S" | "H" | "D" | "C" | "N", Row>>, parNS: number): DdTable {
  const empty: Row = [6, 6, 6, 6];
  return { parNS, tricks: [rows.S ?? empty, rows.H ?? empty, rows.D ?? empty, rows.C ?? empty, rows.N ?? empty] };
}
const contract = (level: Contract["level"], strain: Contract["strain"], declarer: Seat, doubled: Contract["doubled"] = 0): Contract => ({ level, strain, declarer, doubled });

describe("ddTricks", () => {
  it("reads the strain row and the declarer column", () => {
    const dd = table({ H: [9, 4, 10, 3] }, 0);
    expect(ddTricks(dd, contract(2, "hearts", "south"))).toBe(10);
    expect(ddTricks(dd, contract(2, "hearts", "west"))).toBe(3);
  });
});

describe("auctionDiagnosis", () => {
  it("is par for both sides when the contract scores the par result", () => {
    const result = auctionDiagnosis(table({ S: [10, 3, 10, 3] }, 420), contract(4, "spades", "north"), "None");
    expect(result).toMatchObject({ ddScoreNS: 420, NS: { category: "par", imps: 0 }, EW: { category: "par", imps: 0 } });
  });

  it("charges a missed game to the side that stopped low", () => {
    const result = auctionDiagnosis(table({ S: [10, 3, 10, 3] }, 420), contract(2, "spades", "north"), "None");
    expect(result.ddScoreNS).toBe(170);
    expect(result.NS).toEqual({ category: "missed-game", imps: -6 });
    expect(result.EW).toEqual({ category: "gained", imps: 6 });
  });

  it("names a missed slam, an overbid, a wrong strain and a wrong declarer", () => {
    expect(auctionDiagnosis(table({ S: [12, 1, 12, 1] }, 980), contract(4, "spades", "north"), "None").NS.category).toBe("missed-slam");
    expect(auctionDiagnosis(table({ S: [9, 4, 9, 4] }, 140), contract(4, "spades", "north"), "None").NS.category).toBe("overbid");
    expect(auctionDiagnosis(table({ S: [11, 2, 11, 2], H: [10, 3, 10, 3] }, 450), contract(4, "hearts", "north"), "None").NS.category).toBe("wrong-strain");
    expect(auctionDiagnosis(table({ N: [9, 3, 10, 3] }, 430), contract(3, "notrump", "north"), "None").NS.category).toBe("wrong-declarer");
  });

  it("charges the defenders who let a part score through when they could outbid it", () => {
    // NS make 2S; EW make 3H, so par is EW +140.
    const result = auctionDiagnosis(table({ S: [8, 5, 8, 5], H: [4, 9, 4, 9] }, -140), contract(2, "spades", "north"), "None");
    expect(result.NS.category).toBe("gained");
    expect(result.EW.category).toBe("outbid");
  });

  it("charges a missed penalty when the defenders could only double a cheap sacrifice", () => {
    // EW make 4H; NS sacrifice in 4S two down. Par is 4S doubled, NS -300; undoubled it is only -100.
    const result = auctionDiagnosis(table({ S: [8, 5, 8, 5], H: [3, 10, 3, 10] }, -300), contract(4, "spades", "north"), "None");
    expect(result.EW.category).toBe("missed-penalty");
    expect(result.NS.category).toBe("gained");
  });

  it("charges the defenders' double when the doubled contract makes", () => {
    // EW make 4H vulnerable for par; NS double it and it makes, 790 instead of 620.
    const result = auctionDiagnosis(table({ H: [8, 10, 8, 9] }, -620), contract(4, "hearts", "east", 1), "EW");
    expect(result.ddScoreNS).toBe(-790);
    expect(result.NS).toEqual({ category: "bad-double", imps: -5 });
  });

  it("charges a pass-out to the side that had a contract", () => {
    const result = auctionDiagnosis(table({ S: [3, 10, 3, 10] }, -420), null, "None");
    expect(result).toMatchObject({ ddScoreNS: 0, EW: { category: "passed-out", imps: -9 }, NS: { category: "gained", imps: 9 } });
  });
});

describe("cardLosses", () => {
  it("charges each drop in declarer's double-dummy tricks to the side that played the card", () => {
    // Declarer north. Before any card DD says 10; east's lead keeps 10, south (declarer side) drops one, and west's card hands it back, costing the defence one.
    const plays: Seat[] = ["east", "south", "west", "north"];
    expect(cardLosses([10, 10, 9, 10, 10], plays, "north")).toEqual([0, 1, 1, 0]);
  });

  it("treats cards past the end of the analysis as free", () => {
    expect(cardLosses([7], ["east", "south"], "north")).toEqual([0, 0]);
  });
});

describe("playPhase", () => {
  it("separates the opening lead, tricks 1 to 7 and the late tricks", () => {
    expect(playPhase(0)).toBe("lead");
    expect(playPhase(1)).toBe("early");
    expect(playPhase(27)).toBe("early");
    expect(playPhase(28)).toBe("late");
  });
});
