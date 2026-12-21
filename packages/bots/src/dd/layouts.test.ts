import { describe, expect, it } from "vitest";
import { cardId } from "@contractplay/core";
import { seededRandom } from "../random.js";
import { card, heartFinesse, without } from "./fixtures.js";
import { hiddenFacts, hiddenLayouts, visibleSeat } from "./layouts.js";

const ids = (cards: readonly { suit: string; rank: string }[]) => cards.map((held) => cardId(held as never)).sort();

describe("hiddenLayouts", () => {
  it("knows dummy's and declarer's hands and the suits each hidden player has shown out of", () => {
    const context = heartFinesse();
    expect(visibleSeat(context)).toBe("south");
    const facts = hiddenFacts(context)!;
    expect(facts.hidden).toEqual(["east", "west"]);
    expect(ids(facts.unseen)).toEqual(ids([card("HK"), card("S2"), card("S3")]));
    expect(facts.sizes).toMatchObject({ east: 2, west: 1 });
    expect([...facts.voids.east]).toEqual(["hearts"]);
  });

  it("lists every layout that fits the play, and only those", () => {
    const shown = hiddenLayouts(heartFinesse(), { max: 100 })!;
    expect(shown.complete).toBe(true);
    expect(shown.layouts.map((layout) => ids(layout.west))).toEqual([ids([card("HK")])]);
    expect(ids(shown.layouts[0]!.east)).toEqual(ids([card("S2"), card("S3")]));
    expect(shown.layouts[0]!.north).toEqual(heartFinesse().hand);

    const open = hiddenLayouts(heartFinesse({ eastShowedOut: false }), { max: 100 })!;
    expect(open.layouts.map((layout) => ids(layout.west)).sort()).toEqual([[cardId(card("HK"))], [cardId(card("S2"))], [cardId(card("S3"))]].sort());
  });

  it("samples seeded layouts when there are too many to list, still respecting what the play shows", () => {
    const sampled = hiddenLayouts(heartFinesse({ eastShowedOut: false }), { max: 2, random: seededRandom(1) })!;
    expect(sampled.complete).toBe(false);
    expect(sampled.layouts).toHaveLength(2);
    expect(hiddenLayouts(heartFinesse({ eastShowedOut: false }), { max: 2, random: seededRandom(1) })).toEqual(sampled);
    const forced = hiddenLayouts(heartFinesse(), { max: 0, random: seededRandom(2) })!;
    expect(forced.layouts.every((layout) => ids(layout.west)[0] === cardId(card("HK")))).toBe(true);
    expect(hiddenLayouts(heartFinesse({ eastShowedOut: false }), { max: 2 })).toEqual({ layouts: [], complete: false });
  });

  it("needs the completed tricks with their seats", () => {
    expect(hiddenLayouts(without(heartFinesse(), "tricks"), { max: 10 })).toBeUndefined();
  });
});
