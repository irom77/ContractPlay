// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { applyAction, cardId, createGameState, deal, RANKS, TRAIT_PRESETS, trickWinner, undoAction, validatePlay } from "@contractplay/core";
import type { GameState, Solver } from "@contractplay/core";
import { explainBid } from "@contractplay/bots";
import { exportPbn, parsePbn } from "@contractplay/pbn";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSoloData, saveSoloData, type SavedHand, type SoloData } from "@contractplay/persistence";
import { handName } from "./handNames.js";
import bridgewebsPbn from "./fixtures/bridgewebs-regis.pbn?raw";
import App from "./App.js";
import { loadPartnerResults } from "./partnerResults.js";
import { suitSymbols } from "./table/labels.js";
import { replayNotice } from "./replays.js";
import { defaultSoloSetup, loadSoloSetup, saveSoloSetup } from "./soloSetup.js";

vi.mock("./feedback/screenshot.js", () => ({ captureTableScreenshot: async () => undefined }));

const seedManualTable = () => saveSoloSetup(window.localStorage, { ...defaultSoloSetup, opponents: "manual" });

function completedGame() {
  let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
  for (const bid of ["1clubs", "pass", "pass", "pass"] as const) {
    const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
    if (!result.ok) throw new Error(result.error.message);
    game = result.state;
  }
  while (game.phase === "play") {
    const seat = game.currentActor;
    const lead = game.currentTrick[0]?.card.suit;
    const card = game.hands[seat].find((candidate) => validatePlay(game.hands[seat], candidate, lead).legal)!;
    const result = applyAction(game, { type: "play", seat, card });
    if (!result.ok) throw new Error(result.error.message);
    game = result.state;
  }
  return game;
}

function gameAfterPlays(playCount: number) {
  let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
  for (const bid of ["1clubs", "pass", "pass", "pass"] as const) {
    const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
    if (!result.ok) throw new Error(result.error.message);
    game = result.state;
  }
  for (let index = 0; index < playCount; index += 1) {
    const seat = game.currentActor;
    const ledSuit = game.currentTrick[0]?.card.suit;
    const card = game.hands[seat].find((candidate) => validatePlay(game.hands[seat], candidate, ledSuit).legal)!;
    const result = applyAction(game, { type: "play", seat, card });
    if (!result.ok) throw new Error(result.error.message);
    game = result.state;
  }
  return game;
}

function storeCurrentGame(game: GameState, completedHands: readonly SavedHand[] = []) {
  window.localStorage.setItem("contractplay.solo", JSON.stringify({
    version: 1,
    currentHandId: "test-hand",
    currentGame: game,
    completedHands
  }));
}


const menuToggle = () => screen.getByLabelText("Game menu", { selector: "summary" });
/** Items currently offered in the game menu, open or not. */
const menuItem = (name: string) => within(screen.getByRole("group", { name: "Game menu", hidden: true })).queryByRole("button", { name, hidden: true }) as HTMLButtonElement | null;

const takeBackButton = () => screen.getByRole("button", { name: "Take back" }) as HTMLButtonElement;

/** Opens the game menu's entry `name` (Settings, Scores, About ContractPlay, ...). */
function chooseMenu(name: string) {
  fireEvent.click(menuToggle());
  fireEvent.click(within(screen.getByRole("group", { name: "Game menu", hidden: true })).getByRole("button", { name, hidden: true }));
}

/** Opens Recent hands as the lobby does: solo is left, then opened again at that dialog. */
function openRecentHands() {
  cleanup();
  render(<App initialDialog="hands" />);
}

/** Changes a deal setting: on the start screen directly, at the table through the game menu's Settings dialog. */
function setSetting(label: string, value: string) {
  const direct = screen.queryByLabelText(label);
  if (direct) { fireEvent.change(direct, { target: { value } }); return; }
  chooseMenu("Settings");
  fireEvent.change(within(screen.getByRole("dialog", { name: "Settings" })).getByLabelText(label), { target: { value } });
  fireEvent.click(within(screen.getByRole("dialog", { name: "Settings" })).getByRole("button", { name: "Close" }));
}

/** Makes a call in the bidding box: with Confirm each call on (the default), a tap picks it and Confirm makes it. */
async function makeCall(user: { click(element: Element): Promise<void> }, call: string) {
  await user.click(screen.getByRole("button", { name: bidButtonLabel(call) }));
  await user.click(screen.getByRole("button", { name: /^Confirm / }));
}

function clickCall(call: string) {
  fireEvent.click(screen.getByRole("button", { name: bidButtonLabel(call) }));
  fireEvent.click(screen.getByRole("button", { name: /^Confirm / }));
}

function bidButtonLabel(call: string) {
  if (call === "pass") return "Pass";
  if (call === "double") return "X";
  if (call === "redouble") return "XX";
  const strain = call.slice(1);
  return `${call[0]} ${strain}`;
}

/** The suit of the card leading the trick on the table, read from its label since cards draw their suits as shapes. */
function currentLedSuit(): string | undefined {
  return screen.getByRole("region", { name: "Current trick" }).querySelector(".trick-card")?.getAttribute("aria-label")?.match(/ of (\w+)$/)?.[1];
}

function playButtonLabel(card: { rank: string; suit: string }) {
  const rank = ({ A: "ace", K: "king", Q: "queen", J: "jack", T: "ten" } as Record<string, string>)[card.rank] ?? card.rank;
  return `Play ${rank} of ${card.suit}`;
}

