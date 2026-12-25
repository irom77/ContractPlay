import { describe, expect, it } from "vitest";
import {
  PLAYER_RATING_ALGORITHM_VERSION, PLAYER_RATING_ELIGIBILITY_SESSIONS, PLAYER_RATING_MAX_DEVIATION,
  updatePlayerRatings, type PlayerRating, type PlayerSessionOutcome
} from "./player-ratings.js";

const result = (playerId: string, side: "NS" | "EW", outcome: 0 | 0.5 | 1, sessionId = "rubber-1"): PlayerSessionOutcome => ({
  playerId, sessionId, format: "rubber", side, outcome, completedAt: 100
});
const prior = (rating: number, deviation = 100, sessionsPlayed = 0): PlayerRating => ({
  rating, deviation, volatility: 0.06, sessionsPlayed, rubberSessions: sessionsPlayed, duplicateSessions: 0
});

describe("player session ratings", () => {
  it("updates every player once per session against the opposing side's prior rating", () => {
    const snapshots = updatePlayerRatings(new Map(), [
      result("north-1", "NS", 1), result("north-2", "NS", 1), result("east-1", "EW", 0), result("east-2", "EW", 0)
    ]);
    expect(snapshots).toHaveLength(4);
    expect(snapshots.filter(({ playerId }) => playerId.startsWith("north")).every(({ rating }) => rating > 1500)).toBe(true);
    expect(snapshots.filter(({ playerId }) => playerId.startsWith("east")).every(({ rating }) => rating < 1500)).toBe(true);
    expect(snapshots[0]!.rating).toBeCloseTo(snapshots[1]!.rating, 8);
    expect(snapshots[2]!.rating).toBeCloseTo(snapshots[3]!.rating, 8);
    expect(snapshots.every(({ sessionsPlayed, rubberSessions }) => sessionsPlayed === 1 && rubberSessions === 1)).toBe(true);
  });

  it("counts a tie once and starts new players with high uncertainty", () => {
    const snapshots = updatePlayerRatings(new Map(), [result("a", "NS", 0.5), result("b", "EW", 0.5)]);
    expect(snapshots[0]!.rating).toBe(1500);
    expect(snapshots[0]!.deviation).toBeLessThan(350);
    expect(snapshots[0]!.deviation).toBeGreaterThan(200);
  });

  it("processes sessions chronologically and returns stable player ordering", () => {
    const inputs = [result("z", "NS", 1), result("a", "EW", 0)];
    const snapshots = updatePlayerRatings(new Map(), inputs);
    expect(snapshots.map(({ playerId }) => playerId)).toEqual(["a", "z"]);
  });

  it("omits players who appear on both sides of a session, leaving no rating when no contest remains", () => {
    const snapshots = updatePlayerRatings(new Map(), [result("a", "NS", 1), result("a", "EW", 0), result("b", "EW", 0)]);
    expect(snapshots).toEqual([]);
  });

  it("uses the 20 session and deviation threshold for ranked eligibility", () => {
    expect(PLAYER_RATING_ALGORITHM_VERSION).toBe("glicko-2-v1");
    expect(PLAYER_RATING_ELIGIBILITY_SESSIONS).toBe(20);
    expect(PLAYER_RATING_MAX_DEVIATION).toBe(100);
    const sessions = Array.from({ length: 20 }, (_, i) => [result("a", "NS", 1, `r-${i}`), result("b", "EW", 0, `r-${i}`)]).flat();
    const snapshots = updatePlayerRatings(new Map([ ["a", prior(1600, 90, 0)] ]), sessions);
    expect(snapshots[0]!.eligible).toBe(true);
  });

  it.each([
    [result("", "NS", 1)],
    [result("a", "NS", 0.25 as unknown as 0 | 0.5 | 1)],
    [result("a", "NS", 1), result("a", "NS", 1)],
    [result("a", "NS", 1), result("b", "EW", 0, "rubber-2")]
  ] as PlayerSessionOutcome[][])("rejects invalid session evidence", (...outcomes) => {
    expect(() => updatePlayerRatings(new Map(), outcomes)).toThrow();
  });

  it("rejects invalid stored rating values", () => {
    expect(() => updatePlayerRatings(new Map([["a", { ...prior(1500), deviation: 0 }]]), [])).toThrow(/rating/i);
  });
});

it("scales gains, losses and uncertainty individually, excluding zero weight from ranked counts", () => {
  const run = (weight: number) => updatePlayerRatings(new Map(), [
    { ...result("a", "NS", 1), weight }, { ...result("b", "EW", 0), weight }
  ]);
  const full = run(1);
  for (const [i, row] of run(.5).entries()) {
    expect(row.rating).toBeCloseTo((1500 + full[i]!.rating) / 2);
    expect(row.deviation).toBeCloseTo((350 + full[i]!.deviation) / 2);
  }
  expect(run(0)[0]).toMatchObject({ rating: 1500, deviation: 350, sessionsPlayed: 0 });
  expect(() => run(1.1)).toThrow();
});

it("applies the loss weight whenever the rating falls and the ordinary weight when it rises", () => {
  const run = (outcome: 0 | 0.5 | 1, weights: { weight?: number; lossWeight?: number }) => updatePlayerRatings(
    new Map([["a", prior(1700)], ["b", prior(1500)]]),
    [{ ...result("a", "NS", outcome), ...weights }, result("b", "EW", (1 - outcome) as 0 | 0.5 | 1)])[0]!;
  const auto = { weight: 0, lossWeight: 1 };
  expect(run(1, auto)).toMatchObject({ rating: 1700, deviation: 100, sessionsPlayed: 0 });
  expect(run(0, auto)).toEqual(run(0, {}));
  // A draw against a weaker side also costs rating.
  expect(run(0.5, {}).rating).toBeLessThan(1700);
  expect(run(0.5, auto)).toEqual(run(0.5, {}));
  // Older evidence has no loss weight and keeps its original scaling.
  expect(run(0, { weight: 0 }).rating).toBe(1700);
  expect(() => run(0, { weight: 0, lossWeight: 1.1 })).toThrow();
});
