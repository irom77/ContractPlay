// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HandRecordFlags } from "./ResultSummary.js";

describe("HandRecordFlags", () => {
  afterEach(cleanup);
  it("shows invalidation and additional persisted flags in replay metadata", () => {
    render(<HandRecordFlags metadata={{ invalidated: true, flags: ["reviewed"] }} />);
    expect(screen.getByRole("status", { name: "Hand record flags" }).textContent).toContain("Invalidated");
    expect(screen.getByText("reviewed")).toBeTruthy();
  });

  it("reads invalidation and future flags from PBN tags", () => {
    render(<HandRecordFlags metadata={{ tags: [{ name: "Invalidated", value: "Yes" }, { name: "Flag", value: "arbitrated" }] }} />);
    expect(screen.getByText("Invalidated")).toBeTruthy();
    expect(screen.getByText("arbitrated")).toBeTruthy();
  });
});