describe("bridge table", () => {
  afterEach(cleanup);
  afterEach(() => vi.restoreAllMocks());
  afterEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.useRealTimers());
  // These tests were written for a manual table, solo's default before it remembered its setup and defaulted to bots.
  beforeEach(() => { window.localStorage.clear(); seedManualTable(); });
  // No deal archive here: replay requests fails at once and a fresh hand is dealt.
  beforeEach(() => vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline"))));

  it("starts the next solo deal in the selected MiniBridge mode", async () => {
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, opponents: "manual", gameMode: "minibridge" });
    expect(loadSoloSetup(window.localStorage).gameMode).toBe("minibridge");
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(screen.queryByRole("region", { name: "Choose contract" })).toBeNull();
    expect(await screen.findByRole("button", { name: /Contract .* by / })).toBeTruthy();
    expect(document.querySelectorAll(".hcp-badge")).toHaveLength(4);
  });

  it("saves a solo MiniBridge flag without treating the hand as imported", () => {
    const game = createGameState({ mode: "minibridge", deal: completedGame().initialDeal, dealer: "north", vulnerability: "None" });
    const chosen = applyAction(game, { type: "chooseContract", seat: game.currentActor, level: 1, strain: "clubs" });
    if (!chosen.ok) throw new Error(chosen.error.message);
    const claimed = applyAction(chosen.state, { type: "claim", seat: chosen.state.currentActor, tricks: 3 });
    if (!claimed.ok) throw new Error(claimed.error.message);
    storeCurrentGame(claimed.state);
    render(<App />);
    const saved = loadSoloData(window.localStorage).completedHands[0]!;
    expect(saved.miniBridge).toBe(true);
    expect(saved.pbnMetadata).toBeUndefined();
  });

  it("keeps the human's partnership declaring in solo MiniBridge against bots", async () => {
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, opponents: "bots", seat: "east", gameMode: "minibridge" });
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Start a new hand" }));

    // The bot leads, then the human controls their side's declarer or dummy.
    expect(await screen.findByText(/Your play|Play declarer's hand|Play from dummy/)).toBeTruthy();
  });

  it("opens a feedback form from the solo table menu with current game context", async () => {
    storeCurrentGame(completedGame());
    render(<App />);
    chooseMenu("Feedback");
    expect(await screen.findByRole("dialog", { name: "Send feedback" })).toBeTruthy();
    expect(screen.getByText(/shares your message, screenshot and available game details/i)).toBeTruthy();
  });

  it("keeps Feedback available while reviewing a saved hand", async () => {
    const game = completedGame();
    storeCurrentGame(game, [{ id: "review-feedback", game, savedAt: "2026-11-30T12:00:00.000Z" }]);
    render(<App />);
    openRecentHands();
    await userEvent.click((await screen.findAllByRole("button", { name: /Review / }))[0]!);
    expect(screen.getByRole("region", { name: "Hand review" })).toBeTruthy();
    chooseMenu("Feedback");
    expect(await screen.findByRole("dialog", { name: "Send feedback" })).toBeTruthy();
  });

  it("keeps every online and solo hand", () => {
    const game = completedGame();
    const saved = (id: string): SavedHand => ({ id, game, savedAt: "2026-10-01T00:00:00.000Z" });
    storeCurrentGame(game, [...Array.from({ length: 25 }, (_, i) => saved(`online-ABC234-${i}`)), saved("solo-older-1"), saved("solo-older-2")]);
    render(<App />);
    const hands = loadSoloData(window.localStorage).completedHands;
    expect(hands.filter(h => h.id.startsWith("online-"))).toHaveLength(25);
    expect(hands.filter(h => !h.id.startsWith("online-")).map(h => h.id)).toEqual(["test-hand", "solo-older-2", "solo-older-1"]);
  });

  it("keeps a completed trick visible for two seconds", () => {
    vi.useFakeTimers();
    const game = gameAfterPlays(3);
    const seat = game.currentActor;
    const ledSuit = game.currentTrick[0]?.card.suit;
    const finalCard = game.hands[seat].find((card) => validatePlay(game.hands[seat], card, ledSuit).legal)!;
    storeCurrentGame(game);
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: playButtonLabel(finalCard) }));
    const currentTrick = screen.getByRole("region", { name: "Current trick" });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);

    act(() => { vi.advanceTimersByTime(1999); });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);
    act(() => { vi.advanceTimersByTime(1); });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(0);
  });

  it("pauses the next play until the completed trick has been visible for two seconds", () => {
    vi.useFakeTimers();
    const game = gameAfterPlays(3);
    const seat = game.currentActor;
    const ledSuit = game.currentTrick[0]?.card.suit;
    const finalCard = game.hands[seat].find((card) => validatePlay(game.hands[seat], card, ledSuit).legal)!;
    const completedResult = applyAction(game, { type: "play", seat, card: finalCard });
    if (!completedResult.ok) throw new Error(completedResult.error.message);
    const nextSeat = completedResult.state.currentActor;
    const nextCard = completedResult.state.hands[nextSeat].find((card) => validatePlay(completedResult.state.hands[nextSeat], card).legal)!;
    storeCurrentGame(game);
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: playButtonLabel(finalCard) }));
    expect(screen.getByRole("button", { name: playButtonLabel(nextCard) }).hasAttribute("disabled")).toBe(true);
    const currentTrick = screen.getByRole("region", { name: "Current trick" });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);

    act(() => { vi.advanceTimersByTime(1999); });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);
    act(() => { vi.advanceTimersByTime(1); });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: playButtonLabel(nextCard) }));
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(1);
  });

  it("shows the most recently completed trick on demand", () => {
    vi.useFakeTimers();
    storeCurrentGame(gameAfterPlays(4));
    render(<App />);
    const currentTrick = screen.getByRole("region", { name: "Current trick" });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Last trick" }));
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Hide last trick" }));
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(0);
  });

  it("shows the last completed trick on demand during an in-progress trick", () => {
    vi.useFakeTimers();
    const game = gameAfterPlays(5);
    storeCurrentGame(game);
    render(<App />);
    const currentTrick = screen.getByRole("region", { name: "Current trick" });
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(1);
    const lastTrick = screen.getByRole("button", { name: "Last trick" });
    expect(lastTrick.hasAttribute("disabled")).toBe(false);
    fireEvent.click(lastTrick);
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Hide last trick" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(currentTrick.querySelector(".trick-card")!);
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(4);
    const felt = currentTrick.closest(".table-surface")!;
    fireEvent.click(felt);
    expect(lastTrick.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(felt);
    expect(currentTrick.querySelectorAll(".trick-card")).toHaveLength(1);
  });

  it("dismisses the last trick and the bidding history on any click outside them", async () => {
    const user = userEvent.setup();
    storeCurrentGame(gameAfterPlays(5));
    render(<App />);
    const contract = () => screen.getByRole("button", { name: /auction, \d+ calls/ });
    const lastTrick = () => screen.getByRole("button", { name: /last trick/i });

    await user.click(contract());
    expect(contract().getAttribute("aria-expanded")).toBe("true");
    // Explaining a call is part of the history, so it stays open.
    await user.click(screen.getAllByRole("button", { name: /^Explain / })[0]!);
    expect(contract().getAttribute("aria-expanded")).toBe("true");
    await user.click(screen.getByRole("region", { name: "Bridge table" }));
    expect(contract().getAttribute("aria-expanded")).toBe("false");

    await user.click(contract());
    await user.click(contract());
    expect(contract().getAttribute("aria-expanded")).toBe("false");

    // Opening one closes the other, and the other table controls count as outside too.
    await user.click(contract());
    await user.click(lastTrick());
    expect(contract().getAttribute("aria-expanded")).toBe("false");
    expect(lastTrick().getAttribute("aria-pressed")).toBe("true");
    await user.click(menuToggle());
    expect(lastTrick().getAttribute("aria-pressed")).toBe("false");

    await user.click(contract());
    await user.keyboard("{Escape}");
    expect(contract().getAttribute("aria-expanded")).toBe("false");
  });

  it("clears the temporary trick on undo after trick completion", () => {
    vi.useFakeTimers();
    const game = gameAfterPlays(3);
    const seat = game.currentActor;
    const ledSuit = game.currentTrick[0]?.card.suit;
    const finalCard = game.hands[seat].find((card) => validatePlay(game.hands[seat], card, ledSuit).legal)!;
    storeCurrentGame(game);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: playButtonLabel(finalCard) }));
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: "Take back" }));
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(3);
  });

  it("keeps a loaded completed hand from starting a completed trick pause", () => {
    vi.useFakeTimers();
    storeCurrentGame(completedGame());
    render(<App />);
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(0);
  });

  it("shows seat positions for played cards", () => {
    const game = gameAfterPlays(3);
    storeCurrentGame(game);
    const { container } = render(<App />);

    for (const { seat } of game.currentTrick) {
      expect(container.querySelector(`.trick-card-position-${seat}`)).toBeTruthy();
    }
  });

  it("shows partnership trick totals for the winner", () => {
    const game = gameAfterPlays(4);
    const winner = trickWinner(game.completedTricks[0]!, game.contract?.strain === "notrump" ? undefined : game.contract?.strain);
    const nsWon = winner === "north" || winner === "south";
    storeCurrentGame(game);
    render(<App />);

    expect(screen.getByRole("group", { name: `NS ${nsWon ? 1 : 0} · EW ${nsWon ? 0 : 1} tricks` })).toBeTruthy();
  });

  it("keeps the hand and its actions on the table without headings", () => {
    storeCurrentGame(gameAfterPlays(3));
    const { container } = render(<App />);
    const table = container.querySelector(".table-surface") as HTMLElement;

    expect(container.querySelector(".pos-bottom .fixed-seat-hand")).toBeTruthy();
    expect(within(table).getByRole("switch", { name: "Hints" })).toBeTruthy();
    // As at an online table, Take back sits beside the game menu, not in it, and there is no Redo.
    expect(takeBackButton().closest(".table-tools")).toBeTruthy();
    expect(menuItem("Take back")).toBeNull();
    expect(screen.queryByRole("button", { name: /Redo/, hidden: true })).toBeNull();
    expect(container.querySelector("h1, header, footer, .fixed-seat-hand h2, .fixed-seat-hand h3, .table-status h2")).toBeNull();
  });

  it("plays dummy from across the table while declarer's cards stay in view", () => {
    const game = gameAfterPlays(1);
    const dummy = game.currentActor;
    storeCurrentGame(game);
    render(<App />);

    expect(dummy).toBe("south");
    const dummyHand = screen.getByRole("region", { name: "South's dummy hand" });
    expect(within(dummyHand).getAllByRole("button", { name: /^Play / })).toHaveLength(13);
    expect(screen.getByRole("region", { name: "North's hand" }).querySelectorAll(".table-card")).toHaveLength(13);
    fireEvent.click(within(dummyHand).getByRole("button", { name: playButtonLabel(game.hands.south.find((card) => validatePlay(game.hands.south, card, game.currentTrick[0]?.card.suit).legal)!) }));
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "South's dummy hand" })).queryByRole("button")).toBeNull();
  });

  it("lays out a solo hand like an online one and keeps the other hands hidden", () => {
    window.localStorage.setItem("contractplay.soloSetup", JSON.stringify({ opponents: "bots", seat: "south" }));
    storeCurrentGame(gameAfterPlays(1));
    const { container } = render(<App />);

    // North declares from across the table, so the user, dummy, plays both hands; each is grouped by suit at its own seat.
    expect(container.querySelector(".pos-bottom.seat-north .fixed-seat-hand .dummy-suit-row")).toBeTruthy();
    expect(container.querySelector(".pos-top.seat-south .fixed-seat-hand .dummy-suit-row")).toBeTruthy();
    for (const seat of ["east", "west"]) {
      expect(container.querySelector(`.seat-${seat} .table-card`)).toBeNull();
      expect(container.querySelector(`.seat-${seat} .hidden-hand`)).toBeTruthy();
    }
  });

  it("turns a manual table so the defender to play sits at the bottom", () => {
    storeCurrentGame(gameAfterPlays(2));
    const { container } = render(<App />);

    expect(container.querySelector(".pos-bottom.seat-west .fixed-seat-hand button")).toBeTruthy();
    expect(container.querySelector(".pos-right.seat-south .fixed-seat-hand")).toBeTruthy();
    expect(container.querySelector(".seat-north .table-card")).toBeNull();
  });

  it("toggles full screen from the table button and the F key", async () => {
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
    document.documentElement.requestFullscreen = vi.fn(() => { fullscreenElement = document.documentElement; return Promise.resolve(); });
    document.exitFullscreen = vi.fn(() => { fullscreenElement = null; return Promise.resolve(); });
    storeCurrentGame(gameAfterPlays(3));
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    expect(await screen.findByRole("button", { name: "Exit full screen" })).toBeTruthy();
    expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "f" });
    expect(await screen.findByRole("button", { name: "Full screen" })).toBeTruthy();
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
    delete (document as { fullscreenElement?: unknown }).fullscreenElement;
  });

  it("keeps the last trick to a small badge showing the card that won it", () => {
    const game = gameAfterPlays(5);
    storeCurrentGame(game);
    render(<App />);
    const winner = trickWinner(game.completedTricks[0]!, game.contract?.strain === "notrump" ? undefined : game.contract?.strain);
    const { card } = game.completedTricks[0]!.find(({ seat }) => seat === winner)!;
    const lastTrick = screen.getByRole("button", { name: "Last trick" });

    expect(lastTrick.querySelectorAll(".table-card")).toHaveLength(0);
    expect(lastTrick.querySelector(".last-trick-chip")!.textContent).toBe(`${card.rank === "T" ? "10" : card.rank}${suitSymbols[card.suit]}`);
    // It lies on the winner's side of the trick, not in a corner with the menu.
    const winnerPosition = [...document.querySelector(`.seat-${winner}`)!.classList].find((name) => name.startsWith("pos-"))!.slice(4);
    expect(lastTrick.parentElement!.classList.contains(`last-trick-at-${winnerPosition}`)).toBe(true);
    expect(lastTrick.closest(".table-tools")).toBeNull();
  });

  it("pauses bot play for the full completed-trick display", async () => {
    vi.useFakeTimers();
    const game = gameAfterPlays(3);
    const finalSeat = game.currentActor;
    // The Beginner bot completes the trick with its first legal card in card-id order, which decides who leads next.
    const finalCard = game.hands[finalSeat].filter((card) => validatePlay(game.hands[finalSeat], card, game.currentTrick[0]?.card.suit).legal)
      .sort((a, b) => cardId(a).localeCompare(cardId(b)))[0]!;
    const completed = applyAction(game, { type: "play", seat: finalSeat, card: finalCard });
    if (!completed.ok) throw new Error(completed.error.message);
    const nextSeat = completed.state.currentActor;
    const declarerIsNs = completed.state.contract?.declarer === "north" || completed.state.contract?.declarer === "south";
    const defenders = declarerIsNs ? ["east", "west"] as const : ["north", "south"] as const;
    const userSeat = defenders.find((candidate) => candidate !== finalSeat && candidate !== nextSeat)!;
    storeCurrentGame(game);
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", userSeat);

    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const status = document.querySelector(".status-pill")!;
    expect(status.textContent).toContain(`${nextSeat[0]!.toUpperCase()}${nextSeat.slice(1)} to play`);
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(4);

    await act(async () => { await vi.advanceTimersByTimeAsync(1999); });
    expect(status.textContent).toContain(`${nextSeat[0]!.toUpperCase()}${nextSeat.slice(1)} to play`);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(status.textContent).not.toContain(`${nextSeat[0]!.toUpperCase()}${nextSeat.slice(1)} to play`);
  });

  it("resets last-trick visibility when exiting review", async () => {
    const user = userEvent.setup();
    const saved = { id: "saved-hand", name: "Bold Finesse", game: completedGame(), savedAt: "2026-10-28T00:00:00.000Z" };
    storeCurrentGame(gameAfterPlays(4), [saved]);
    render(<App />);

    openRecentHands();
    await user.click(screen.getByRole("button", { name: /^Review Bold Finesse, played / }));
    for (let action = 0; action < 8; action += 1) {
      await user.click(screen.getByRole("button", { name: "Next action" }));
    }
    await user.click(screen.getByRole("button", { name: "Last trick" }));
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(4);

    chooseMenu("Exit review");
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(0);
  });

  it("starts a hand and advances the auction through the core reducer", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(screen.getByRole("region", { name: "Auction" })).toBeTruthy();
    expect(screen.getByText("North to bid")).toBeTruthy();

    await makeCall(user, "1clubs");
    expect(screen.getAllByRole("listitem")[0]?.textContent).toBe("North1 clubs");
    expect(screen.getByText("East to bid")).toBeTruthy();
  });

  it("keeps Recent hands in the menu of a build without online play, which has no lobby", () => {
    vi.stubEnv("VITE_ONLINE_URL", "none");
    try {
      storeCurrentGame(gameAfterPlays(0));
      render(<App />);
      expect(menuItem("Back to lobby")).toBeNull();
      chooseMenu("Recent hands");
      expect(screen.getByRole("dialog", { name: "Recent hands" })).toBeTruthy();
    } finally { vi.unstubAllEnvs(); }
  });

  it("centers the auction and offers the same game menu as online, with settings, rubber, and hands in dialogs", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    expect(screen.getByRole("region", { name: "Auction" }).closest(".auction-layout")).toBeTruthy();
    const menu = screen.getByRole("group", { name: "Game menu", hidden: true });
    expect(menu.closest("details")!.classList.contains("game-menu")).toBe(true);
    // The hand's actions first, then this device's settings and hands, and dealing again apart at the end.
    expect(within(menu).getAllByRole("button", { hidden: true }).map((button) => button.textContent))
      .toEqual(["Back to lobby", "Auto play this hand", "Settings", "Scores", "Feedback", "About ContractPlay", "Deal a new hand"]);
    expect(takeBackButton().disabled).toBe(true);
    expect(menuItem("Deal a new hand")!.classList.contains("menu-danger")).toBe(true);

    chooseMenu("Settings");
    expect(within(screen.getByRole("dialog", { name: "Settings" })).getByLabelText("Scoring")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Maximum hands per rubber"), "12");
    expect(loadSoloData(window.localStorage).rubber?.maxHands).toBe(12);
    expect(screen.getByText("Hand 1 of 12")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close" }));
    chooseMenu("Scores");
    expect(within(screen.getByRole("dialog", { name: "Scores" })).getByRole("region", { name: "Scorecard" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close" }));
    openRecentHands();
    const hands = screen.getByRole("dialog", { name: "Recent hands" });
    expect(within(hands).getByRole("region", { name: "Recent hands" })).toBeTruthy();
    await user.click(within(hands).getByText("Import a PBN deal"));
    expect(within(hands).getByRole("button", { name: "Choose file" })).toBeTruthy();
    expect(within(hands).getByRole("button", { name: "Import hand" })).toBeTruthy();
    const sampleSet = within(hands).getByRole("link", { name: "8-board CC0 sample set" });
    expect(sampleSet.getAttribute("href")).toContain("bridge-training-ruffing-short-hand-level-1");
    expect(sampleSet.getAttribute("download")).toBe("bridge-training-ruffing-short-hand-level-1.pbn");
  });

  it("shows what a call means when it is picked, and makes it only once confirmed", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    await user.click(screen.getByRole("button", { name: bidButtonLabel("1notrump") }));
    expect(screen.getByText("North to bid")).toBeTruthy();
    expect(document.querySelector(".call-preview [role=status]")?.textContent).toContain(explainBid([{ seat: "north", bid: "1notrump" }], 0, "SAYC", "expert"));
    await user.click(screen.getByRole("button", { name: "Confirm 1NT" }));
    expect(screen.getAllByRole("listitem")[0]?.textContent).toBe("North1 notrump");
    expect(screen.getByText("East to bid")).toBeTruthy();
  });

  it("switches to one-tap bidding in Settings and remembers it", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    chooseMenu("Settings");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Settings" })).getByRole("checkbox", { name: "Bid with one tap" }));
    expect(window.localStorage.getItem("contractplay.confirmCalls")).toBe("off");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Settings" })).getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: bidButtonLabel("1clubs") }));
    expect(screen.getByText("East to bid")).toBeTruthy();
    expect(menuItem("Settings")).toBeTruthy();
  });

  it("keeps the latest call visible in a long centered auction", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    await makeCall(user, "1clubs");
    const auctionList = screen.getByRole("region", { name: "Auction" }).querySelector("ol")!;
    Object.defineProperty(auctionList, "scrollHeight", { configurable: true, value: 300 });
    for (const bid of ["pass", "1diamonds", "pass", "1hearts", "pass", "1spades", "pass", "1notrump", "pass"]) {
      await makeCall(user, bid);
    }

    expect(auctionList.scrollTop).toBe(300);
    expect(auctionList.lastElementChild?.textContent).toContain("Pass");
  });

  it("keeps the auction centered and hides bid controls on a bot turn", () => {
    vi.useFakeTimers();
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", "south");
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));

    expect(screen.getByText("Bot · North to bid")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Auction" }).closest(".auction-layout")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Contract bids by level and strain" })).toBeNull();
  });

  it("shows the current package version in the persistent header", () => {
    render(<App />);
    expect(screen.getByText(`Version ${__CONTRACTPLAY_VERSION__}`)).toBeTruthy();
  });

  it("opens About from the ContractPlay title before dealing", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "ContractPlay" }));
    const about = screen.getByRole("dialog", { name: "ContractPlay" });
    expect(within(about).getByText(`Version ${__CONTRACTPLAY_VERSION__}`)).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens an About dialog with the app version from the table menu", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    await user.click(menuToggle());
    await user.click(screen.getByRole("button", { name: "About ContractPlay" }));

    const about = screen.getByRole("dialog", { name: "ContractPlay" });
    expect(within(about).getByText(`Version ${__CONTRACTPLAY_VERSION__}`)).toBeTruthy();
    expect(menuToggle().closest("details")!.open).toBe(false);

    await user.click(within(about).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists saved hands by name and date played, naming older saves after South's dealt cards", async () => {
    const user = userEvent.setup();
    const named = { id: "named-hand", name: "Quiet Squeeze", game: completedGame(), savedAt: "2026-10-28T15:30:00.000Z" };
    const legacy = { id: "legacy-hand", game: completedGame(), savedAt: "2026-10-27T15:30:00.000Z" };
    storeCurrentGame(gameAfterPlays(0), [named, legacy]);
    render(<App />);
    openRecentHands();
    // Focusing Close instead would scroll a long list to the bottom.
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Recent hands" }));
    await user.click(screen.getByText("Import a PBN deal"));

    const recent = screen.getByRole("region", { name: "Recent hands" });
    const played = new Date(named.savedAt).toLocaleTimeString(undefined, { timeStyle: "short" });
    // Days run newest first, with only the latest open.
    const days = [...recent.querySelectorAll<HTMLDetailsElement>("details.recent-day")];
    expect(days.map((day) => day.open)).toEqual([true, false]);
    expect(within(days[0]!).getByText("Quiet Squeeze")).toBeTruthy();
    expect(within(recent).getByText("Quiet Squeeze")).toBeTruthy();
    expect(within(days[0]!).getByText(`Played ${played}`)).toBeTruthy();
    expect(within(recent).queryByText(/^Hand \d/)).toBeNull();
    expect(within(recent).getByRole("button", { name: /^Review Quiet Squeeze, played / })).toBeTruthy();
    await user.click(days[1]!.querySelector("summary")!);
    expect(within(days[1]!).getByRole("button", { name: `Review ${handName(legacy.game.initialDeal.south)}, played ${new Date(legacy.savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` })).toBeTruthy();
  });

  it("shows one recent entry for the same hand cached by two accounts", () => {
    const hand = { id: "online-ABC234-1", name: "Same table hand", game: completedGame(), savedAt: "2026-10-28T15:30:00.000Z" };
    storeCurrentGame(gameAfterPlays(0), ["account-a", "account-b"].map(ownerPlayerId => ({ ...hand, onlineHistory: { source: "user-imported", competitive: false, ownerPlayerId } })));
    render(<App />); openRecentHands();
    expect(screen.getAllByRole("button", { name: /Review Same table hand/ })).toHaveLength(1);
    expect(loadSoloData(window.localStorage).completedHands).toHaveLength(2);
  });

  it("draws a faint, non-interactive felt watermark under the table", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    const watermark = document.querySelector(".table-surface > .table-watermark")!;
    expect(watermark.getAttribute("aria-hidden")).toBe("true");
    expect(watermark.textContent).toBe("♠♥♦♣");
  });

  it("lets bots finish the rest of a hand once the user hands over control", async () => {
    storeCurrentGame(gameAfterPlays(46));
    render(<App />);
    expect(screen.getAllByRole("button", { name: /^Play / }).length).toBeGreaterThan(0);

    chooseMenu("Auto play this hand");

    expect(screen.queryAllByRole("button", { name: /^Play / })).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy(), { timeout: 8000 });
    // The hand is saved by an effect that runs just after the result renders, so wait for the save as well.
    await waitFor(() => expect(loadSoloData(window.localStorage).currentGame!.phase).toBe("complete"));
  }, 10_000);

  it("plays a forced card automatically after a short pause", async () => {
    vi.useFakeTimers();
    storeCurrentGame(gameAfterPlays(48));
    render(<App />);
    const trickCards = () => screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card").length;

    await act(async () => { await vi.advanceTimersByTimeAsync(499); });
    expect(trickCards()).toBe(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(trickCards()).toBe(1);
    expect(loadSoloData(window.localStorage).currentGame!.currentTrick).toHaveLength(1);
  });

  it("switches the cards between a fan and a line from Settings, and remembers it", () => {
    storeCurrentGame(gameAfterPlays(4));
    const { unmount } = render(<App />);
    expect(document.querySelector(".table-panel")?.classList).toContain("hand-layout-fan");
    setSetting("Cards", "line");
    expect(document.querySelector(".table-panel")?.classList).toContain("hand-layout-line");
    expect(window.localStorage.getItem("contractplay.handLayout")).toBe("line");
    unmount();
    render(<App />);
    expect(document.querySelector(".table-panel")?.classList).toContain("hand-layout-line");
  });

  it("leaves forced cards to the player when that setting is off", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("contractplay.forcedPlay", "off");
    storeCurrentGame(gameAfterPlays(48));
    render(<App />);

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(loadSoloData(window.localStorage).currentGame!.currentTrick).toHaveLength(0);
    chooseMenu("Settings");
    const setting = screen.getByRole("checkbox", { name: "Play forced cards automatically" }) as HTMLInputElement;
    expect(setting.checked).toBe(false);
    fireEvent.click(setting);
    expect(window.localStorage.getItem("contractplay.forcedPlay")).toBe("on");
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(loadSoloData(window.localStorage).currentGame!.currentTrick).toHaveLength(1);
  });

  it("does not replay a forced card the player took back", async () => {
    vi.useFakeTimers();
    storeCurrentGame(gameAfterPlays(48));
    render(<App />);
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(loadSoloData(window.localStorage).currentGame!.currentTrick).toHaveLength(1);

    fireEvent.click(takeBackButton());
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(loadSoloData(window.localStorage).currentGame!.currentTrick).toHaveLength(0);
    expect(screen.getAllByRole("button", { name: /^Play / }).length).toBeGreaterThan(0);
  });

  it("auto plays the rest of the deal on request and hands the next deal back", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("contractplay.forcedPlay", "off");
    storeCurrentGame(gameAfterPlays(44));
    render(<App />);

    chooseMenu("Auto play this hand");
    // As online: a draggable banner says Auto play is on and offers Stop auto play; the menu no longer offers it.
    const banner = screen.getByRole("group", { name: "Auto play is on" });
    expect(within(banner).getByRole("button", { name: "Stop auto play" })).toBeTruthy();
    expect(within(banner).getByRole("button", { name: "Move this banner" })).toBeTruthy();
    expect(menuItem("Auto play this hand")).toBeNull();
    expect(screen.queryAllByRole("button", { name: /^Play / })).toHaveLength(0);
    expect(document.querySelector(".status-pill")!.textContent).toContain("Bot ·");

    await waitFor(() => expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy(), { timeout: 4000 });
    await user.click(screen.getByRole("button", { name: "Next deal" }));
    expect(screen.getByRole("group", { name: "Contract bids by level and strain" })).toBeTruthy();
    expect(document.querySelector(".status-pill")!.textContent).not.toContain("Bot ·");
  });

  it("lets bots bid for every seat after Auto play in the auction", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    chooseMenu("Auto play this hand");

    expect(screen.queryByRole("group", { name: "Contract bids by level and strain" })).toBeNull();
    expect(screen.getByRole("group", { name: "Auto play is on" })).toBeTruthy();
    await waitFor(() => expect(loadSoloData(window.localStorage).currentGame!.phase).not.toBe("auction"), { timeout: 4000 });
  });

  it("offers Auto play in card play too, and Stop auto play returns control", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("contractplay.forcedPlay", "off");

    storeCurrentGame(gameAfterPlays(4));
    render(<App />);
    chooseMenu("Auto play this hand");
    expect(screen.queryAllByRole("button", { name: /^Play / })).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Stop auto play" }));
    expect(screen.queryByRole("group", { name: "Auto play is on" })).toBeNull();
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Play / }).length).toBeGreaterThan(0), { timeout: 4000 });
    expect(menuItem("Auto play this hand")).toBeTruthy();
  });

  it("disables bids that do not outrank the current contract", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    await makeCall(user, "1hearts");
    expect(screen.getByRole("button", { name: bidButtonLabel("1clubs") }).hasAttribute("disabled")).toBe(true);

    expect(screen.getByText("East to bid")).toBeTruthy();
  });

  it("enables Double and Redouble only for the correct partnership and aligns calls by seat", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    expect(screen.getByRole("button", { name: "X" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "XX" }).hasAttribute("disabled")).toBe(true);
    await makeCall(user, "1clubs");
    expect(screen.getByRole("button", { name: "X" }).hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("button", { name: "XX" }).hasAttribute("disabled")).toBe(true);
    await makeCall(user, "double");
    expect(screen.getByRole("button", { name: "X" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "XX" }).hasAttribute("disabled")).toBe(false);
    await makeCall(user, "redouble");

    const seatCalls = ["north", "east", "south", "west"].map((seat) => container.querySelector(`.seat-${seat} .seat-auction-calls`)?.textContent ?? "");
    expect(seatCalls).toEqual(["1♣", "X", "XX", ""]);
  });

  it("rejects an off-suit card when the player can follow suit", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    const selectCall = async (call: string) => {
      await makeCall(user, call);
    };
    await selectCall("1clubs");
    await selectCall("pass");
    await selectCall("pass");
    await selectCall("pass");
    await user.click(screen.getByRole("button", { name: "Play 4 of spades" }));
    await user.click(screen.getByRole("button", { name: "Play 4 of hearts" }));

    expect(screen.getByRole("alert").textContent).toContain("follow suit");
    expect(screen.getByText("South to play")).toBeTruthy();
  });

  it("opens the collapsed auction on demand and marks trick participation", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const user = userEvent.setup();
    const { container } = render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    for (const bid of ["1clubs", "pass", "pass", "pass"]) {
      await makeCall(user, bid);
    }

    const toggle = screen.getByRole("button", { name: /show auction/i });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".seat-auction-calls")).toBeNull();
    expect(container.querySelector(".play-layout")).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".seat-north .seat-auction-calls")?.textContent).toBe("1♣");
    expect(container.querySelectorAll(".seat-auction-call.call-pass")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /hide auction/i }));
    expect(container.querySelector(".seat-auction-calls")).toBeNull();
    expect(screen.getByRole("region", { name: "Auction" })).toBeTruthy();
    expect(screen.getByText("East to play")).toBeTruthy();
    expect(container.querySelector(".seat-east.active-seat")).toBeTruthy();

    await user.click(screen.getAllByRole("button", { name: /^Play / })[0]!);
    expect(container.querySelector(".seat-east.played-seat")).toBeTruthy();
    expect(container.querySelector(".seat-south.active-seat")).toBeTruthy();
  });

  it("keeps the auction visible on a passed-out hand", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    for (let pass = 0; pass < 4; pass++) {
      await makeCall(user, "pass");
    }

    expect(screen.getByRole("region", { name: "Auction" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("Hand 1")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Next deal" }));
    expect(await screen.findByText("Hand 2")).toBeTruthy();
  });

  it("renders playing cards with classic corner marks and a center suit", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const user = userEvent.setup();
    const { container } = render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    for (const bid of ["1clubs", "pass", "pass", "pass"]) {
      await makeCall(user, bid);
    }

    const card = screen.getAllByRole("button", { name: /^Play / })[0]!;
    expect(card.querySelector(".card-corner-top")?.textContent).toBeTruthy();
    expect(card.querySelector(".card-center-suit svg.suit-glyph, .card-portrait svg.suit-glyph")).toBeTruthy();
    expect(card.querySelector(".card-corner-bottom")).toBeTruthy();
    const numericCards = screen.getAllByRole("button", { name: /^Play / }).filter((playingCard) => {
      const rank = playingCard.querySelector(".card-corner-top span")?.textContent;
      return rank && /^[2-9]|10$/.test(rank);
    });
    expect(numericCards.length).toBeGreaterThan(0);
    for (const playingCard of numericCards) {
      const rank = Number(playingCard.querySelector(".card-corner-top span")?.textContent);
      expect(playingCard.querySelectorAll(".card-pip")).toHaveLength(rank);
    }
    expect(container.querySelector(".status-pill")?.textContent).toBe("East to play");
  });

  it("highlights one suggested card with a reason without playing it", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    const selectCall = async (call: string) => {
      await makeCall(user, call);
    };
    await user.click(screen.getByRole("switch", { name: "Hints" }));
    await selectCall("1clubs");
    expect(screen.getByRole("switch", { name: "Hints" }).getAttribute("aria-checked")).toBe("false");
    await selectCall("pass");
    await selectCall("pass");
    await selectCall("pass");
    const historyBefore = JSON.parse(window.localStorage.getItem("contractplay.solo")!).currentGame.history;

    await user.click(screen.getByRole("switch", { name: "Hints" }));

    await waitFor(() => expect(document.querySelector(".hint-controls p")?.textContent).toMatch(/^Lead /));
    expect(screen.getAllByRole("button", { name: /^Play / })).toHaveLength(13);
    expect(screen.getAllByRole("button", { name: /^Play / }).filter((card) => card.classList.contains("hinted-card"))).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).currentGame.history).toEqual(historyBefore);
  });

  it("shows optional solver recommendations when a solver is provided", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const solver: Solver = { recommendPlays: vi.fn().mockResolvedValue([{ suit: "spades", rank: "Q" }]) };
    const user = userEvent.setup();
    render(<App solver={solver} />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    const selectCall = async (call: string) => {
      await makeCall(user, call);
    };
    await selectCall("1clubs");
    await selectCall("pass");
    await selectCall("pass");
    await selectCall("pass");

    await user.click(screen.getByRole("switch", { name: "Hints" }));

    expect(await screen.findByText("Recommended by the solver.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Play / }).filter((card) => card.classList.contains("hinted-card"))).toHaveLength(1);
    expect(solver.recommendPlays).toHaveBeenCalled();
  });

  it("shows a message when solver recommendations fail", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const solver: Solver = { recommendPlays: vi.fn().mockRejectedValue(new Error("solver unavailable")) };
    const user = userEvent.setup();
    render(<App solver={solver} />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    for (const call of ["1clubs", "pass", "pass", "pass"]) {
      await makeCall(user, call);
    }

    await user.click(screen.getByRole("switch", { name: "Hints" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Unable to get a hint. Please try again.");
  });

  it("suggests a card of the led suit when following", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    const selectCall = async (call: string) => {
      await makeCall(user, call);
    };
    await selectCall("1clubs");
    await selectCall("pass");
    await selectCall("pass");
    await selectCall("pass");
    await user.click(screen.getByRole("button", { name: "Play 4 of spades" }));
    const playableCards = screen.getAllByRole("button", { name: /^Play / });

    await user.click(screen.getByRole("switch", { name: "Hints" }));

    await waitFor(() => expect(document.querySelector(".hinted-card")).toBeTruthy());
    const hintedCards = screen.getAllByRole("button", { name: /^Play / }).filter((card) => card.classList.contains("hinted-card"));
    expect(hintedCards).toHaveLength(1);
    expect(hintedCards.length).toBeLessThan(playableCards.length);
    expect(hintedCards.every((card) => card.getAttribute("aria-label")?.endsWith("of spades"))).toBe(true);
  });

  it("shows Stayman after a strong balanced rebid in solo preview and history", async () => {
    let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
    for (const bid of ["2clubs", "pass", "2diamonds", "pass", "2notrump", "pass"] as const) {
      const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
      if (!result.ok) throw new Error(result.error.message);
      game = result.state;
    }
    storeCurrentGame(game);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "3 clubs" }));
    expect(document.querySelector(".call-preview [role=status]")?.textContent).toContain("Stayman");
    await user.click(screen.getByRole("button", { name: "Confirm 3♣" }));
    await user.click(screen.getByRole("button", { name: "Explain South's 3 clubs" }));
    expect(document.querySelector(".call-meaning")?.textContent).toContain("Stayman");
  });

  it("keeps hints hidden until they are switched on, then shows points, a suggested bid and call meanings", async () => {
    let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
    for (const bid of ["1spades", "pass"] as const) {
      const result = applyAction(game, { type: "bid", seat: game.currentActor, bid });
      if (!result.ok) throw new Error(result.error.message);
      game = result.state;
    }
    storeCurrentGame(game);
    const user = userEvent.setup();
    const { container, unmount } = render(<App />);
    const hints = screen.getByRole("switch", { name: "Hints" });

    expect(hints.getAttribute("aria-checked")).toBe("false");
    expect(container.querySelector(".solo-hints-indicator")).toBeNull();
    expect(container.querySelector(".hand-points, .hinted-bid, .call-meaning")).toBeNull();
    // Call meanings are available with Hints off.
    await user.click(screen.getByRole("button", { name: "Explain North's 1 spades" }));
    expect(container.querySelector(".call-meaning")?.textContent).toContain("12–21 points with at least five spades");
    await user.keyboard("{Escape}");
    expect(container.querySelector(".call-meaning")).toBeNull();

    await user.click(hints);

    expect(container.querySelectorAll(".solo-hints-indicator")).toHaveLength(1);

    const points = game.hands.south.reduce((total, card) => total + ({ A: 4, K: 3, Q: 2, J: 1 }[card.rank as string] ?? 0), 0);
    expect(container.querySelector(".hand-points")?.textContent).toBe(`${points} HCP`);
    await waitFor(() => expect(container.querySelectorAll(".hinted-bid")).toHaveLength(1));
    expect(container.querySelector(".hint-controls p")?.textContent).toMatch(/^Suggested: /);
    expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).currentGame.auction).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Explain North's 1 spades" }));
    expect(container.querySelector(".call-meaning")?.textContent).toContain("12–21 points with at least five spades");
    await user.click(screen.getByRole("button", { name: "Explain East's Pass" }));
    expect(container.querySelectorAll(".call-meaning")).toHaveLength(1);
    expect(container.querySelector(".call-meaning")?.textContent).toContain("No overcall");
    await user.keyboard("{Escape}");
    expect(container.querySelector(".call-meaning")).toBeNull();

    unmount();
    render(<App />);
    expect(screen.getByRole("switch", { name: "Hints" }).getAttribute("aria-checked")).toBe("true");
    await user.click(screen.getByRole("switch", { name: "Hints" }));
    expect(document.querySelector(".solo-hints-indicator")).toBeNull();
    expect(document.querySelector(".hand-points, .hinted-bid")).toBeNull();
    expect(screen.getByRole("button", { name: "Explain North's 1 spades" })).toBeTruthy();
  });

  it("does not display a pending hint after dealing a replacement hand", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    for (const call of ["1clubs", "pass", "pass", "pass"]) {
      clickCall(call);
    }

    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Hints" }));
      fireEvent.click(screen.getByRole("button", { name: "Deal a new hand" }));
    });

    expect(document.querySelector(".hinted-card")).toBeNull();
    expect(document.querySelector(".hint-controls p")?.textContent ?? "").not.toMatch(/^Lead /);
  });

  it("plays legal cards through a complete hand and shows the result", async () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    const selectCall = (call: string) => {
      clickCall(call);
    };
    selectCall("1clubs");
    selectCall("pass");
    selectCall("pass");
    selectCall("pass");

    for (let cardCount = 0; cardCount < 52 && !screen.queryByRole("region", { name: "Hand result" }); cardCount++) {
      let cards = screen.getAllByRole("button", { name: /^Play / });
      if (cards.every((card) => card.hasAttribute("disabled"))) {
        await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
        cards = screen.getAllByRole("button", { name: /^Play / });
      }
      const ledSuit = currentLedSuit();
      const followingCard = ledSuit
        ? cards.find((card) => card.getAttribute("aria-label")?.endsWith(`of ${ledSuit}`))
        : undefined;
      fireEvent.click(followingCard ?? cards[0]!);
    }

    expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy();
    const result = within(screen.getByRole("region", { name: "Hand result" }));
    expect(result.getByText(/^(Made|Down \d+)$/)).toBeTruthy();
    expect(result.getByText(/^\d+ of 7 tricks needed$/)).toBeTruthy();
    expect(result.getByText(/^(\d+ (over|under)tricks?|exactly)$/)).toBeTruthy();
    expect(result.getByRole("region", { name: "Scorecard" })).toBeTruthy();
    // Once the last trick clears, the whole deal lies face-up at the seats, each with its high-card points.
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    for (const seat of ["North", "East", "South", "West"]) expect(within(screen.getByRole("region", { name: `${seat}'s hand` })).getAllByRole("img")).toHaveLength(13);
    expect(document.querySelectorAll(".hcp-badge")).toHaveLength(4);
    openRecentHands();
    // Without bots at the table, a hand is named after South's dealt cards.
    const saved = loadSoloData(window.localStorage).completedHands[0]!;
    expect(saved.name).toBe(handName(saved.game.initialDeal.south));
    expect(saved.name).toMatch(/^S[AKQJT2-9]*_H[AKQJT2-9]*_C[AKQJT2-9]*_D[AKQJT2-9]*$/);
    expect(screen.getByRole("button", { name: new RegExp(`^Review ${saved.name}, played `) })).toBeTruthy();
  }, 30000);

  it("uses the chosen dealer and vulnerability for a new deal", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    setSetting("Scoring", "single");
    setSetting("Dealer", "south");
    setSetting("Vulnerability", "Both");
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    expect(container.querySelector(".seat-south.dealer-seat .dealer-mark")).toBeTruthy();
    expect(container.querySelectorAll(".dealer-seat")).toHaveLength(1);
    expect(container.querySelectorAll(".vulnerable-seat")).toHaveLength(4);
    expect(screen.getByText("South to bid")).toBeTruthy();
    await user.click(menuToggle());
    setSetting("Dealer", "west");
    setSetting("Vulnerability", "NS");
    await user.click(screen.getByRole("button", { name: "Deal a new hand" }));
    expect(container.querySelector(".seat-west.dealer-seat")).toBeTruthy();
    expect([...container.querySelectorAll(".vulnerable-seat")].map((seat) => seat.classList.contains("seat-north") || seat.classList.contains("seat-south"))).toEqual([true, true]);
  });

  it("alternates MiniBridge single-deal dealers between partnerships", async () => {
    const user = userEvent.setup();
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, gameMode: "minibridge", opponents: "manual" });
    const { container } = render(<App />);
    setSetting("Scoring", "single");
    setSetting("Dealer", "north");
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(container.querySelector(".seat-north.dealer-seat")).toBeTruthy();
    await user.click(menuToggle());
    await user.click(screen.getByRole("button", { name: "Deal a new hand" }));
    await waitFor(() => expect(container.querySelector(".seat-east.dealer-seat")).toBeTruthy());
    await user.click(menuToggle());
    await user.click(screen.getByRole("button", { name: "Deal a new hand" }));
    await waitFor(() => expect(container.querySelector(".seat-north.dealer-seat")).toBeTruthy());
  });

  it("runs the three non-user seats through the auction using the selected style", async () => {
    const user = userEvent.setup();
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", "south");
    setSetting("Bot bidding style", "2/1");
    setSetting("Bot skill", "expert");
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    // Against bots your own turn reads as it does online.
    await waitFor(() => expect(screen.getByText("Your call")).toBeTruthy());
    expect(screen.getByRole("region", { name: "Auction" }).querySelectorAll("li").length).toBeGreaterThan(0);
    expect(screen.getByRole("region", { name: "Auction" }).querySelectorAll("li").length).toBeLessThan(3);
    expect(screen.getByRole("group", { name: "Contract bids by level and strain" })).toBeTruthy();
  });

  it("names a hand finished against bots after the player's own dealt cards", async () => {
    const game = gameAfterPlays(51);
    storeCurrentGame(game);
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", "east");
    // The last card is forced, so it plays itself whoever holds it.
    await waitFor(() => expect(loadSoloData(window.localStorage).completedHands).toHaveLength(1), { timeout: 5000 });
    expect(loadSoloData(window.localStorage).completedHands[0]!.name).toBe(handName(game.initialDeal.east));
  });

  it("offers Beginner through Expert bot skills when bots are enabled", async () => {
    render(<App />);
    setSetting("Opponents", "bots");

    expect(screen.getByLabelText("Bot skill").textContent).toContain("Beginner");
    expect(screen.getByLabelText("Bot skill").textContent).toContain("Intermediate");
    expect(screen.getByLabelText("Bot skill").textContent).toContain("Advanced");
    expect(screen.getByLabelText("Bot skill").textContent).toContain("Expert");
  });

  it("automates bot play and lets the user play the exposed dummy hand", async () => {
    const user = userEvent.setup();
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", "north");
    setSetting("Dealer", "north");
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    await waitFor(() => expect(screen.getByText("Your call")).toBeTruthy());
    await makeCall(user, "1clubs");

    for (let call = 0; call < 8; call += 1) {
      if (screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card").length > 0) break;
      if (screen.queryByText("Your call")) {
        await makeCall(user, "pass");
        } else {
        await waitFor(() => {
          const hasHumanTurn = !!screen.queryByText("Your call");
          const hasOpeningLead = screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card").length > 0;
          expect(hasHumanTurn || hasOpeningLead).toBe(true);
        });
      }
    }
    await waitFor(() => expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(1));
    let dummyHand: HTMLElement | null | undefined;
    await waitFor(() => {
      // Dummy is played from across the table when partner declares, or from the user's own hand when the user is dummy.
      dummyHand = screen.queryByRole("region", { name: /'s dummy hand$/ })?.querySelector("button")?.closest("section")
        ?? ["North", "South"].map((seat) => screen.queryByRole("region", { name: `${seat}'s hand` })).find((handPanel) => handPanel?.querySelector(".dummy-compass"));
      expect(dummyHand).toBeTruthy();
    });
    const ledSuit = currentLedSuit();
    await user.click(screen.getByRole("switch", { name: "Hints" }));
    await waitFor(() => expect(document.querySelector(".hinted-card")).toBeTruthy());
    const hintedDummyCards = screen.getAllByRole("button", { name: /^Play / }).filter((button) => button.classList.contains("hinted-card"));
    expect(hintedDummyCards).toHaveLength(1);
    const dummyCards = screen.getAllByRole("button", { name: /^Play / });
    const canFollowSuit = ledSuit !== undefined && dummyCards.some((button) => button.getAttribute("aria-label")?.endsWith(`of ${ledSuit}`));
    if (canFollowSuit) {
      expect(hintedDummyCards.every((button) => button.getAttribute("aria-label")?.endsWith(`of ${ledSuit}`))).toBe(true);
    }
    const dummyCard = canFollowSuit ? dummyCards.find((button) => button.getAttribute("aria-label")?.endsWith(`of ${ledSuit}`)) : dummyCards[0];
    await user.click(dummyCard!);
    expect(screen.getByRole("switch", { name: "Hints" }).getAttribute("aria-checked")).toBe("false");
    expect(window.localStorage.getItem("contractplay.hints")).toBe("off");
    await waitFor(() => expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(3));
  });

  function storeRubber(rubber: object, game: GameState | null = null) {
    window.localStorage.setItem("contractplay.solo", JSON.stringify({
      version: 1, currentHandId: game ? "test-hand" : null, currentGame: game, completedHands: [], rubber
    }));
  }

  it("scores rubber bridge by default, rotating the dealer and making a side vulnerable once it wins a game", async () => {
    const user = userEvent.setup();
    storeRubber({ hands: [{ handId: "h1", below: { NS: 120, EW: 0 }, above: { NS: 0, EW: 0 } }], lastDealer: "north" });
    const { container } = render(<App />);

    expect((screen.getByLabelText("Scoring") as HTMLSelectElement).value).toBe("rubber");
    expect(screen.queryByLabelText("Vulnerability")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    expect(container.querySelector(".seat-east.dealer-seat")).toBeTruthy();
    expect([...container.querySelectorAll(".vulnerable-seat")].map((seat) => [...seat.classList].find((name) => name.startsWith("seat-")))).toEqual(["seat-north", "seat-south"]);
    chooseMenu("Scores");
    const card = within(screen.getByRole("dialog", { name: "Scores" })).getByRole("region", { name: "Scorecard" });
    expect(card.textContent).toContain("Games: N–S 1, E–W 0 · N–S vulnerable");
    // A hand stored before breakdowns were kept is still explained by its points above and below the line.
    expect(within(card).getByRole("region", { name: "Last hand's points" }).textContent).toMatch(/N–S: \+120 below the line[\s\S]*N–S win game 1/);
  });

  it("adds a finished rubber hand to the scoresheet and keeps it after a reload", () => {
    const finished = completedGame();
    storeRubber({ hands: [], lastDealer: "north", activeHandId: "test-hand" }, finished);
    render(<App />);

    const result = within(screen.getByRole("region", { name: "Hand result" }));
    const breakdown = result.getByRole("region", { name: "Last hand's points" });
    expect(breakdown.textContent).toMatch(/Last hand: /);
    expect(breakdown.querySelectorAll("li").length).toBeGreaterThan(0);
    expect(loadSoloData(window.localStorage).rubber?.hands.map((hand) => hand.handId)).toEqual(["test-hand"]);
    expect(loadSoloData(window.localStorage).rubber?.hands[0]?.detail?.contract).toEqual(finished.contract);
  });

  it("replays a finished rubber hand without scoring it, then goes on with the rubber", async () => {
    const user = userEvent.setup();
    const finished = completedGame();
    storeRubber({ hands: [], lastDealer: "north", activeHandId: "test-hand" }, finished);
    const { unmount } = render(<App />);
    const before = loadSoloData(window.localStorage).rubber;

    await user.click(within(screen.getByRole("region", { name: "Hand result" })).getByRole("button", { name: "Replay" }));
    await user.click(screen.getByText("Play it yourself"));
    const replaying = loadSoloData(window.localStorage);
    expect(replaying.currentGame!.initialDeal).toEqual(finished.initialDeal);
    expect(replaying.currentGame!.history.actions).toEqual([]);
    unmount();

    // The same replay, finished.
    saveSoloData(window.localStorage, { ...replaying, currentGame: finished });
    render(<App />);
    const result = within(screen.getByRole("region", { name: "Hand result" }));
    expect(result.getByText("Replay · does not count toward your scores")).toBeTruthy();
    expect(result.queryByRole("region", { name: "Scorecard" })).toBeNull();
    expect(loadSoloData(window.localStorage).rubber).toEqual(before);

    await user.click(result.getByRole("button", { name: "Next deal" }));
    const next = loadSoloData(window.localStorage);
    expect(next.rubber?.hands).toEqual(before?.hands);
    expect(next.rubber?.activeHandId).toBe(next.currentHandId);
    expect(next.currentGame?.dealer).toBe("east");
    expect(next.currentRecord).toBeUndefined();
  });

  it("keeps the MiniBridge contract when a hand is replayed", async () => {
    const user = userEvent.setup();
    let game = createGameState({ mode: "minibridge", deal: completedGame().initialDeal, dealer: "north", vulnerability: "None" });
    const chosen = applyAction(game, { type: "chooseContract", seat: game.currentActor, level: 1, strain: "clubs" });
    if (!chosen.ok) throw new Error(chosen.error.message);
    const claimed = applyAction(chosen.state, { type: "claim", seat: chosen.state.currentActor, tricks: 0 });
    if (!claimed.ok) throw new Error(claimed.error.message);
    game = claimed.state;
    storeCurrentGame(game);
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Replay" }));
    await user.click(screen.getByText("Play it yourself"));
    const again = loadSoloData(window.localStorage).currentGame!;
    expect(again.phase).toBe("play");
    expect(again.contract).toEqual(game.contract);
  });

  it("closes the end-of-hand scorecard to see the cards, and Scores in the menu brings it back", async () => {
    const user = userEvent.setup();
    storeRubber({ hands: [], lastDealer: "north", activeHandId: "test-hand" }, completedGame());
    render(<App />);

    await user.click(within(screen.getByRole("region", { name: "Scorecard" })).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Hand result" })).toBeNull();
    chooseMenu("Scores");
    expect(within(screen.getByRole("dialog", { name: "Scores" })).getByRole("region", { name: "Scorecard" })).toBeTruthy();
  });

  it("offers a new rubber once a side has won two games and starts it unvulnerable", async () => {
    const user = userEvent.setup();
    const finished = completedGame();
    storeRubber({ hands: [
      { handId: "h1", below: { NS: 0, EW: 120 }, above: { NS: 0, EW: 0 } },
      { handId: "h2", below: { NS: 0, EW: 100 }, above: { NS: 0, EW: 0 } }
    ], lastDealer: "north", activeHandId: "test-hand" }, finished);
    const { container } = render(<App />);

    // The stored rubber was already over, so this hand's score is ignored and the panel offers a fresh rubber.
    const card = within(screen.getByRole("region", { name: "Hand result" })).getByRole("region", { name: "Scorecard" });
    expect(screen.queryByRole("status", { name: "Rubber victory" })).toBeNull();
    expect(within(card).getByRole("status").textContent).toMatch(/E–W win the rubber 2–0[\s\S]*Final score N–S 0 · E–W 920 · E–W by 920 points/);
    expect(within(card).getByRole("region", { name: "Last hand's points" }).textContent).toMatch(/E–W: \+700 rubber bonus \(2–0 in games\)/);
    await user.click(within(card).getByRole("button", { name: "Play another rubber" }));

    expect(container.querySelectorAll(".vulnerable-seat")).toHaveLength(0);
    expect(container.querySelector(".seat-north.dealer-seat")).toBeTruthy();
    expect(loadSoloData(window.localStorage).rubber?.hands).toEqual([]);
  });

  it("switches hints on from the deal settings before a hand starts", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("checkbox", { name: "Show hints while bidding and playing" }));
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));

    expect(screen.getByRole("switch", { name: "Hints" }).getAttribute("aria-checked")).toBe("true");
  });

  function gameWithContract(calls: readonly string[]) {
    let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
    for (const bid of calls) {
      const result = applyAction(game, { type: "bid", seat: game.currentActor, bid: bid as never });
      if (!result.ok) throw new Error(result.error.message);
      game = result.state;
    }
    return game;
  }

  async function playAsSouthAgainstBots() {
    const user = userEvent.setup();
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", "south");
    return user;
  }

  it("lets the human declarer play both their own hand and the bot dummy's hand", async () => {
    // South declares 1NT; West (bot) leads, then North is dummy.
    storeCurrentGame(gameWithContract(["pass", "pass", "1notrump", "pass", "pass", "pass"]));
    const user = await playAsSouthAgainstBots();

    await waitFor(() => expect(screen.getByText("Play from dummy")).toBeTruthy());
    const dummyButtons = within(screen.getByRole("region", { name: "North's dummy hand" })).getAllByRole("button", { name: /^Play / });
    const ledSuit = currentLedSuit();
    await user.click(dummyButtons.find((button) => button.getAttribute("aria-label")?.endsWith(`of ${ledSuit}`)) ?? dummyButtons[0]!);

    await waitFor(() => expect(screen.getByText("Your play")).toBeTruthy());
    expect(within(screen.getByRole("region", { name: "South's hand" })).getAllByRole("button", { name: /^Play / }).length).toBe(13);
  });

  it("lets the human play their own cards when the bot partner declares", async () => {
    // North (bot partner) declares 1NT, so South is dummy; East (bot) leads.
    storeCurrentGame(gameWithContract(["1notrump", "pass", "pass", "pass"]));
    await playAsSouthAgainstBots();

    await waitFor(() => expect(screen.getByText("Your play")).toBeTruthy());
    // Once dummy is down the table turns: North's declaring hand at the bottom, the user's South cards across as dummy.
    const ownCards = screen.getByRole("region", { name: "South's dummy hand" });
    expect(ownCards.closest(".pos-top")).toBeTruthy();
    expect(document.querySelector(".seat-north")!.classList.contains("pos-bottom")).toBe(true);
    expect(within(ownCards).getAllByRole("button", { name: /^Play / }).length).toBeGreaterThan(0);
  });

  it("keeps the user's own hand at the bottom until the opening lead when the bot partner declares", async () => {
    storeCurrentGame(gameWithContract(["1notrump", "pass", "pass", "pass"]));
    // Fake timers hold East's opening lead back.
    vi.useFakeTimers();
    render(<App />);
    setSetting("Opponents", "bots");
    setSetting("Your seat", "south");
    expect(document.querySelector(".seat-south")!.classList.contains("pos-bottom")).toBe(true);
    vi.useRealTimers();
  });

  it("lets the human dummy control the bot declarer's hand", async () => {
    // North (bot) declares 1NT. East leads, then South and West play, leaving North to act.
    let game = gameWithContract(["1notrump", "pass", "pass", "pass"]);
    for (let count = 0; count < 3; count += 1) {
      const seat = game.currentActor;
      const ledSuit = game.currentTrick[0]?.card.suit;
      const card = game.hands[seat].find((candidate) => validatePlay(game.hands[seat], candidate, ledSuit).legal)!;
      const result = applyAction(game, { type: "play", seat, card });
      if (!result.ok) throw new Error(result.error.message);
      game = result.state;
    }
    storeCurrentGame(game);
    const user = await playAsSouthAgainstBots();

    expect(screen.getByText("Play declarer's hand")).toBeTruthy();
    const declarerHand = within(screen.getByRole("region", { name: "North's hand" }));
    const declarerCards = declarerHand.getAllByRole("button", { name: /^Play / });
    expect(declarerCards.length).toBeGreaterThan(0);
    const legalCard = game.hands.north.find((card) => validatePlay(game.hands.north, card, game.currentTrick[0]?.card.suit).legal)!;
    const cardLabel = playButtonLabel(legalCard);
    await user.click(declarerHand.getByRole("button", { name: cardLabel }));

    await waitFor(() => expect(screen.queryByRole("button", { name: cardLabel! })).toBeNull());
  });

  it("discards a queued bot decision when the user deals a replacement hand", async () => {
    vi.useFakeTimers();
    render(<App />);
    setSetting("Scoring", "single");
    setSetting("Opponents", "bots");
    setSetting("Your seat", "south");
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    fireEvent.click(menuToggle());
    setSetting("Dealer", "west");
    fireEvent.click(screen.getByRole("button", { name: "Deal a new hand" }));
    // The second new hand first asks for a replay; it is dealt once that request fails.
    await act(async () => {});

    await act(async () => { await vi.runAllTimersAsync(); });
    const saved = JSON.parse(window.localStorage.getItem("contractplay.solo")!);
    expect(saved.currentGame.dealer).toBe("west");
    expect(saved.currentGame.auction[0].seat).toBe("west");
  });

  describe("queueing the next card", () => {
    /**
     * West declares 1NT and North (a bot) has led, so East (dummy, a bot) plays next and South third.
     * The deal is chosen so South can follow the led suit and also holds another suit.
     */
    function southThirdToPlay(): GameState {
      for (;;) {
        let game = gameWithContract(["pass", "pass", "pass", "1notrump", "pass", "pass", "pass"]);
        const lead = game.hands.north[0]!;
        const result = applyAction(game, { type: "play", seat: "north", card: lead });
        if (!result.ok) throw new Error(result.error.message);
        game = result.state;
        const south = game.hands.south;
        if (south.some((card) => card.suit === lead.suit) && south.some((card) => card.suit !== lead.suit)) return game;
      }
    }

    const cardText = (card: { rank: string; suit: string }) => playButtonLabel(card).replace(/^Play /, "");
    const southPlays = () => loadSoloData(window.localStorage).currentGame!.history.actions.filter((action) => action.type === "play" && action.seat === "south");

    /** Stores the position with forced cards left to the player, so only the queue can play South's card. */
    function renderAsSouthAgainstBots(game: GameState) {
      window.localStorage.setItem("contractplay.forcedPlay", "off");
      storeCurrentGame(game);
      render(<App />);
      expect(screen.queryAllByRole("button", { name: /^Queue / })).toHaveLength(0);
      fireEvent.click(menuToggle());
      setSetting("Opponents", "bots");
      setSetting("Your seat", "south");
    }

    /** Lets the bot to act decide, a timer tick at a time, until South is to play. */
    async function untilSouthToPlay() {
      for (let tick = 0; tick < 20 && loadSoloData(window.localStorage).currentGame!.currentActor !== "south"; tick += 1) {
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      }
      expect(loadSoloData(window.localStorage).currentGame!.currentActor).toBe("south");
    }

    it("queues a card on a bot's turn, plays it on the user's turn, and un-queues it on a second click", async () => {
      vi.useFakeTimers();
      const game = southThirdToPlay();
      const ledSuit = game.currentTrick[0]!.card.suit;
      const card = game.hands.south.find((candidate) => candidate.suit === ledSuit)!;
      renderAsSouthAgainstBots(game);

      fireEvent.click(screen.getByRole("button", { name: `Queue ${cardText(card)}` }));
      expect(screen.getByText(`Queued: ${cardText(card)}`)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: `Unqueue ${cardText(card)}` }));
      expect(screen.queryByText(/^Queued:/)).toBeNull();
      expect(screen.queryAllByRole("button", { name: /^Unqueue / })).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: `Queue ${cardText(card)}` }));

      await untilSouthToPlay();
      expect(southPlays()).toHaveLength(0);
      await act(async () => { await vi.advanceTimersByTimeAsync(499); });
      expect(southPlays()).toHaveLength(0);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(southPlays()).toEqual([{ type: "play", seat: "south", card }]);
    });

    it("cancels a queued card when the player taps the table before their turn", async () => {
      vi.useFakeTimers();
      const game = southThirdToPlay();
      const card = game.hands.south.find((candidate) => candidate.suit === game.currentTrick[0]!.card.suit)!;
      renderAsSouthAgainstBots(game);
      fireEvent.click(screen.getByRole("button", { name: `Queue ${cardText(card)}` }));
      expect(screen.getByText(`Queued: ${cardText(card)}`)).toBeTruthy();
      fireEvent.click(document.querySelector(".table-surface")!);
      expect(screen.queryByText(/^Queued:/)).toBeNull();
      await untilSouthToPlay();
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(southPlays()).toHaveLength(0);
    });

    it("drops a queued card that is illegal on the user's turn and leaves the user's cards to play", async () => {
      vi.useFakeTimers();
      const game = southThirdToPlay();
      const ledSuit = game.currentTrick[0]!.card.suit;
      const offSuit = game.hands.south.find((candidate) => candidate.suit !== ledSuit)!;
      renderAsSouthAgainstBots(game);

      fireEvent.click(screen.getByRole("button", { name: `Queue ${cardText(offSuit)}` }));
      await untilSouthToPlay();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(southPlays()).toHaveLength(0);
      expect(screen.queryByText(/^Queued:/)).toBeNull();
      const playable = screen.getAllByRole("button", { name: /^Play / }) as HTMLButtonElement[];
      expect(playable.length).toBeGreaterThan(0);
      expect(playable.every((button) => !button.disabled)).toBe(true);
    });

    it("clears the queue on a take-back", () => {
      vi.useFakeTimers();
      const game = southThirdToPlay();
      renderAsSouthAgainstBots(game);
      fireEvent.click(screen.getByRole("button", { name: `Queue ${cardText(game.hands.south[0]!)}` }));
      expect(screen.getAllByRole("button", { name: /^Unqueue / })).toHaveLength(1);

      fireEvent.click(screen.getByRole("button", { name: /Take back/ }));
      expect(screen.queryAllByRole("button", { name: /^Unqueue / })).toHaveLength(0);
      expect(screen.queryByText(/^Queued:/)).toBeNull();
    });
  });

  describe("claiming", () => {
    const suitHand = (suit: "spades" | "hearts" | "diamonds" | "clubs") => RANKS.map((rank) => ({ suit, rank }));
    /** South holds every spade, North every heart, East every diamond, West every club. South declares; West has led the club ace, so North (dummy) is to play. */
    function southDeclaresAfterLead(bid: "1spades" | "1notrump"): GameState {
      let game = createGameState({ deal: { north: suitHand("hearts"), east: suitHand("diamonds"), south: suitHand("spades"), west: suitHand("clubs") }, dealer: "south", vulnerability: "None" });
      const actions = [...[bid, "pass", "pass", "pass"].map((call) => ({ type: "bid" as const, seat: game.currentActor, bid: call as never })), { type: "play" as const, seat: "west" as const, card: { suit: "clubs" as const, rank: "A" as const } }];
      for (const action of actions) {
        const result = applyAction(game, { ...action, seat: game.currentActor });
        if (!result.ok) throw new Error(result.error.message);
        game = result.state;
      }
      return game;
    }
    const claimItem = () => screen.queryByRole("button", { name: "Claim", hidden: true });

    function renderAsSouthAgainstBots(game: GameState) {
      storeCurrentGame(game);
      render(<App />);
      fireEvent.click(menuToggle());
      setSetting("Opponents", "bots");
      setSetting("Your seat", "south");
    }

    it("accepts a claim the robots prove and shows it in the result", async () => {
      renderAsSouthAgainstBots(southDeclaresAfterLead("1spades"));
      fireEvent.click(claimItem()!);
      fireEvent.click(screen.getByRole("button", { name: "Claim all 13" }));

      expect(screen.getByText(/Checking…/)).toBeTruthy();
      expect(claimItem()).toBeNull();
      await waitFor(() => expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy(), { timeout: 3000 });
      expect(within(screen.getByRole("region", { name: "Hand result" })).getByText("Claimed by South (declarer): 13 of the remaining 13 tricks")).toBeTruthy();
      await waitFor(() => expect(loadSoloData(window.localStorage).currentGame!.claim).toEqual({ seat: "south", tricks: 13 }));
    });

    it("names the robot that rejects a claim it cannot prove and lets the user play on", async () => {
      renderAsSouthAgainstBots(southDeclaresAfterLead("1notrump"));
      fireEvent.click(claimItem()!);
      fireEvent.click(screen.getByRole("button", { name: "Claim all 13" }));

      await waitFor(() => expect(screen.getByText("East rejected the claim of 13 tricks")).toBeTruthy(), { timeout: 3000 });
      expect(screen.queryByText(/Checking…/)).toBeNull();
      expect(loadSoloData(window.localStorage).currentGame!.phase).toBe("play");
      expect(screen.getByText("Play from dummy")).toBeTruthy();
      const playable = within(screen.getByRole("region", { name: "North's dummy hand" })).getAllByRole("button", { name: /^Play / }) as HTMLButtonElement[];
      expect(playable.every((button) => !button.disabled)).toBe(true);
    });

    it("applies a claim at once at a manual table, for the number of tricks chosen", () => {
      storeCurrentGame(southDeclaresAfterLead("1spades"));
      render(<App />);
      fireEvent.click(menuToggle());
      fireEvent.click(claimItem()!);
      fireEvent.click(screen.getByRole("button", { name: "Fewer tricks" }));
      fireEvent.click(screen.getByRole("button", { name: "Fewer tricks" }));
      expect(screen.getByLabelText("Tricks to claim").textContent).toBe("11");
      fireEvent.click(screen.getByRole("button", { name: "Claim" }));

      expect(within(screen.getByRole("region", { name: "Hand result" })).getByText("Claimed by South (declarer): 11 of the remaining 13 tricks")).toBeTruthy();
    });

    it("closes the picker on a click outside it, not on its own buttons", async () => {
      const user = userEvent.setup();
      storeCurrentGame(southDeclaresAfterLead("1spades"));
      render(<App />);
      await user.click(menuToggle());
      await user.click(claimItem()!);
      await user.click(screen.getByRole("button", { name: "Fewer tricks" }));
      expect(screen.getByLabelText("Tricks to claim").textContent).toBe("12");
      await user.click(screen.getByRole("region", { name: "Bridge table" }));
      expect(screen.queryByRole("group", { name: "Claim tricks" })).toBeNull();
      expect(loadSoloData(window.localStorage).currentGame!.phase).toBe("play");
    });

    it("closes the picker on Cancel", () => {
      storeCurrentGame(southDeclaresAfterLead("1spades"));
      render(<App />);
      fireEvent.click(menuToggle());
      fireEvent.click(claimItem()!);
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("button", { name: "Claim all 13" })).toBeNull();
      expect(loadSoloData(window.localStorage).currentGame!.phase).toBe("play");
    });

    it("offers no claim on a bot's turn, while bots finish, or in review", () => {
      const game = southDeclaresAfterLead("1spades");
      // West (a bot) is on lead before the club ace.
      renderAsSouthAgainstBots(undoAction(game));
      expect(claimItem()).toBeNull();
      cleanup();

      storeCurrentGame(game);
      render(<App />);
      fireEvent.click(menuToggle());
      expect(claimItem()).toBeTruthy();
      fireEvent.click(menuItem("Auto play this hand")!);
      expect(claimItem()).toBeNull();
      cleanup();

      const hand: SavedHand = { id: "finished", game: completedGame(), savedAt: new Date().toISOString() };
      storeCurrentGame(game, [hand]);
      render(<App />);
      openRecentHands();
      fireEvent.click(screen.getByRole("button", { name: /^Review / }));
      expect(screen.getByRole("region", { name: "Hand review" })).toBeTruthy();
      expect(claimItem()).toBeNull();
    });
  });

  it("imports the first PBN board with its deal settings", async () => {
    const user = userEvent.setup();
    let imported = createGameState({ deal: deal(), dealer: "west", vulnerability: "EW" });
    for (const bid of ["1clubs", "pass", "pass", "pass"] as const) {
      const result = applyAction(imported, { type: "bid", seat: imported.currentActor, bid });
      if (!result.ok) throw new Error(result.error.message);
      imported = result.state;
    }
    const pbn = exportPbn({
      dealer: "west", vulnerability: "EW", actions: imported.history.actions, deal: imported.initialDeal,
      tags: [{ name: "Event", value: "Club Night" }], comments: ["Imported note"]
    });
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    fireEvent.change(screen.getByLabelText("PBN deal"), { target: { value: pbn } });
    await user.click(screen.getByRole("button", { name: "Import hand" }));

    expect(screen.getByText("North to play")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /show auction/i }));
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).currentPbnMetadata).toEqual({
      tags: expect.arrayContaining([expect.objectContaining({ name: "Event", value: "Club Night" })]),
      comments: ["Imported note"]
    }));
  });

  it("imports a PBN file selected from the browser file picker", async () => {
    const user = userEvent.setup();
    const pbn = exportPbn({ dealer: "north", vulnerability: "None", actions: [], deal: deal() });
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    await user.click(screen.getByRole("button", { name: "Choose file" }));
    const file = new File([pbn], "board.pbn", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: () => Promise.resolve(pbn) });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, { target: { files: [file] } });

    expect(await screen.findByText("North to bid")).toBeTruthy();
    expect(screen.getByRole("region", { name: "North's hand" }).querySelectorAll(".table-card")).toHaveLength(13);
    expect(screen.queryByRole("button", { name: /^Play / })).toBeNull();
  });

  it("imports a LIN file selected from the browser file picker", async () => {
    const lin = "qx|o2|md|4SAJ42H92DT74CKQ96,ST98HQ87543DQ92C3,SKQ7HAKT6DA6CAT82|sv|o|mb|1N|mb|p|mb|p|mb|p|";
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    await user.click(screen.getByRole("button", { name: "Choose file" }));
    expect(document.querySelector<HTMLInputElement>('input[type="file"]')!.accept).toContain(".lin");
    const file = new File([lin], "board.lin", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: () => Promise.resolve(lin) });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, { target: { files: [file] } });

    expect(await screen.findByText("South to play")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("imports a PBN deal with its matching USEBIO traveller file", async () => {
    const user = userEvent.setup();
    const pbn = exportPbn({ dealer: "north", vulnerability: "None", actions: [], deal: deal(), tags: [{ name: "Board", value: "7" }] });
    const xml = "<USEBIO><SESSION><BOARD><BOARD_NUMBER>7</BOARD_NUMBER><TRAVELLER_LINE><NS_PAIR_NUMBER>12</NS_PAIR_NUMBER><EW_PAIR_NUMBER>14</EW_PAIR_NUMBER><CONTRACT>4S</CONTRACT><PLAYED_BY>N</PLAYED_BY><TRICKS>10</TRICKS><SCORE>420</SCORE></TRAVELLER_LINE></BOARD></SESSION></USEBIO>";
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    await user.click(screen.getByRole("button", { name: "Choose file" }));
    const pbnFile = new File([pbn], "boards.pbn", { type: "text/plain" });
    const usebioFile = new File([xml], "results.xml", { type: "application/xml" });
    Object.defineProperty(pbnFile, "text", { value: () => Promise.resolve(pbn) });
    Object.defineProperty(usebioFile, "text", { value: () => Promise.resolve(xml) });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, { target: { files: [pbnFile, usebioFile] } });

    expect(await screen.findByText("Board 7 · 1 of 1")).toBeTruthy();
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet.records[0].field).toEqual([
      { nsScore: 420, contract: "4S", declarer: "north", tricks: 10, multiplicity: 1, artificial: false }
    ]));
    // The board set's own id is random and may contain the digits by chance; the pair numbers must not be stored.
    expect(JSON.stringify({ ...JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet, id: undefined }).match(/12|14/)).toBeNull();
  });

  it("imports a real BridgeWebs archive through the browser file picker", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    await user.click(screen.getByRole("button", { name: "Choose file" }));
    const file = new File([bridgewebsPbn], "regis.pbn", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: () => Promise.resolve(bridgewebsPbn) });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, { target: { files: [file] } });

    expect(await screen.findByText("North to bid")).toBeTruthy();
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet.records).toHaveLength(32));
    expect(screen.getByText("Board 1 · 1 of 32")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("imports a PBN board set, plays it board by board, and keeps its place across a reload", async () => {
    const user = userEvent.setup();
    const table = `[ScoreTable "PairId_NS\\2R;PairId_EW\\2R;Names_NS;Contract\\4L;Declarer\\1R;Result\\2R;Score_NS\\6R;Score_EW\\6R"]
 1  5 "Smith - Jones" 4S   N 10    420      -
 2  6 "Lee - Patel"   4S   N  9      -     50
`;
    const pbn = `${exportPbn({ dealer: "east", vulnerability: "None", actions: [], deal: deal() })}\n${table}\n${exportPbn({ dealer: "south", vulnerability: "EW", actions: [], deal: deal() })}`;
    const firstRender = render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    fireEvent.change(screen.getByLabelText("PBN deal"), { target: { value: pbn } });
    await user.click(screen.getByRole("button", { name: "Import hand" }));

    expect(screen.getByText("East to bid")).toBeTruthy();
    expect(menuItem("Next board")).toBeTruthy();
    expect(menuItem("Deal a new hand")).toBeNull();
    expect(menuItem("Leave the board set")).toBeTruthy();
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet.position).toBe(0));

    fireEvent.click(menuItem("Next board")!);
    expect(screen.getByText("South to bid")).toBeTruthy();
    expect(menuItem("Finish board set")).toBeTruthy();
    expect(menuItem("Next board")).toBeNull();
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet.position).toBe(1));

    firstRender.unmount();
    render(<App />);
    expect(screen.getByText("South to bid")).toBeTruthy();
    expect(menuItem("Finish board set")).toBeTruthy();

    fireEvent.click(menuItem("Leave the board set")!);
    expect(menuItem("Deal a new hand")).toBeTruthy();
    expect(screen.getByText("South to bid")).toBeTruthy();
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet).toBeUndefined());
  });

  it("clears the board set when a single board is imported, and reports skipped boards", async () => {
    const user = userEvent.setup();
    const one = (dealer: "north" | "east") => exportPbn({ dealer, vulnerability: "None", actions: [], deal: deal() });
    const noDeal = one("north").split("\n").filter((line) => !line.startsWith("[Deal ")).join("\n");
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    fireEvent.change(screen.getByLabelText("PBN deal"), { target: { value: `${one("north")}\n\n${noDeal}\n\n${one("east")}` } });
    await user.click(screen.getByRole("button", { name: "Import hand" }));
    expect(screen.getByText("Skipped 1 board(s) that could not be read.")).toBeTruthy();
    expect(document.querySelector(".table-status .board-label")!.textContent).toBe("Board 1 · 1 of 2");
    expect(menuItem("Next board")!.classList.contains("menu-danger")).toBe(true);
    expect(menuItem("Leave the board set")!.title).toBe("Stop playing this board set; this hand stays on the table");

    fireEvent.click(menuItem("Next board")!);
    expect(screen.queryByText(/Skipped 1 board/)).toBeNull();
    expect(menuItem("Finish board set")!.classList.contains("menu-danger")).toBe(false);
    expect(menuItem("Finish board set")!.title).toBe("End the board set; this hand stays on the table");
    expect(document.querySelector(".table-status .board-label")!.textContent).toBe("Board 2 · 2 of 2");

    openRecentHands();
    await user.click(screen.getByText("Import a PBN deal"));
    fireEvent.change(screen.getByLabelText("PBN deal"), { target: { value: `${one("north")}\n\n${noDeal}` } });
    await user.click(screen.getByRole("button", { name: "Import hand" }));
    expect(screen.getByText("Skipped 1 board(s) that could not be read.")).toBeTruthy();
    expect(menuItem("Deal a new hand")).toBeTruthy();
    expect(menuItem("Finish board set")).toBeNull();
    expect(document.querySelector(".board-label")).toBeNull();
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSet).toBeUndefined());
  });

  /** Two boards: board 1 (East deals) has the field's results and, when asked, the original table's 1♣ passed out. */
  async function importTwoBoards(original = false) {
    const user = userEvent.setup();
    const table = `[ScoreTable "PairId_NS\\2R;PairId_EW\\2R;Names_NS;Contract\\4L;Declarer\\1R;Result\\2R;Score_NS\\6R;Score_EW\\6R"]
 1  5 "Smith - Jones" 4S   N 10    420      -
 2  6 "Lee - Patel"   4S   N  9      -     50
 3  7 "Ng - Ruiz"     3NT  S 10    430      -
 4  8 "Ito - Berg"    Pass -  -      0      0
 9 10 "Ali - Moss"    4S   N 10   ^420      -
11 12 "Fox - Kerr"    ?    ?  ?      ?      ?
 5  1 "Day - Hart"    4S   N 10    420      -
`;
    const actions = original
      ? (["1clubs", "pass", "pass", "pass"] as const).map((bid, index) => ({ type: "bid" as const, seat: (["east", "south", "west", "north"] as const)[index]!, bid }))
      : [];
    const first = exportPbn({ dealer: "east", vulnerability: "None", actions, deal: deal() });
    const pbn = `${first}\n${table}\n${exportPbn({ dealer: "south", vulnerability: "EW", actions: [], deal: deal() })}`;
    render(<App />);
    await user.click(screen.getByText("Import a PBN deal"));
    fireEvent.change(screen.getByLabelText("PBN deal"), { target: { value: pbn } });
    await user.click(screen.getByRole("button", { name: "Import hand" }));
    return user;
  }

  it("keeps imported board sets in Recent hands and updates their saved progress", async () => {
    await importTwoBoards();
    fireEvent.click(menuItem("Next board")!);
    expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).boardSetLibrary[0]).toMatchObject({
      name: "Imported boards", progress: 1, completed: false
    });

    openRecentHands();
    const recent = screen.getByRole("region", { name: "Recent hands" });
    expect(within(recent).getByText("Imported boards")).toBeTruthy();
    expect(within(recent).getByText("1 of 2 played")).toBeTruthy();
    expect(within(recent).getByRole("button", { name: "Resume" })).toBeTruthy();
    expect(within(recent).getByRole("button", { name: "Restart" })).toBeTruthy();
  });

  const fieldPanel = () => screen.queryByRole("region", { name: "Result against the field" });

  it("compares a passed-out board with the field and offers the next board from the result", async () => {
    const user = await importTwoBoards();
    expect(screen.getByText("East to bid")).toBeTruthy();
    expect(fieldPanel()).toBeNull();
    for (let index = 0; index < 4; index += 1) await makeCall(user, "pass");

    const result = within(screen.getByRole("region", { name: "Hand result" }));
    expect(within(fieldPanel()!).getByText("30.0% · 3 of 10 matchpoints")).toBeTruthy();
    expect(within(fieldPanel()!).getByText("Board 1 · 1 of 2")).toBeTruthy();
    expect(result.queryByRole("button", { name: "Next deal" })).toBeNull();
    expect(result.queryByRole("button", { name: "View original play" })).toBeNull();
    await user.click(result.getByRole("button", { name: "Next board" }));

    expect(screen.getByText("South to bid")).toBeTruthy();
    expect(fieldPanel()).toBeNull();
  });

  it("shows the points of a completed deal-only board that has no field", () => {
    const done = completedGame();
    const record = { dealer: done.dealer, vulnerability: done.vulnerability, deal: done.initialDeal, field: [] };
    window.localStorage.setItem("contractplay.solo", JSON.stringify({
      version: 1, currentHandId: "set-hand", currentGame: done, completedHands: [],
      boardSet: { name: "Set", records: [record, record], position: 0 }, currentRecord: record
    }));
    render(<App />);

    const result = within(screen.getByRole("region", { name: "Hand result" }));
    expect(result.getByText("No field results for this board.")).toBeTruthy();
    expect(result.getByText(/^(NS|EW) \+\d+$/).className).toBe("hand-points-line");
  });

  it("offers Finish board set from the result of the last board", async () => {
    const user = await importTwoBoards();
    fireEvent.click(menuItem("Next board")!);
    for (let index = 0; index < 4; index += 1) await makeCall(user, "pass");
    const result = within(screen.getByRole("region", { name: "Hand result" }));
    expect(result.queryByRole("button", { name: "Next board" })).toBeNull();
    await user.click(result.getByRole("button", { name: "Finish board set" }));
    expect(menuItem("Deal a new hand")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Hand result" })).getByRole("button", { name: "Next deal" })).toBeTruthy();
  });

  it("shows the original play only once the hand is over, and returns to the result", async () => {
    const user = await importTwoBoards(true);
    expect(screen.queryByRole("button", { name: "View original play" })).toBeNull();
    for (let index = 0; index < 4; index += 1) await makeCall(user, "pass");

    await user.click(within(fieldPanel()!).getByRole("button", { name: "View original play" }));
    expect(screen.getByText("Original play: action 0 of 4")).toBeTruthy();
    expect(fieldPanel()).toBeNull();
    expect(within(screen.getByRole("group", { name: "Review controls" })).getByRole("button", { name: "Back to your result" })).toBeTruthy();
    for (let index = 0; index < 4; index += 1) await user.click(screen.getByRole("button", { name: "Next action" }));
    expect(screen.getByText("Original play: action 4 of 4")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next action" })).toHaveProperty("disabled", true);

    await user.click(within(screen.getByRole("group", { name: "Review controls" })).getByRole("button", { name: "Back to your result" }));
    expect(within(fieldPanel()!).getByText("30.0% · 3 of 10 matchpoints")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Passed out" })).toBeTruthy();

    await user.click(within(fieldPanel()!).getByRole("button", { name: "View original play" }));
    chooseMenu("Back to your result");
    expect(fieldPanel()).toBeTruthy();
  });

  it("returns to the saved hand review position after viewing its original play", async () => {
    const user = userEvent.setup();
    const saved = completedGame();
    const record = { dealer: saved.dealer, vulnerability: saved.vulnerability, deal: saved.initialDeal, original: saved.history.actions, scoring: "MP", field: [{ nsScore: saved.score!.score + 100, multiplicity: 1, artificial: false }] };
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "active", currentGame: createGameState({ deal: deal(), dealer: "north", vulnerability: "None" }), completedHands: [{ id: "saved-record", game: saved, savedAt: "2026-10-25T12:00:00.000Z", record, playerSeat: "east" }] }));
    render(<App />);
    openRecentHands();
    await user.click(screen.getByRole("button", { name: /^Review / }));
    for (let index = 0; index < saved.history.actions.length; index += 1) await user.click(screen.getByRole("button", { name: "Next action" }));
    expect(within(fieldPanel()!).getByText("100.0% · 2 of 2 matchpoints")).toBeTruthy();
    expect(fieldPanel()).toBeTruthy();
    await user.click(within(fieldPanel()!).getByRole("button", { name: "View original play" }));
    expect(within(screen.getByRole("group", { name: "Review controls" })).getByRole("button", { name: "Back to the review" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Next action" }));
    await user.click(within(screen.getByRole("group", { name: "Review controls" })).getByRole("button", { name: "Back to the review" }));
    expect(screen.getByText(`Reviewing action ${saved.history.actions.length} of ${saved.history.actions.length}`)).toBeTruthy();
    expect(fieldPanel()).toBeTruthy();
  });

  it("marks the original table's result as such and leads back to your own from it", async () => {
    const user = userEvent.setup();
    const played = gameAfterPlays(52);
    const record = { dealer: played.dealer, vulnerability: played.vulnerability, deal: played.initialDeal, field: [], original: played.history.actions };
    window.localStorage.setItem("contractplay.solo", JSON.stringify({
      version: 1, currentHandId: "set-hand", currentGame: played, completedHands: [],
      boardSet: { name: "Set", records: [record, record], position: 0 }, currentRecord: record
    }));
    render(<App />);
    expect(screen.queryByText("At the original table")).toBeNull();
    await user.click(screen.getByRole("button", { name: "View original play" }));
    const next = screen.getByRole("button", { name: "Next action" });
    for (let index = 0; index < 56; index += 1) fireEvent.click(next);
    expect(screen.getByText("Original play: action 56 of 56")).toBeTruthy();

    const originalResult = within(screen.getByRole("region", { name: "Hand result" }));
    expect(originalResult.getByText("At the original table")).toBeTruthy();
    await user.click(originalResult.getByRole("button", { name: "Back to your result" }));
    expect(screen.queryByText("At the original table")).toBeNull();
    expect(screen.getByRole("button", { name: "View original play" })).toBeTruthy();
  });

  it("saves a finished board-set hand with its record and leaves the rubber alone", async () => {
    const user = userEvent.setup();
    const game = gameAfterPlays(51);
    const record = { dealer: game.dealer, vulnerability: game.vulnerability, deal: game.initialDeal, field: [] };
    window.localStorage.setItem("contractplay.solo", JSON.stringify({
      version: 1, currentHandId: "set-hand", currentGame: game, completedHands: [],
      boardSet: { name: "Set", records: [record, record], position: 0 }, currentRecord: record
    }));
    render(<App />);
    await user.click(screen.getAllByRole("button", { name: /^Play / })[0]!);
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem("contractplay.solo")!);
      expect(stored.completedHands[0].record).toEqual(JSON.parse(JSON.stringify(record)));
      expect(stored.rubber?.hands ?? []).toEqual([]);
      expect(stored.boardSet.position).toBe(0);
    });
  });

  it("exports a saved hand as PBN with its metadata", async () => {
    const user = userEvent.setup();
    const game = completedGame();
    saveSoloData(window.localStorage, {
      version: 1,
      currentHandId: "active-1",
      currentGame: createGameState({ deal: deal(), dealer: "north", vulnerability: "None" }),
      completedHands: [{
        id: "pbn-export-1", game, savedAt: "2026-10-25T12:00:00.000Z",
        pbnMetadata: { tags: [{ name: "Event", value: "Club Night" }, { name: "Site", value: "Table 4" }], comments: ["Imported board note"] }
      }]
    });
    expect(loadSoloData(window.localStorage).completedHands).toHaveLength(1);
    const createObjectURL = vi.fn().mockReturnValue("blob:contractplay-test");
    const revokeObjectURL = vi.fn();
    class CapturedBlob {
      readonly contents: string;
      readonly type: string | undefined;
      constructor(parts: readonly unknown[], options?: BlobPropertyBag) {
        this.contents = parts.map(String).join("");
        this.type = options?.type;
      }
    }
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.stubGlobal("Blob", CapturedBlob);
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    render(<App />);

    openRecentHands();
    await user.click(screen.getByRole("button", { name: /^Export PBN of / }));

    const download = createObjectURL.mock.calls[0]?.[0] as CapturedBlob | undefined;
    expect(download).toBeInstanceOf(CapturedBlob);
    expect(download?.type).toBe("text/plain;charset=utf-8");
    const exportedPbn = download?.contents ?? "";
    const board = parsePbn(exportedPbn).boards[0]!;
    expect(board.tags).toContainEqual(expect.objectContaining({ name: "Event", value: "Club Night" }));
    expect(board.tags).toContainEqual(expect.objectContaining({ name: "Site", value: "Table 4" }));
    expect(board.comments).toContain("Imported board note");
    expect(board.actions).toEqual(game.history.actions);
  });

  it("exports all saved hands together as PBN with per-hand metadata", async () => {
    const user = userEvent.setup();
    const game = completedGame();
    saveSoloData(window.localStorage, { version: 1, currentHandId: null, currentGame: null, completedHands: [
      { id: "bulk-1", game, savedAt: "2026-10-25T12:00:00.000Z", pbnMetadata: { tags: [{ name: "Event", value: "Club Night" }] } },
      { id: "bulk-2", game, savedAt: "2026-10-26T12:00:00.000Z" }
    ] });
    const createObjectURL = vi.fn().mockReturnValue("blob:contractplay-test");
    class CapturedBlob { readonly contents: string; constructor(parts: readonly unknown[]) { this.contents = parts.map(String).join(""); } }
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.stubGlobal("Blob", CapturedBlob);
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    openRecentHands();
    await user.click(screen.getByRole("button", { name: "Export all hands as PBN" }));
    const contents = (createObjectURL.mock.calls[0]?.[0] as CapturedBlob).contents;
    const boards = parsePbn(contents).boards;
    expect(boards).toHaveLength(2);
    expect(contents).toContain('[ContractPlayHandId "bulk-1"]');
    expect(contents).toContain('[ContractPlayHandId "bulk-2"]');
    expect(boards[0]?.tags).toContainEqual(expect.objectContaining({ name: "Event", value: "Club Night" }));
  });

  it("autosaves an accepted call and resumes it after the app reloads", async () => {
    const user = userEvent.setup();
    const firstRender = render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    await makeCall(user, "1clubs");

    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).currentGame.auction).toHaveLength(1));
    firstRender.unmount();
    render(<App />);

    expect(screen.getByText("East to bid")).toBeTruthy();
    expect(screen.getAllByRole("listitem")[0]?.textContent).toBe("North1 clubs");
  });

  it("takes back the most recent action with one click beside the game menu", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(takeBackButton().disabled).toBe(true);
    await makeCall(user, "1clubs");
    fireEvent.click(takeBackButton());
    expect(screen.getByText("North to bid")).toBeTruthy();
    expect(screen.queryByText("North1 clubs")).toBeNull();
    expect(takeBackButton().disabled).toBe(true);
  });

  it("opens and reviews recent hands from the start screen when no hand is in progress", async () => {
    const user = userEvent.setup();
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: null, currentGame: null,
      completedHands: [{ id: "online-ABC234-1", name: "Online hand", game: completedGame(), savedAt: "2026-10-25T12:00:00.000Z" }]
    });
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Recent hands" }));
    const dialog = screen.getByRole("dialog", { name: "Recent hands" });
    await user.click(within(dialog).getByRole("button", { name: /^Review Online hand/ }));
    expect(screen.getByText("Reviewing action 0 of 56")).toBeTruthy();
  });

  it("shows no Recent hands button on the start screen before any hand is saved", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "Start a new hand" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Recent hands" })).toBeNull();
  });

  it("steps through a saved hand without changing the active hand", async () => {
    const user = userEvent.setup();
    const finished = completedGame();
    const active = createGameState({ deal: deal(), dealer: "east", vulnerability: "EW" });
    const data: SoloData = {
      version: 1,
      currentHandId: "active-1",
      currentGame: active,
      completedHands: [{ id: "finished-1", game: finished, savedAt: "2026-10-25T12:00:00.000Z" }]
    };
    saveSoloData(window.localStorage, data);
    render(<App />);

    openRecentHands();
    await user.click(screen.getByRole("button", { name: /^Review / }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Reviewing action 0 of 56")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Next action" }));
    expect(screen.getByText("Reviewing action 1 of 56")).toBeTruthy();
    chooseMenu("Exit review");

    expect(screen.getByText("East to bid")).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem("contractplay.solo")!).currentGame.currentActor).toBe("east");
  });

  it("starts a new attempt on the saved random deal and records the previous result as its field", async () => {
    const user = userEvent.setup();
    const finished = completedGame();
    const active = createGameState({ deal: deal(), dealer: "east", vulnerability: "EW" });
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: "active", currentGame: active,
      completedHands: [{ id: "finished-attempt", game: finished, savedAt: "2026-10-25T12:00:00.000Z" }]
    });
    render(<App />);
    openRecentHands();
    await user.click(screen.getByRole("button", { name: /^Play this deal again/ }));
    expect(screen.getByText(/to bid/)).toBeTruthy();
    const saved = JSON.parse(window.localStorage.getItem("contractplay.solo")!);
    expect(saved.currentGame.initialDeal).toEqual(finished.initialDeal);
    expect(saved.currentGame.history.actions).toEqual([]);
    expect(saved.currentRecord).toMatchObject({ scoring: "MP", field: [{ nsScore: finished.score!.score, multiplicity: 1, artificial: false }] });
    // Playing a saved deal again is not a new hand: it does not count towards replays.
    expect(saved.handsStarted).toBeUndefined();
  });

  it("starts another attempt on the completed result's deal", async () => {
    const user = userEvent.setup();
    const finished = completedGame();
    storeCurrentGame(finished);
    render(<App />);

    const result = within(screen.getByRole("region", { name: "Hand result" }));
    await user.click(result.getByRole("button", { name: "Replay" }));
    await user.click(screen.getByText("Play it yourself"));
    expect(screen.queryByText("Play it yourself")).toBeNull();

    const saved = JSON.parse(window.localStorage.getItem("contractplay.solo")!);
    expect(saved.currentGame.initialDeal).toEqual(finished.initialDeal);
    expect(saved.currentGame.history.actions).toEqual([]);
    expect(saved.currentRecord).toMatchObject({
      scoring: "MP",
      event: "Previous attempts",
      field: [{ nsScore: finished.score!.score, multiplicity: 1, artificial: false }]
    });
  });
});

