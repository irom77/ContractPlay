// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { scoreRubberHand, summarizeRubber, type Rubber } from "@contractplay/core";
import { handsOnCard, playerSideNames, Scorecard } from "./Scorecard.js";

afterEach(cleanup);

const show = (rubber: Rubber, passedOut = false) => {
  const summary = summarizeRubber(rubber);
  render(<Scorecard summary={summary} hands={handsOnCard(rubber, summary)} passedOut={passedOut} />);
  return within(screen.getByRole("region", { name: "Scorecard" }));
};

describe("Scorecard", () => {
  it("shows an invalidated hand in review without claiming its points were scored", () => {
    const hand = { ...scoreRubberHand("invalid", { level: 3, strain: "notrump", declarer: "north", doubled: 0 }, 9, "None"), invalidated: true };
    const rubber = { hands: [hand] };
    show(rubber);
    expect(screen.getByText("Hand invalidated; no score added to the rubber.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Scorecard" }).textContent).not.toContain("N–S: +");
  });
  it("explains a doubled contract made with an overtrick, line by line", () => {
    const card = show({ hands: [scoreRubberHand("a", { level: 2, strain: "spades", declarer: "east", doubled: 1 }, 9, "None")] });
    const lines = [...card.getByRole("region", { name: "Last hand's points" }).querySelectorAll("li")].map((line) => line.textContent);
    expect(lines).toEqual([
      "E–W: +120 for making 2♠X (below the line)",
      "E–W: +100 for 1 overtrick (doubled)",
      "E–W: +50 for making a doubled contract",
      "E–W win game 1"
    ]);
    // East–West's game: the arrow points to their column.
    expect(card.getByRole("img", { name: "Game 1 to E–W" }).classList).toContain("pad-game-EW");
    expect(card.getByRole("list", { name: "E–W above the line: 150" })).toBeTruthy();
  });

  it("says a passed-out hand scored nothing", () => {
    const card = show({ hands: [scoreRubberHand("a", { level: 1, strain: "clubs", declarer: "north", doubled: 0 }, 7, "None")] }, true);
    expect(card.getByRole("region", { name: "Last hand's points" }).textContent).toBe("Passed out: no score.");
    expect(card.getByText(/2 deals played/)).toBeTruthy();
  });

  it("shows zero deals at the start of a rubber and counts invalidated deals", () => {
    const empty = show({ hands: [] });
    expect(empty.getByText(/0 deals played/)).toBeTruthy();
    cleanup();
    const invalidated = { ...scoreRubberHand("a", { level: 3, strain: "notrump", declarer: "north", doubled: 0 }, 9, "None"), invalidated: true };
    expect(show({ hands: [invalidated] }).getByText(/1 deal played/)).toBeTruthy();
  });

  it("falls back to points above and below the line when a stored breakdown does not add up", () => {
    const hand = scoreRubberHand("a", { level: 3, strain: "notrump", declarer: "north", doubled: 0 }, 10, "None");
    const card = show({ hands: [{ ...hand, above: { NS: 999, EW: 0 } }] });
    expect(card.getByRole("region", { name: "Last hand's points" }).textContent).toMatch(/N–S: \+100 below the line.*N–S: \+999 above the line/);
  });

  it("leaves hands after the rubber was won off the card", () => {
    const won = (id: string) => scoreRubberHand(id, { level: 3, strain: "notrump", declarer: "north", doubled: 0 }, 9, "None");
    const rubber = { hands: [won("a"), won("b"), won("c")] };
    expect(handsOnCard(rubber, summarizeRubber(rubber)).map((hand) => hand.handId)).toEqual(["a", "b"]);
  });

  it("heads the columns with the players at each side", () => {
    const names = playerSideNames((seat) => ({ north: "Alex", south: undefined, east: "Bot", west: "Priya" })[seat]);
    expect(names.NS.heading).toBe("Alex & South");
    expect(names.EW.heading).toBe("Bot & Priya");
    expect(playerSideNames(() => undefined).NS.heading).toBe("North–South");
  });
});

it("shows the unfinished rubber award and final total", () => {
  const card = show({ maxHands: 1, hands: [scoreRubberHand("a", { level: 2, strain: "spades", declarer: "east", doubled: 0 }, 8, "None")] });
  expect(card.getByRole("status").textContent).toContain("E–W win on points");
  expect(card.getByRole("status").textContent).toContain("E–W 160");
  expect(card.getByText(/100 for part-score/)).toBeTruthy();
});
