// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RubberSummary } from "@contractplay/core";
import { afterEach, describe, expect, it } from "vitest";
import { GameProgress } from "./GameProgress.js";

afterEach(cleanup);

function summary(gamesWon: { NS: number; EW: number }, below = { NS: 40, EW: 0 }): RubberSummary {
  return {
    games: [{ below, entries: { NS: [], EW: [] } }],
    gamesWon, above: { NS: 0, EW: 0 }, aboveEntries: { NS: [], EW: [] }, totals: { NS: 0, EW: 0 }, vulnerability: "None"
  } as unknown as RubberSummary;
}

const counter = () => screen.getByRole("button", { name: /Contract points toward game/ });

describe("rubber counter games won", () => {
  it.each([
    [{ NS: 0, EW: 0 }, "NS 0 games 40/100", "EW 0 games 0/100", "NS 0 games won, EW 0 games won"],
    [{ NS: 1, EW: 0 }, "NS 1 game 40/100", "EW 0 games 0/100", "NS 1 game won, EW 0 games won"],
    [{ NS: 1, EW: 1 }, "NS 1 game 40/100", "EW 1 game 0/100", "NS 1 game won, EW 1 game won"]
  ])("shows %o games won beside the part scores", (gamesWon, ns, ew, label) => {
    render(<GameProgress summary={summary(gamesWon)} />);
    const rows = [...counter().querySelectorAll(":scope > span:not([role])")].map(row => row.textContent);
    expect(rows).toEqual([ns, ew]);
    expect(counter().getAttribute("aria-label")).toBe(`Contract points toward game, NS 40, EW 0. Games won: ${label}`);
  });

  it("explains games won in the tooltip", () => {
    render(<GameProgress summary={summary({ NS: 0, EW: 1 })} />);
    fireEvent.click(counter());
    const tip = within(counter()).getByRole("tooltip").textContent;
    expect(tip).toContain("Games won: NS 0, EW 1. The first side to win two games wins the rubber.");
    expect(tip).toContain("NS needs 60 more points.");
  });
});