describe("solo deal replays", () => {
  afterEach(cleanup);
  afterEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    window.localStorage.clear();
    seedManualTable();
    window.localStorage.setItem("contractplay.scoring", "single");
  });

  const firstPlayedAt = new Date(2026, 10, 12, 14, 32).getTime();
  const notice = replayNotice(firstPlayedAt, true);
  const replayRecord = () => ({
    event: "Replay", scoring: "IMP", dealer: "south", vulnerability: "EW", deal: deal(), original: [],
    field: [{ nsScore: 620, contract: "4S", declarer: "south", tricks: 10, multiplicity: 1, artificial: false }],
    replay: { dealId: "deal-7", firstPlayedAt, original: { nsScore: 620, contract: "4S", declarer: "south", tricks: 10, multiplicity: 1, artificial: false }, rescored: false }
  } as const);
  type Answer = () => Promise<unknown>;
  /** Stubs fetch: replay requests get `replay` (none when undefined), result posts succeed. */
  function stubFetch(replay: Answer = async () => ({ status: 204 })) {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>((url) => url.startsWith("/api/deals/replay") ? replay() : Promise.resolve({ status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const serving = (record: object) => async () => ({ status: 200, json: async () => ({ dealId: "deal-7", record }) });
  const calls = (fetchMock: ReturnType<typeof stubFetch>, path: string) => fetchMock.mock.calls.filter(([url]) => url.startsWith(path));
  const saved = () => loadSoloData(window.localStorage);
  const seedReplayHand = (count: number) => saveSoloData(window.localStorage, {
    version: 1, currentHandId: null, currentGame: null, completedHands: [], handsStarted: count
  });

  it("replays an archived deal on every fourth new hand and shows the notice for that hand", async () => {
    const record = replayRecord();
    const fetchMock = stubFetch(serving(record));
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(calls(fetchMock, "/api/deals/replay")).toHaveLength(0);
    expect(screen.queryByText(notice)).toBeNull();

    chooseMenu("Deal a new hand");
    chooseMenu("Deal a new hand");
    chooseMenu("Deal a new hand");
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(calls(fetchMock, "/api/deals/replay").map(([url]) => url)).toEqual(["/api/deals/replay"]);
    // The notice can show before the save effect runs.
    await waitFor(() => expect(saved().currentGame).toMatchObject({ initialDeal: record.deal, dealer: "south", vulnerability: "EW" }));
    expect(saved().currentRecord?.replay?.dealId).toBe("deal-7");

    chooseMenu("Deal a new hand");
    expect(calls(fetchMock, "/api/deals/replay")).toHaveLength(1);
    expect(screen.queryByText(notice)).toBeNull();
    expect(saved().currentRecord).toBeUndefined();
    expect(saved().handsStarted).toBe(5);
  });

  it("deals a fresh hand with no notice or error when the replay request fails", async () => {
    const fetchMock = stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    seedReplayHand(2);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    const first = saved().currentHandId;

    chooseMenu("Deal a new hand");
    await waitFor(() => expect(saved().currentHandId).not.toBe(first));
    expect(calls(fetchMock, "/api/deals/replay")).toHaveLength(1);
    expect(screen.queryByText(notice)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(saved().currentRecord).toBeUndefined();
  });

  it("does not expose replay cadence as a user setting", async () => {
    stubFetch();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(screen.queryByLabelText("Replay deals")).toBeNull();
  });

  it("starts one hand when New hand is pressed twice while the replay is being fetched", async () => {
    let answer: (value: unknown) => void = () => {};
    const fetchMock = stubFetch(() => new Promise((resolve) => { answer = resolve; }));
    seedReplayHand(2);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));

    chooseMenu("Deal a new hand");
    await waitFor(() => expect(menuItem("Deal a new hand")!.disabled).toBe(true));
    chooseMenu("Deal a new hand");
    await act(async () => { answer({ status: 200, json: async () => ({ dealId: "deal-7", record: replayRecord() }) }); });

    expect(await screen.findByText(notice)).toBeTruthy();
    expect(calls(fetchMock, "/api/deals/replay")).toHaveLength(1);
    expect(saved().handsStarted).toBe(4);
    expect(menuItem("Deal a new hand")!.disabled).toBe(false);
  });

  it("asks for a replay at the rubber's vulnerability in rubber scoring and keeps it", async () => {
    window.localStorage.setItem("contractplay.scoring", "rubber");
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: null, currentGame: null, completedHands: [], handsStarted: 3,
      rubber: { hands: [{ handId: "h1", below: { NS: 120, EW: 0 }, above: { NS: 0, EW: 0 } }], lastDealer: "north" }
    });
    const record = replayRecord();
    const fetchMock = stubFetch(serving(record));
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(calls(fetchMock, "/api/deals/replay").map(([url]) => url)).toEqual(["/api/deals/replay?vulnerability=NS"]);
    await waitFor(() => expect(saved().currentGame).toMatchObject({ initialDeal: record.deal, dealer: "south", vulnerability: "NS" }));
    expect(saved().rubber?.activeHandId).toBe(saved().currentHandId);
  });

  it("offers a hand finished against bots to the archive once", async () => {
    const fetchMock = stubFetch();
    const game = gameAfterPlays(51);
    storeCurrentGame(game);
    render(<App />);
    setSetting("Opponents", "bots");

    await waitFor(() => expect(calls(fetchMock, "/api/deals/results")).toHaveLength(1), { timeout: 5000 });
    const finished = saved().currentGame!;
    expect(finished.phase).toBe("complete");
    setSetting("Your seat", "east");
    await act(async () => {});
    const posts = calls(fetchMock, "/api/deals/results");
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0]![1]!.body))).toEqual({
      deal: game.initialDeal, dealer: "north", vulnerability: "None", actions: JSON.parse(JSON.stringify(finished.history.actions))
    });
  }, 10_000);

  it("names the replayed deal when it offers a finished replay", async () => {
    const fetchMock = stubFetch();
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: "replay-hand", currentGame: gameAfterPlays(51), completedHands: [], currentRecord: replayRecord()
    });
    render(<App />);
    setSetting("Opponents", "bots");

    await waitFor(() => expect(calls(fetchMock, "/api/deals/results")).toHaveLength(1), { timeout: 5000 });
    expect(JSON.parse(String(calls(fetchMock, "/api/deals/results")[0]![1]!.body)).replayOf).toBe("deal-7");
  }, 10_000);

  it("offers nothing from a manual table", async () => {
    const fetchMock = stubFetch();
    storeCurrentGame(gameAfterPlays(51));
    render(<App />);

    await waitFor(() => expect(saved().currentGame!.phase).toBe("complete"), { timeout: 5000 });
    await act(async () => {});
    expect(calls(fetchMock, "/api/deals/results")).toHaveLength(0);
  }, 10_000);

  it("sets a finished replayed rubber hand against the deal's earlier results above the scorecard", () => {
    window.localStorage.setItem("contractplay.scoring", "rubber");
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: "replay-hand", currentGame: completedGame(), completedHands: [], currentRecord: replayRecord(),
      rubber: { hands: [], lastDealer: "north", activeHandId: "replay-hand" }
    });
    render(<App />);
    const result = within(screen.getByRole("region", { name: "Hand result" }));
    expect(result.getByText(/^Original: /)).toBeTruthy();
    expect(result.getByText(/IMPs? against a datum of/)).toBeTruthy();
    expect(result.getByRole("region", { name: "Scorecard" })).toBeTruthy();
  });

  it("offers nothing for a hand finished at a manual table and then switched to bots", async () => {
    const fetchMock = stubFetch();
    storeCurrentGame(gameAfterPlays(51));
    render(<App />);
    await waitFor(() => expect(saved().currentGame!.phase).toBe("complete"), { timeout: 5000 });

    setSetting("Opponents", "bots");
    await act(async () => {});
    expect(calls(fetchMock, "/api/deals/results")).toHaveLength(0);
  }, 10_000);

  it("deals a fresh hand when the replay request hangs for three seconds", async () => {
    vi.useFakeTimers();
    stubFetch(() => new Promise(() => {}));
    seedReplayHand(2);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    const first = saved().currentHandId;

    chooseMenu("Deal a new hand");
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(saved().currentHandId).not.toBe(first);
    expect(menuItem("Deal a new hand")!.disabled).toBe(false);
    expect(screen.queryByText(notice)).toBeNull();
  });

  it("deals a fresh hand with no notice when the replay is malformed", async () => {
    stubFetch(serving({ ...replayRecord(), dealer: "middle" }));
    seedReplayHand(2);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new hand" }));
    const first = saved().currentHandId;

    chooseMenu("Deal a new hand");
    await waitFor(() => expect(saved().currentHandId).not.toBe(first));
    expect(screen.queryByText(notice)).toBeNull();
    expect(saved().currentRecord).toBeUndefined();
  });

  it("takes the rubber as it stands once the replay arrives", async () => {
    window.localStorage.setItem("contractplay.scoring", "rubber");
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: "playing", currentGame: gameAfterPlays(51), completedHands: [], handsStarted: 3,
      rubber: { hands: [], lastDealer: "west", activeHandId: "playing" }
    });
    let answer: (value: unknown) => void = () => {};
    stubFetch(() => new Promise((resolve) => { answer = resolve; }));
    render(<App />);

    chooseMenu("Deal a new hand");
    // The hand on the table finishes while the replay is being fetched, and is scored into the rubber.
    await waitFor(() => expect(saved().rubber?.hands.map((hand) => hand.handId)).toEqual(["playing"]), { timeout: 5000 });
    await act(async () => { answer({ status: 200, json: async () => ({ dealId: "deal-7", record: replayRecord() }) }); });

    await waitFor(() => expect(saved().currentHandId).not.toBe("playing"));
    expect(saved().rubber?.hands.map((hand) => hand.handId)).toEqual(["playing"]);
  }, 10_000);

  it("keeps the notice after a reload in the middle of a replayed hand", () => {
    const record = replayRecord();
    saveSoloData(window.localStorage, {
      version: 1, currentHandId: "replay-hand", currentGame: createGameState({ deal: record.deal, dealer: "south", vulnerability: "EW" }),
      completedHands: [], currentRecord: record, handsStarted: 2
    });
    render(<App />);
    expect(screen.getByText(notice)).toBeTruthy();
  });
});

