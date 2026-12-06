// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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
      { displayName: "Alice", rating: 1620, deviation: 80, eligible: true, sessionsPlayed: 24, rubberSessions: 24, duplicateSessions: 0 },
      { displayName: "Bea", rating: 1512, deviation: 210, eligible: false, sessionsPlayed: 2, rubberSessions: 1, duplicateSessions: 1 }
    ] })));
    render(<PlayerLeaderboard baseUrl="https://bridge.example" />);
    expect(await screen.findByRole("heading", { name: "Ranked players" })).toBeTruthy();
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
});
