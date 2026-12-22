// @vitest-environment jsdom
// @ts-expect-error Client typechecking excludes Node built-ins; Vitest executes this test in Node.
import { existsSync, readFileSync } from "node:fs";
// @ts-expect-error Client typechecking excludes Node built-ins; Vitest executes this test in Node.
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RubberSummary } from "@contractplay/core";
import { afterEach, describe, expect, it } from "vitest";
import { GameProgress } from "./GameProgress.js";

afterEach(cleanup);
declare const process: { cwd(): string };

function summary(gamesWon: { NS: number; EW: number }, below = { NS: 40, EW: 0 }): RubberSummary {
  return {
    games: [{ below, entries: { NS: [], EW: [] } }],
    gamesWon, above: { NS: 0, EW: 0 }, aboveEntries: { NS: [], EW: [] }, totals: { NS: 0, EW: 0 }, vulnerability: "None"
  } as unknown as RubberSummary;
}

const counter = () => screen.getByRole("button", { name: /Contract points toward game/ });

describe("rubber counter games won", () => {
  it.each([
    [{ NS: 0, EW: 0 }, "NS ○○ 40/100", "EW ○○ 0/100", "NS 0 games won, EW 0 games won"],
    [{ NS: 1, EW: 0 }, "NS ●○ 40/100", "EW ○○ 0/100", "NS 1 game won, EW 0 games won"],
    [{ NS: 1, EW: 1 }, "NS ●○ 40/100", "EW ●○ 0/100", "NS 1 game won, EW 1 game won"]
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

it("closes the tooltip on a tap elsewhere even when the counter keeps focus", () => {
  render(<GameProgress summary={summary({ NS: 0, EW: 0 })} />);
  fireEvent.click(counter());
  fireEvent.click(within(counter()).getByRole("tooltip"));
  expect(screen.queryByRole("tooltip")).toBeTruthy();
  fireEvent.click(document.body);
  expect(screen.queryByRole("tooltip")).toBeNull();
});

describe("rubber counter styles", () => {
  it("keeps the rows on one line with aligned circles but lets the tooltip wrap", () => {
    const clientStyles = resolve(process.cwd(), "src/styles.css");
    const style = document.createElement("style");
    style.textContent = readFileSync(existsSync(clientStyles) ? clientStyles : resolve(process.cwd(), "apps/client/src/styles.css"), "utf8");
    document.head.append(style);
    try {
      render(<GameProgress summary={summary({ NS: 0, EW: 0 })} />);
      fireEvent.click(counter());
      const [row] = counter().querySelectorAll(":scope > span:not([role])");
      expect(getComputedStyle(row!).whiteSpace).toBe("nowrap");
      expect(getComputedStyle(within(counter()).getByRole("tooltip")).whiteSpace).not.toBe("nowrap");
      // NS and EW differ in width, so a fixed label width keeps both sides' circles in one column.
      for (const label of counter().querySelectorAll(".side-label")) {
        expect(getComputedStyle(label).display).toBe("inline-block");
        expect(getComputedStyle(label).minWidth).toBe("1.7em");
      }
      expect(counter().querySelectorAll(".side-label")).toHaveLength(2);
    } finally {
      style.remove();
    }
  });
});