describe("Lobby entry", () => {
  beforeEach(() => { window.localStorage.clear(); vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline"))); });
  afterEach(() => { cleanup(); location.hash = ""; vi.unstubAllGlobals(); });

  it("offers Lobby on the start screen and routes to the lobby", async () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "Play online" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Lobby" }));
    expect(location.hash).toBe("#/online");
  });

  it("deals at once when asked to start", async () => {
    render(<App autoStart />);
    await waitFor(() => expect(screen.queryByRole("region", { name: "New deal" })).toBeNull());
    await waitFor(() => expect(loadSoloData(window.localStorage).handsStarted).toBe(1));
  });

  it("resumes an unfinished hand instead of dealing", async () => {
    let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
    const bid = applyAction(game, { type: "bid", seat: "north", bid: "1clubs" });
    if (!bid.ok) throw new Error(bid.error.message);
    game = bid.state;
    saveSoloData(window.localStorage, { ...loadSoloData(window.localStorage), currentGame: game, currentHandId: "solo-resume" });
    render(<App autoStart />);
    expect(screen.getByRole("list", { name: "Auction calls" }).querySelectorAll("li")).toHaveLength(1);
    await act(async () => { await Promise.resolve(); });
    expect(loadSoloData(window.localStorage).currentHandId).toBe("solo-resume");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("starts the selected mode instead of resuming a hand in another mode", async () => {
    let game = createGameState({ deal: deal(), dealer: "north", vulnerability: "None" });
    const bid = applyAction(game, { type: "bid", seat: "north", bid: "1clubs" });
    if (!bid.ok) throw new Error(bid.error.message);
    game = bid.state;
    saveSoloData(window.localStorage, { ...loadSoloData(window.localStorage), currentGame: game, currentHandId: "old-auction" });
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, gameMode: "minibridge", cast: { ...defaultSoloSetup.cast, partner: "custom" } });

    render(<App autoStart />);

    await waitFor(() => expect(loadSoloData(window.localStorage).currentGame?.mode).toBe("minibridge"));
    expect(loadSoloData(window.localStorage).currentHandId).not.toBe("old-auction");
    expect(loadSoloData(window.localStorage).currentGame?.auction).toHaveLength(0);
  });

  it("deals once, not on every render", async () => {
    const { rerender } = render(<App autoStart />);
    await waitFor(() => expect(loadSoloData(window.localStorage).handsStarted).toBe(1));
    const id = loadSoloData(window.localStorage).currentHandId;
    rerender(<App autoStart />);
    await act(async () => { await Promise.resolve(); });
    expect(loadSoloData(window.localStorage).handsStarted).toBe(1);
    expect(loadSoloData(window.localStorage).currentHandId).toBe(id);
  });
});

describe("Remembered solo setup", () => {
  beforeEach(() => { window.localStorage.clear(); });
  afterEach(cleanup);

  it("opens against bots by default", () => {
    render(<App />);
    expect((screen.getByRole("combobox", { name: "Opponents" }) as HTMLSelectElement).value).toBe("bots");
  });

  it("remembers opponents, seat, bot skill and bidding style", async () => {
    render(<App />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole("combobox", { name: "Your seat" }), "west");
    await user.selectOptions(screen.getByRole("combobox", { name: "Bot skill" }), "expert");
    await user.selectOptions(screen.getByRole("combobox", { name: "Bot bidding style" }), "2/1");
    cleanup();
    render(<App />);
    expect((screen.getByRole("combobox", { name: "Your seat" }) as HTMLSelectElement).value).toBe("west");
    expect((screen.getByRole("combobox", { name: "Bot skill" }) as HTMLSelectElement).value).toBe("expert");
    expect((screen.getByRole("combobox", { name: "Bot bidding style" }) as HTMLSelectElement).value).toBe("2/1");
    await user.selectOptions(screen.getByRole("combobox", { name: "Opponents" }), "manual");
    cleanup();
    render(<App />);
    expect((screen.getByRole("combobox", { name: "Opponents" }) as HTMLSelectElement).value).toBe("manual");
  });

  it("keeps preview values and does not write storage in a preview", () => {
    const stored = new Map<string, string>([["contractplay.soloSetup", JSON.stringify({ opponents: "bots", seat: "west" })]]);
    const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); }, removeItem: (key: string) => { stored.delete(key); } };
    render(<App preview={{ storage, userSeat: "south" }} />);
    expect((screen.getByRole("combobox", { name: "Your seat" }) as HTMLSelectElement).value).toBe("south");
    expect(stored.get("contractplay.soloSetup")).toBe(JSON.stringify({ opponents: "bots", seat: "west" }));
    expect(window.localStorage.getItem("contractplay.soloSetup")).toBeNull();
  });

  it("keeps an unfinished hand from before remembered setups at a manual table", async () => {
    const started = applyAction(createGameState({ deal: deal(), dealer: "north", vulnerability: "None" }), { type: "bid", seat: "north", bid: "1clubs" });
    if (!started.ok) throw new Error(started.error.message);
    saveSoloData(window.localStorage, { ...loadSoloData(window.localStorage), currentGame: started.state, currentHandId: "solo-old" });
    render(<App />);
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem("contractplay.soloSetup")!).opponents).toBe("manual"));
  });
});

