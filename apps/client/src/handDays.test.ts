import { expect, it } from "vitest";
import type { SavedHand } from "@contractplay/persistence";
import { groupByDay } from "./handDays.js";

const at = (id: string, ...date: [number, number, number, number, number]) => ({ id, savedAt: new Date(...date).toISOString() }) as SavedHand;

it("groups hands by local day, keeping their order, and names today and yesterday", () => {
  const older = at("d", 2026, 11, 20, 12, 0);
  const days = groupByDay([at("a", 2027, 0, 1, 9, 0), at("b", 2027, 0, 1, 0, 1), at("c", 2026, 11, 31, 23, 59), older], new Date(2027, 0, 1, 10, 0));
  expect(days.map((day) => day.hands.map((hand) => hand.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  expect(days.map((day) => day.label)).toEqual(["Today", "Yesterday",
    new Date(older.savedAt).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })]);
  expect(groupByDay([])).toEqual([]);
});
