// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UserPreferences } from "./UserPreferences.js";

describe("UserPreferences", () => {
  it("exposes card layout, one-tap bidding, replay frequency, and bidding history order", () => {
    const onLayout = vi.fn();
    const onOneTap = vi.fn();
    const onReplayFrequency = vi.fn();
    const onBiddingHistoryOrder = vi.fn();
    render(<UserPreferences handLayout="fan" onHandLayout={onLayout} oneTap={false} onOneTap={onOneTap}
      replayFrequency={2} onReplayFrequency={onReplayFrequency} biddingHistoryOrder="newest" onBiddingHistoryOrder={onBiddingHistoryOrder} />);
    fireEvent.change(screen.getByLabelText("Cards"), { target: { value: "line" } });
    fireEvent.click(screen.getByLabelText("Bid with one tap"));
    fireEvent.change(screen.getByLabelText("Replay deals"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Bidding history"), { target: { value: "chronological" } });
    expect(onLayout).toHaveBeenCalledWith("line");
    expect(onOneTap).toHaveBeenCalledWith(true);
    expect(onReplayFrequency).toHaveBeenCalledWith(0);
    expect(onBiddingHistoryOrder).toHaveBeenCalledWith("chronological");
    expect(screen.getByRole("option", { name: "1 in 2" })).toBeTruthy();
  });
});