describe("Solo hand account sync", () => {
  const account = { playerId: "account-player", displayName: "Owner" };
  /** Stubs fetch: `/api/auth/me` answers with `signedIn`, hand uploads echo the hand back, anything else is offline. */
  function stubAccount(signedIn: typeof account | null) {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/auth/me") return signedIn ? Response.json(signedIn) : new Response(null, { status: 401 });
      if (url.startsWith("/api/account/online-hands/") && init?.method === "PUT") return Response.json({ hands: [JSON.parse(init.body as string).hand] });
      if (url === "/api/account/bot-results" && init?.method === "POST") return Response.json(JSON.parse(init.body as string));
      if (accountFull && url === "/api/account/online-hands" && init?.method !== "POST") return Response.json({ hands: [] });
      if (accountFull && url === "/api/account/bot-results" && init?.method !== "POST") return Response.json({ results: [] });
      if (url === "/api/account/characters" && accountFull) return init?.method === "POST" ? Response.json({ error: "too-many-characters" }, { status: 409 }) : Response.json({ characters: [] });
      throw new TypeError("offline");
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  let accountFull = false;
  const uploads = (fetchMock: ReturnType<typeof stubAccount>) => fetchMock.mock.calls.filter(([url, init]) => url.startsWith("/api/account/online-hands/") && init?.method === "PUT");
  const finishAgainstBots = (extra: object = {}) => {
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east" });
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: gameAfterPlays(51), completedHands: [], ...extra }));
  };
  beforeEach(() => window.localStorage.clear());
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("uploads a hand finished against bots for a signed-in player", async () => {
    const fetchMock = stubAccount(account);
    finishAgainstBots();
    render(<App />);
    // The last card is forced, so it plays itself and the hand ends.
    await waitFor(() => expect(uploads(fetchMock).map(([url]) => url)).toEqual(["/api/account/online-hands/mf3k2x-ab12cd"]), { timeout: 5000 });
    await waitFor(() => expect(loadSoloData(window.localStorage).completedHands[0]?.onlineHistory?.ownerPlayerId).toBe(account.playerId));
  });

  it("counts a hand finished with a named partner towards your results with them, once", async () => {
    stubAccount(null);
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east", cast: { partner: "bea", left: "cora", right: "custom" } });
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: gameAfterPlays(51), completedHands: [] }));
    render(<App />);
    await waitFor(() => expect(loadPartnerResults(window.localStorage)).toHaveLength(1), { timeout: 5000 });
    const finished = loadSoloData(window.localStorage).currentGame!;
    // North declared 1♣, so East and partner West defended and score the other side of North–South's result.
    expect(loadPartnerResults(window.localStorage)[0]).toEqual({ handId: "mf3k2x-ab12cd", partner: "bea", left: "cora", right: "custom",
      score: -finished.score!.score, declared: false, made: false, at: expect.any(Number) });
    cleanup();
    // Opening solo again on the finished hand does not count it twice.
    render(<App />);
    openRecentHands();
    const toggle = await screen.findByText("Your partners");
    expect(toggle.closest("details")!.open).toBe(false);
    fireEvent.click(toggle);
    const partners = screen.getByRole("list", { name: "Your partners" });
    expect(partners.textContent).toContain("Bold Bea");
    expect(partners.textContent).toContain("1 hand together");
    expect(loadPartnerResults(window.localStorage)).toHaveLength(1);
  });

  it("does not count a deal played again towards your results with named bots", async () => {
    stubAccount(null);
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east", cast: { partner: "bea", left: "cora", right: "custom" } });
    const game = gameAfterPlays(51);
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: game, completedHands: [],
      currentRecord: { event: "Previous attempts", scoring: "MP", dealer: game.dealer, vulnerability: game.vulnerability, deal: game.initialDeal, field: [] } }));
    render(<App />);
    await waitFor(() => expect(loadSoloData(window.localStorage).currentGame?.phase).toBe("complete"), { timeout: 5000 });
    await screen.findByRole("region", { name: "Hand result" });
    expect(loadPartnerResults(window.localStorage)).toEqual([]);
  });

  it("sends a signed-in player's result with named bots to the account", async () => {
    const fetchMock = stubAccount(account);
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east", cast: { partner: "bea", left: "cora", right: "custom" } });
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: gameAfterPlays(51), completedHands: [] }));
    render(<App />);
    await waitFor(() => expect(loadPartnerResults(window.localStorage)[0]?.owner).toBe(account.playerId), { timeout: 5000 });
    const sent = fetchMock.mock.calls.filter(([url]) => url === "/api/account/bot-results").map(([, init]) => JSON.parse(init!.body as string));
    expect(sent).toEqual([{ results: [expect.objectContaining({ handId: "mf3k2x-ab12cd", partner: "bea", left: "cora" })] }]);
    expect(sent[0].results[0].owner).toBeUndefined();
  });

  it("names an own character at its seat", async () => {
    stubAccount(null);
    const gina = { id: "own-abc123", name: "Gentle Gina", blurb: "Never doubles.", skill: "advanced", traits: { ...TRAIT_PRESETS.normal, doubles: "cautious" }, updatedAt: 5 };
    window.localStorage.setItem("contractplay.ownCharacters", JSON.stringify([gina]));
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east", cast: { partner: gina.id, left: "custom", right: "custom" } });
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: gameAfterPlays(40), completedHands: [] }));
    render(<App />);
    await waitFor(() => expect(document.querySelector(".seat-west .online-seat-name")?.textContent).toBe("Gentle Gina"));
  });

  it("doesn't seat another account's character on a shared device", async () => {
    stubAccount(null);
    const theirs = { id: "own-abc123", name: "Their Gina", blurb: "", skill: "advanced", traits: TRAIT_PRESETS.normal, updatedAt: 5, owner: "someone-else" };
    window.localStorage.setItem("contractplay.ownCharacters", JSON.stringify([theirs]));
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east", cast: { partner: theirs.id, left: "custom", right: "custom" } });
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: gameAfterPlays(40), completedHands: [] }));
    render(<App />);
    await waitFor(() => expect(document.querySelector(".seat-west")).not.toBeNull());
    expect(document.querySelector(".seat-west .online-seat-name")).toBeNull();
    expect(document.body.textContent).not.toContain("Their Gina");
  });

  it("says when the account can't take more characters", async () => {
    accountFull = true;
    try {
      stubAccount(account);
      window.localStorage.setItem("contractplay.ownCharacters", JSON.stringify([{ id: "own-abc123", name: "Gina", blurb: "", skill: "advanced", traits: TRAIT_PRESETS.normal, updatedAt: 5 }]));
      storeCurrentGame(gameAfterPlays(4));
      // A result alone opens Recent hands, with no finished hands to sync.
      window.localStorage.setItem("contractplay.partnerResults", JSON.stringify([{ handId: "h1", partner: "bea", left: "custom", right: "custom", score: 0, declared: false, made: false }]));
      render(<App />);
      openRecentHands();
      expect(await screen.findByText(/Your account already holds 24 characters/)).toBeTruthy();
    } finally { accountFull = false; }
  });

  it("counts a hand against named opponents even with a custom partner", async () => {
    stubAccount(null);
    saveSoloSetup(window.localStorage, { ...defaultSoloSetup, seat: "east", cast: { partner: "custom", left: "dex", right: "custom" } });
    window.localStorage.setItem("contractplay.solo", JSON.stringify({ version: 1, currentHandId: "mf3k2x-ab12cd", currentGame: gameAfterPlays(51), completedHands: [] }));
    render(<App />);
    await waitFor(() => expect(loadPartnerResults(window.localStorage)).toHaveLength(1), { timeout: 5000 });
    openRecentHands();
    const toggle = await screen.findByText("Your opponents");
    expect(toggle.closest("details")!.open).toBe(false);
    fireEvent.click(toggle);
    expect(screen.getByRole("list", { name: "Your opponents" }).textContent).toContain("Daring Dex1 hand against");
    expect(screen.queryByText("Your partners")).toBeNull();
  });

  it("keeps finished solo hands local for guests", async () => {
    const fetchMock = stubAccount(null);
    finishAgainstBots();
    render(<App />);
    await waitFor(() => expect(loadSoloData(window.localStorage).completedHands).toHaveLength(1), { timeout: 5000 });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === "/api/auth/me")).toBe(true));
    expect(uploads(fetchMock)).toEqual([]);
    expect(loadSoloData(window.localStorage).completedHands[0]?.onlineHistory).toBeUndefined();
  });

  it("does not upload a hand played from an imported file", async () => {
    const fetchMock = stubAccount(account);
    finishAgainstBots({ currentPbnMetadata: { tags: [{ name: "Event", value: "Club" }] } });
    render(<App />);
    await waitFor(() => expect(loadSoloData(window.localStorage).completedHands).toHaveLength(1), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(uploads(fetchMock)).toEqual([]);
  });
});
