// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerLeaderboard } from "./PlayerLeaderboard.js";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("human player leaderboard", () => {
  it("shows loading and the history start-date explanation for an empty leaderboard", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    render(<PlayerLeaderboard baseUrl="https://bridge.example" />);
    expect(screen.getByRole("status").textContent).toContain("Loading");
    cleanup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ratings: [] })));
    render(<PlayerLeaderboard baseUrl="https://bridge.example" />);
    expect(await screen.findByText(/Ratings start with sessions recorded after rollout/)).toBeTruthy();
  });

  it("separates ranked and provisional players with rating and format counts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ratings: [
      { publicId: "a".repeat(32), displayName: "Alice", rating: 1620, deviation: 80, eligible: true, sessionsPlayed: 24, rubberSessions: 24, duplicateSessions: 0 },
      { publicId: "b".repeat(32), displayName: "Bea", rating: 1512, deviation: 210, eligible: false, sessionsPlayed: 2, rubberSessions: 1, duplicateSessions: 1 }
    ] })));
    render(<PlayerLeaderboard baseUrl="https://bridge.example" />);
    expect(await screen.findByRole("heading", { name: "Ranked players" })).toBeTruthy();
    await userEvent.click(screen.getByLabelText("About human ratings"));
    expect(screen.getByText(/Hints and AutoPlay/).textContent).toContain("5 HCP or less");
    expect(screen.getByText("Alice").textContent).toBe("Alice");
    expect(screen.getByText("1620 ± 80")).toBeTruthy();
    expect(screen.getByText("24 sessions · 24 rubber · 0 duplicate")).toBeTruthy();
    expect(screen.getByText("Bea")).toBeTruthy();
    expect(screen.getByText("2 sessions · 1 rubber · 1 duplicate")).toBeTruthy();
  });

  it("shows a useful unavailable message when the endpoint fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    render(<PlayerLeaderboard baseUrl="https://bridge.example" />);
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("expands one player's public rating explanation and session history", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).includes("/history")
      ? Response.json({ history: { displayName: "Alice", entries: [{ format: "rubber", completedAt: 100, outcome: "win", opponents: ["Bea"], beforeRating: 1500, beforeDeviation: 350, afterRating: 1620, afterDeviation: 80 }] } })
      : Response.json({ ratings: [{ publicId: "a".repeat(32), displayName: "Alice", rating: 1620, deviation: 80, eligible: true, sessionsPlayed: 24, rubberSessions: 24, duplicateSessions: 0 },
        { publicId: "b".repeat(32), displayName: "Bea", rating: 1512, deviation: 210, eligible: false, sessionsPlayed: 2, rubberSessions: 1, duplicateSessions: 1 }] })));
    render(<PlayerLeaderboard baseUrl="https://bridge.example" />);
    const alice = await screen.findByRole("button", { name: "Alice rating details" });
    alice.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("columnheader", { name: "Result" })).toBeTruthy();
    const details = screen.getByRole("region", { name: "Alice rating details" });
    expect(within(details).getByText(/Glicko-2/)).toBeTruthy();
    expect(within(details).getByText("win")).toBeTruthy();
    expect(within(details).getByText(/1500 ± 350/)).toBeTruthy();
    expect(within(details).getByText(/1620 ± 80/)).toBeTruthy();
    expect(within(details).getByText("Bea")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Bea rating details" }));
    expect(screen.getByRole("button", { name: "Bea rating details" }).getAttribute("aria-expanded")).toBe("true");
    expect(alice.getAttribute("aria-expanded")).toBe("false");
  });
});
