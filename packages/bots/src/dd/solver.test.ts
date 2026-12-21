import { describe, expect, it } from "vitest";
import { DDS_FIXTURE as cases } from "./dds-fixture.js";
import { handMasks, scoreMoves, solveTricks } from "./solver.js";


describe("double-dummy solver", () => {
  it("scores every legal card as bridge-dds does", () => {
    expect(cases).toHaveLength(60);
    for (const { position, scores } of cases) {
      expect([...scoreMoves(position)!].sort((a, b) => a[0] - b[0])).toEqual(scores);
      expect(solveTricks(position)).toBe(Math.max(...scores.map(([, score]) => score)));
    }
  });

  it("gives up past its node budget and reports the nodes it used", () => {
    const deep = cases.reduce((most, item) => item.scores.length > most.scores.length ? item : most);
    const stats = { nodes: 0 };
    expect(scoreMoves(deep.position, { maxNodes: 3, stats })).toBeUndefined();
    expect(stats.nodes).toBeGreaterThan(3);
  });

  it("rejects positions that cannot occur", () => {
    const hands = handMasks([[{ suit: 0, rank: 12 }], [{ suit: 0, rank: 11 }], [{ suit: 0, rank: 10 }], [{ suit: 0, rank: 9 }]]);
    expect(solveTricks({ hands, trump: -1, leader: 0, trick: [] })).toBe(1);
    expect(() => solveTricks({ hands: [...hands.slice(0, 4), hands[0]!, ...hands.slice(5)], trump: -1, leader: 0, trick: [] })).toThrow(RangeError);
    expect(() => solveTricks({ hands, trump: -1, leader: 1, trick: [{ seat: 0, suit: 1, rank: 0 }] })).toThrow(RangeError);
  });
});
