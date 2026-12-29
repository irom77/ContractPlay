// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createDeck, createGameState, deal, type GameMode } from "@contractplay/core";
import { loadSoloData, saveSoloData } from "@contractplay/persistence";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.js";
import { defaultSoloSetup, loadSoloSetup, saveSoloSetup, type SoloSetup } from "./soloSetup.js";

/** A new solo hand dealt by East, with the player in North: East, South and West are bots, and East is on their left. */
function dealt(setup: Partial<SoloSetup> = {}, mode: GameMode = "auction") {
  saveSoloSetup(window.localStorage, { ...defaultSoloSetup, customEngine: "ben", gameMode: mode, ...setup });
  saveSoloData(window.localStorage, { version: 1, currentHandId: "ben-hand", completedHands: [],
    currentGame: createGameState({ deal: deal(createDeck()), dealer: "east", vulnerability: "NS", mode }) });
}
const auction = () => loadSoloData(window.localStorage).currentGame?.auction.map(({ seat, bid }) => `${seat} ${bid}`);
const site = (answer: (url: URL) => Response) => {
  const fetcher = vi.fn<typeof fetch>(async (url) => answer(new URL(String(url), "http://localhost")));
  vi.stubGlobal("fetch", fetcher);
  return () => fetcher.mock.calls.map(([url]) => new URL(String(url), "http://localhost")).filter((url) => url.pathname.startsWith("/api/bots/ben/"));
};

beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("solo with BEN playing the custom bots", () => {
  it("bids BEN's calls for custom bots, and leaves a character to its own bot", async () => {
    // No built-in Beginner passes out a 7NT, nor bids it on this deal.
    const asked = site((url) => url.searchParams.get("seat") === "E" ? Response.json({ bid: "6N" }) : Response.json({ bid: "PASS" }));
    dealt({ cast: { partner: "bea", left: "custom", right: "custom" } });
    render(<App />);
    await waitFor(() => expect(auction()).toHaveLength(3), { timeout: 5000 });
    expect(auction()).toEqual(["east 6notrump", expect.stringMatching(/^south /), "west pass"]);
    expect(asked().map((url) => [url.pathname, url.searchParams.get("seat"), url.searchParams.get("vul")])).toEqual([["/api/bots/ben/bid", "E", "NS"], ["/api/bots/ben/bid", "W", "NS"]]);
  });

  it("asks nothing with the built-in bots chosen, nor in MiniBridge", async () => {
    const asked = site(() => Response.json({ bid: "6N" }));
    dealt({ customEngine: "built-in" });
    render(<App />);
    await waitFor(() => expect(auction()).toHaveLength(3), { timeout: 5000 });
    cleanup();
    dealt({}, "minibridge");
    const before = JSON.stringify(loadSoloData(window.localStorage).currentGame);
    render(<App />);
    await waitFor(() => expect(JSON.stringify(loadSoloData(window.localStorage).currentGame)).not.toBe(before), { timeout: 5000 });
    expect(asked()).toEqual([]);
  });

  it("offers the choice in Settings to a player who can use BEN, and remembers it", async () => {
    site((url) => url.pathname === "/api/bots/ben" ? Response.json({ available: true }) : Response.json({ bid: "PASS" }));
    dealt({ customEngine: "built-in" });
    render(<App initialDialog="settings" />);
    const select = await within(screen.getByRole("dialog", { name: "Settings" })).findByRole("combobox", { name: "Custom bots play with" });
    fireEvent.change(select, { target: { value: "ben" } });
    await waitFor(() => expect(loadSoloSetup(window.localStorage).customEngine).toBe("ben"));
  });

  it("hides the choice from anyone else, and keeps what was stored", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ error: "unauthenticated" }, { status: 401 }));
    vi.stubGlobal("fetch", fetcher);
    dealt();
    render(<App initialDialog="settings" />);
    await waitFor(() => expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/api/bots/ben"))).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("combobox", { name: "Custom bots play with" })).toBeNull();
    expect(loadSoloSetup(window.localStorage).customEngine).toBe("ben");
  });

  // Last: failures leave BEN resting for a minute.
  it("plays on with the built-in bots when BEN fails", async () => {
    site(() => Response.json({ error: "ben-failed" }, { status: 502 }));
    dealt();
    render(<App />);
    await waitFor(() => expect(auction()).toHaveLength(3), { timeout: 5000 });
  });
});
