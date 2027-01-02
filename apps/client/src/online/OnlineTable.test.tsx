// @vitest-environment jsdom
import * as ben from "../benBots.js";
import { Profiler } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { explainBid, highCardPoints, seededRandom } from "@contractplay/bots";
import { applyAction, claimSeatFor, createDeck, createGameState, deal, legalCards, TRAIT_PRESETS, type GameAction, type GameState, type HandRecord, type Rank, type Seat, shuffle, type Suit } from "@contractplay/core";
import { loadSoloData, saveSoloData, type StorageLike } from "@contractplay/persistence";
import type { ClientMessage, PublicGame, RefusalReason, SeatInfo, TableView } from "@contractplay/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConnectionStatus, connectTable } from "./connection.js";
import { cardLabel } from "../table/labels.js";
import { saveIdentity } from "./identity.js";
import { handName } from "../handNames.js";
import { OnlineTable } from "./OnlineTable.js";
import { loadPartnerResults } from "../partnerResults.js";

vi.mock("../feedback/screenshot.js", () => ({ captureTableScreenshot: async () => undefined }));

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

type ConnectInput = Parameters<typeof connectTable>[0];

/** A stand-in for `connectTable`: the test pushes views, refusals, and status, and reads what was sent. */
function fakeService() {
  const sent: ClientMessage[] = [];
  const close = vi.fn();
  let input: ConnectInput | undefined;
  const connect = vi.fn((given: ConnectInput) => {
    input = given;
    return { send: (message: Exclude<ClientMessage, { type: "hello" }>) => void sent.push(message), close };
  });
  const handlers = () => {
    if (!input) throw new Error("not connected");
    return input;
  };
  return {
    connect: connect as unknown as typeof connectTable, connectMock: connect, sent, close,
    push: (view: TableView) => act(() => handlers().onView(view)),
    refuse: (reason: RefusalReason, view: TableView) => act(() => { handlers().onRefused(reason); handlers().onView(view); }),
    status: (status: ConnectionStatus) => act(() => handlers().onStatus(status))
  };
}

const empty: SeatInfo = { kind: "empty" };
const bot: SeatInfo = { kind: "bot", skill: "advanced" };
const human = (name: string, extra: { away?: boolean; standIn?: "intermediate" } = {}): SeatInfo => ({ kind: "human", name, away: extra.away ?? false, ...(extra.standIn ? { standIn: extra.standIn } : {}) });

function tableView(overrides: Partial<TableView> = {}): TableView {
  return {
    id: "ABC234", name: "Friday club", style: "SAYC", scoring: "duplicate", listed: true, revision: 3, handNumber: 0,
    totals: { ns: 0, ew: 0 }, canDeal: false, handInProgress: false,
    seats: { north: empty, east: empty, south: empty, west: empty },
    ...overrides
  };
}

/** The game as `viewer` would receive it: every hand but the visible ones is an empty array. */
function publicGame(game: GameState, visible: readonly Seat[]): PublicGame {
  const hands = { north: [], east: [], south: [], west: [], ...Object.fromEntries(visible.map((seat) => [seat, game.hands[seat]])) };
  return {
    phase: game.phase, dealer: game.dealer, vulnerability: game.vulnerability, currentActor: game.currentActor, auction: game.auction,
    ...(game.contract ? { contract: game.contract } : {}), hands, currentTrick: game.currentTrick, completedTricks: game.completedTricks,
    ...(game.score ? { score: game.score } : {}), ...(game.claim ? { claim: game.claim } : {}), trickLeader: game.trickLeader
  };
}

function apply(game: GameState, ...actions: GameAction[]): GameState {
  return actions.reduce((state, action) => {
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(result.error.message);
    return result.state;
  }, game);
}

const newGame = () => createGameState({ deal: deal(createDeck()), dealer: "north", vulnerability: "None" });
/** 1NT by North, all pass: North declares and South is dummy; East is on lead. */
const oneNoTrump = () => apply(newGame(), { type: "bid", seat: "north", bid: "1notrump" }, { type: "bid", seat: "east", bid: "pass" }, { type: "bid", seat: "south", bid: "pass" }, { type: "bid", seat: "west", bid: "pass" });
function playOne(game: GameState): GameState {
  const seat = game.currentActor;
  const card = legalCards(game.hands[seat], game.currentTrick[0]?.card.suit)[0]!;
  return apply(game, { type: "play", seat, card });
}
function playCards(game: GameState, count: number): GameState {
  let state = game;
  for (let i = 0; i < count; i += 1) state = playOne(state);
  return state;
}

const seatedNorth = { north: human("Bob"), east: bot, south: bot, west: bot };
const GINA = { id: "own-gentlegina", name: "Gentle Gina", blurb: "Patient and sound", skill: "advanced" as const, traits: TRAIT_PRESETS.conservative, updatedAt: 1 };

/** What the screen showed at one commit, read in the commit itself, before passive effects run. */
type Frame = { trickCards: number; enabledCards: number; result: boolean; table: boolean };
function frameNow(): Frame {
  return {
    trickCards: document.querySelectorAll('[aria-label="Current trick"] [role="img"]').length,
    enabledCards: [...document.querySelectorAll("button")].filter((b) => b.getAttribute("aria-label")?.startsWith("Play ") && !b.disabled).length,
    result: document.querySelector('[aria-label="Hand result"]') !== null,
    table: document.querySelector('[aria-label^="Bridge table"]') !== null
  };
}

function setup(options: { checkBen?: () => Promise<boolean>; named?: boolean; storage?: StorageLike; account?: { playerId: string; displayName: string } } = {}) {
  const storage = options.storage ?? memoryStorage();
  if (options.named !== false) saveIdentity(storage, "Bob");
  const service = fakeService();
  const onLeave = vi.fn();
  const frames: Frame[] = [];
  const utils = render(<Profiler id="table" onRender={() => frames.push(frameNow())}>
    <OnlineTable account={options.account ?? null} baseUrl="https://x.test" tableId="ABC234" storage={storage} onLeave={onLeave} connect={service.connect} {...(options.checkBen ? { checkBen: options.checkBen } : {})} />
  </Profiler>);
  if (options.named !== false) service.status("open");
  return { ...service, storage, onLeave, frames, unmount: utils.unmount };
}

/** Plays from `game` until just before the fourth card of a trick that North or South wins, so declarer leads next. */
function beforeTrickWonByNorthSouth(game: GameState): GameState {
  let state = game;
  for (;;) {
    while (state.currentTrick.length < 3) state = playOne(state);
    const next = playOne(state);
    if (next.currentActor === "north" || next.currentActor === "south") return state;
    state = next;
  }
}

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("OnlineTable seating", () => {
  it("opens the feedback form with the current online table context", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = newGame();
    service.push(tableView({ yourSeat: "north", seats: seatedNorth, game: publicGame(game, ["north"]), handInProgress: true }));
    await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
    await user.click(within(screen.getByRole("group", { name: "Game menu", hidden: true }))
      .getByRole("button", { name: "Feedback", hidden: true }));
    expect(await screen.findByRole("dialog", { name: "Send feedback" })).toBeTruthy();
    expect(screen.getByText(/shares your message, screenshot and available game details/i)).toBeTruthy();
  });

  it("shows a session's released board and waiting state", () => {
    const service = setup();
    const game = newGame();
    service.push(tableView({ yourSeat: "north", seats: seatedNorth, game: publicGame(game, ["north"]), handInProgress: true,
      session: { board: 2, position: 2, boardCount: 8, scoring: "matchpoints", completedBoards: 1, complete: false, waitingForTables: true, rank: 1, tableCount: 2,
        matchpoints: { points: 2, top: 2, percentage: 100 }, crossImps: 5 } }));
    expect(screen.getByText(/Board 2 complete · waiting for other tables · Place 1 of 2 · 100\.0% matchpoints/)).toBeTruthy();
  });

  it("shows four Sit here buttons to an unseated viewer and sends sit", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView());
    expect(screen.getAllByRole("button", { name: "Sit here" })).toHaveLength(4);
    await user.click(within(screen.getByRole("group", { name: "East seat" })).getByRole("button", { name: "Sit here" }));
    expect(service.sent).toEqual([{ type: "sit", seat: "east" }]);
  });

  it("lets a seated player review and approve a pending limit change", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView({ yourSeat: "north", host: "east", seats: { ...seatedNorth, east: human("Alice") },
      scoring: "rubber", rubber: { hands: [], lastDealer: "north", maxHands: 12 },
      limitVote: { id: 8, maxHands: null, approved: 1, required: 2, voted: false } }));
    await user.click(screen.getByRole("button", { name: "Review hand limit proposal" }));
    const dialog = screen.getByRole("dialog", { name: "Settings" });
    expect(dialog.textContent).toContain("from 12 to Unlimited");
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));
    expect(service.sent).toEqual([{ type: "answerRubberLimit", id: 8, approve: true }]);
  });

  it("lets a seated player who is not the host propose a limit change", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView({ yourSeat: "north", host: "east", seats: { ...seatedNorth, east: human("Alice") },
      scoring: "rubber", rubber: { hands: [], lastDealer: "north" }, handNumber: 1, revision: 7 }));
    await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
    await user.click(within(screen.getByRole("group", { name: "Game menu", hidden: true })).getByRole("button", { name: "Settings", hidden: true }));
    const dialog = screen.getByRole("dialog", { name: "Settings" });
    await user.selectOptions(within(dialog).getByLabelText("Maximum hands per rubber"), "8");
    await user.click(within(dialog).getByRole("button", { name: "Propose limit" }));
    expect(service.sent).toEqual([{ type: "setRubberLimit", maxHands: 8, handNumber: 1, revision: 7 }]);
  });

  it("offers the shared Settings panel from the seating screen", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView({ yourSeat: "north", seats: seatedNorth, scoring: "rubber", rubber: { hands: [], maxHands: 12 } }));
    await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
    await user.click(within(screen.getByRole("group", { name: "Game menu", hidden: true })).getByRole("button", { name: "Settings", hidden: true }));
    expect(screen.getByText(/Maximum hands per rubber/).textContent).toContain("12");
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByLabelText("Replay deals")).toBeNull();
  });

  it("lets a seated viewer add a bot with the chosen skill", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView({ yourSeat: "north", host: "north", seats: { north: human("Bob"), east: empty, south: empty, west: empty } }));
    expect(screen.queryAllByRole("button", { name: "Sit here" })).toHaveLength(0);
    expect(screen.getAllByRole("button", { name: "Add bot" })).toHaveLength(3);
    const west = within(screen.getByRole("group", { name: "West seat" }));
    await user.selectOptions(west.getByLabelText("Bot"), "expert");
    await user.click(west.getByRole("button", { name: "Add bot" }));
    const east = within(screen.getByRole("group", { name: "East seat" }));
    await user.selectOptions(east.getByLabelText("Bot"), "bea");
    await user.click(east.getByRole("button", { name: "Add bot" }));
    expect(service.sent).toEqual([{ type: "setBot", seat: "west", skill: "expert" }, { type: "setBot", seat: "east", skill: "advanced", character: "bea" }]);
  });

  it("offers BEN for a seat where the site has it, but not in MiniBridge", async () => {
    const user = userEvent.setup();
    const service = setup({ checkBen: async () => true });
    const seats = { north: human("Bob"), east: empty, south: empty, west: empty };
    service.push(tableView({ yourSeat: "north", host: "north", seats }));
    const south = within(screen.getByRole("group", { name: "South seat" }));
    await user.selectOptions(south.getByLabelText("Bot"), await south.findByRole("option", { name: "BEN (beta)" }));
    await user.click(south.getByRole("button", { name: "Add bot" }));
    expect(service.sent).toEqual([{ type: "setBot", seat: "south", skill: "expert", ben: true }]);
    service.push(tableView({ revision: 4, yourSeat: "north", host: "north", seats: { ...seats, south: { kind: "bot", skill: "expert", ben: true } } }));
    expect(south.getByText("BEN · Neural network (beta)")).toBeTruthy();
    expect((south.getByLabelText("Bot") as HTMLSelectElement).value).toBe("ben");
    expect(screen.getByText(/BEN suggests bids and cards/)).toBeTruthy();
    service.push(tableView({ revision: 5, mode: "minibridge", yourSeat: "north", host: "north", seats }));
    expect(within(screen.getByRole("group", { name: "West seat" })).queryByRole("option", { name: "BEN (beta)" })).toBeNull();
  });

  it("doesn't offer BEN where the site hasn't it, but shows one already seated", async () => {
    const service = setup({ checkBen: async () => false });
    service.push(tableView({ yourSeat: "north", host: "north", seats: { north: human("Bob"), east: { kind: "bot", skill: "expert", ben: true }, south: empty, west: empty } }));
    await act(async () => {});
    expect(screen.getAllByRole("option", { name: "BEN (beta)" })).toHaveLength(1);
    expect((within(screen.getByRole("group", { name: "East seat" })).getByLabelText("Bot") as HTMLSelectElement).value).toBe("ben");
  });

  it("names a named bot at its seat and lets it be swapped for another or for a table bot", async () => {
    const user = userEvent.setup();
    const service = setup();
    const bea = { kind: "bot" as const, skill: "advanced" as const, character: "bea" };
    service.push(tableView({ yourSeat: "north", host: "north", seats: { north: human("Bob"), east: bea, south: bot, west: bot } }));
    const east = within(screen.getByRole("group", { name: "East seat" }));
    expect(east.getByText("Bold Bea · Advanced · Aggressive", { selector: "strong" })).toBeTruthy();
    expect((east.getByLabelText("Bot") as HTMLSelectElement).value).toBe("bea");
    await user.selectOptions(east.getByLabelText("Bot"), "cora");
    await user.selectOptions(east.getByLabelText("Bot"), "expert");
    expect(service.sent).toEqual([{ type: "setBot", seat: "east", skill: "intermediate", character: "cora" }, { type: "setBot", seat: "east", skill: "expert" }]);
  });

  it("offers Remove bot, a skill change, Leave seat, and Free seat as allowed", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView({ yourSeat: "north", seats: { north: human("Bob"), east: bot, south: human("Ann", { away: true }), west: human("Cy") } }));
    const east = within(screen.getByRole("group", { name: "East seat" }));
    await user.click(east.getByRole("button", { name: "Remove bot" }));
    await user.selectOptions(east.getByLabelText("Bot"), "beginner");
    await user.click(within(screen.getByRole("group", { name: "South seat" })).getByRole("button", { name: "Free seat" }));
    expect(within(screen.getByRole("group", { name: "West seat" })).queryByRole("button", { name: "Free seat" })).toBeNull();
    await user.click(within(screen.getByRole("group", { name: "North seat" })).getByRole("button", { name: "Leave seat" }));
    expect(service.sent).toEqual([
      { type: "clearSeat", seat: "east" }, { type: "setBot", seat: "east", skill: "beginner" },
      { type: "clearSeat", seat: "south" }, { type: "leave" }
    ]);
  });

  it("lets the host free a present player's seat", () => {
    const service = setup();
    service.push(tableView({ yourSeat: "north", host: "north", seats: { north: human("Bob"), east: human("Ann"), south: empty, west: empty } }));
    expect(within(screen.getByRole("group", { name: "East seat" })).getByRole("button", { name: "Free seat" })).toBeTruthy();
  });

  it("lets only the host rename the table", async () => {
    const user = userEvent.setup();
    const service = setup();
    const seated = { north: human("Bob"), east: human("Ann"), south: empty, west: empty };
    service.push(tableView({ yourSeat: "east", host: "north", seats: seated }));
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    service.push(tableView({ yourSeat: "north", host: "north", seats: seated }));
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(service.sent).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Rename" }));
    const input = screen.getByLabelText("Table name");
    await user.clear(input);
    expect((screen.getByRole("button", { name: "Save name" }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(input, "  Friday game ");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(service.sent).toEqual([{ type: "rename", name: "Friday game" }]);
    expect(screen.queryByLabelText("Table name")).toBeNull();
  });

  it("enables Deal only when the view allows it and sends deal", async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    const service = setup({ storage });
    service.push(tableView({ yourSeat: "north", seats: seatedNorth }));
    expect((screen.getByRole("button", { name: "Deal" }) as HTMLButtonElement).disabled).toBe(true);
    service.push(tableView({ yourSeat: "north", seats: seatedNorth, canDeal: true }));
    await user.click(screen.getByRole("button", { name: "Deal" }));
    expect(service.sent).toEqual([{ type: "deal" }]);
  });

  it("always shows the running totals", () => {
    const service = setup();
    service.push(tableView({ totals: { ns: 420, ew: 50 } }));
    expect(screen.getByText("NS 420 · EW 50")).toBeTruthy();
  });

  it("groups the running score with the contract and trick count in the top-right status corner during a hand", () => {
    const service = setup();
    service.push(tableView({ yourSeat: "north", seats: seatedNorth, handNumber: 1, handInProgress: true, totals: { ns: 420, ew: 50 }, game: publicGame(oneNoTrump(), ["north", "south"]) }));
    const score = screen.getByRole("group", { name: "Score NS 420 · EW 50" });
    expect(score.textContent).toBe("42050");
    expect(score.closest(".table-status")!.querySelector(".trick-count")).toBeTruthy();
    expect(score.closest(".table-tools")).toBeNull();
    expect(screen.getByRole("group", { name: "NS 0 · EW 0 tricks" })).toBeTruthy();
    expect(document.querySelector(".table-status")!.textContent).not.toMatch(/score/i);
  });

  it("copies the table link", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const service = setup();
    service.push(tableView());
    await user.click(screen.getByRole("button", { name: "Copy table link" }));
    expect(writeText).toHaveBeenCalledWith(`${location.origin}${location.pathname}#/table/ABC234`);
    expect(await screen.findByText("Link copied.")).toBeTruthy();
  });

  it("shows the waiting text, seats, and totals to an unseated viewer during a hand, and no cards", () => {
    const service = setup();
    service.push(tableView({ handInProgress: true, handNumber: 1, totals: { ns: 0, ew: 110 }, seats: { north: human("Ann"), east: bot, south: bot, west: bot } }));
    expect(screen.getByText("A hand is in progress. You can take a seat when it ends.")).toBeTruthy();
    expect(screen.getByRole("group", { name: "North seat" }).textContent).toContain("Ann");
    expect(screen.getByText("NS 0 · EW 110")).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: "Sit here" })).toHaveLength(0);
    expect(screen.queryByRole("region", { name: "Current trick" })).toBeNull();
    expect(screen.queryAllByRole("img", { name: / of (spades|hearts|diamonds|clubs)$/ })).toHaveLength(0);
  });

  it("shows another player's hints independently and publishes only the local toggle", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = publicGame(newGame(), ["north"]);
    const seats = { ...seatedNorth, east: { ...human("Alice"), hints: true as const } };
    const active = tableView({ handInProgress: true, handNumber: 1, yourSeat: "north", seats, game });
    service.push(active);
    expect(screen.getByLabelText("Hints active").closest(".seat-east")).toBeTruthy();
    expect(service.sent).toEqual([]);
    const toggle = screen.getByRole("switch", { name: "Hints" });
    await user.click(toggle);
    expect(screen.getAllByLabelText("Hints active")).toHaveLength(2);
    await user.click(toggle);
    expect(screen.getByLabelText("Hints active").closest(".seat-east")).toBeTruthy();
    service.push({ ...active, seats: { ...seats, east: human("Alice") } });
    expect(screen.queryByLabelText("Hints active")).toBeNull();
    expect(service.sent).toEqual([{ type: "setHints", enabled: true }, { type: "setHints", enabled: false }]);
  });

  it("shows the rubber hand number independently of the table deal count", () => {
    const service = setup();
    const points = { NS: 0, EW: 0 };
    const earlier = { handId: "hand-6", above: points, below: points };
    service.push(tableView({ scoring: "rubber", handInProgress: true, handNumber: 8, yourSeat: "north", seats: seatedNorth,
      game: publicGame(newGame(), ["north"]), rubber: { activeHandId: "hand-8", maxHands: 12,
        hands: [earlier, { ...earlier, handId: "hand-7", invalidated: true }] } }));
    expect(screen.getByText("Hand 2 of 12")).toBeTruthy();
  });

  it("explains calls with hints off, and shows points and a suggested call when hints are enabled", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = newGame();
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: seatedNorth, game: publicGame(game, ["north"]) }));

    const toggle = screen.getByRole("switch", { name: "Hints" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(document.querySelector(".hinted-bid, .hand-points, .call-meaning")).toBeNull();
    const openingCall = apply(game, { type: "bid", seat: "north", bid: "1clubs" });
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: seatedNorth, game: publicGame(openingCall, ["north"]) }));
    // Call meanings are available with Hints off.
    await user.click(screen.getByRole("button", { name: "Explain North's 1 clubs" }));
    expect(document.querySelector(".call-meaning")?.textContent).toContain("Opening bid");
    await user.click(screen.getByRole("button", { name: "Explain North's 1 clubs" }));
    expect(document.querySelector(".call-meaning")).toBeNull();
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: { ...seatedNorth, east: human("Alice") }, game: publicGame(game, ["north"]) }));
    await user.click(toggle);
    expect(screen.getByLabelText("Hints active").closest(".seat-north")).toBeTruthy();

    await screen.findByText(/Suggested:/);
    expect(document.querySelectorAll(".hinted-bid")).toHaveLength(1);
    expect(screen.getByLabelText(/high-card points/)).toBeTruthy();
    const afterCall = apply(game, { type: "bid", seat: "north", bid: "1clubs" });
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "north", seats: seatedNorth, game: publicGame(afterCall, ["north"]) }));
    const explainedCall = screen.getByRole("button", { name: "Explain North's 1 clubs" });
    await user.click(explainedCall);
    expect(document.querySelector(".call-meaning")?.textContent).toContain("Opening bid");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(service.storage.getItem("contractplay.hints")).toBe("off");
    await user.click(toggle);
    expect(service.storage.getItem("contractplay.hints")).toBe("on");
    service.unmount();
    const reloaded = setup({ storage: service.storage });
    reloaded.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "north", seats: seatedNorth, game: publicGame(afterCall, ["north"]) }));
    expect(reloaded.sent).toContainEqual({ type: "setHints", enabled: true });
    expect(screen.getByRole("switch", { name: "Hints" }).getAttribute("aria-checked")).toBe("true");
    reloaded.unmount();
  });

  it.each([
    ["an Expert bot", { kind: "bot", skill: "expert" } as SeatInfo, "5♠", /key card/i],
    ["an Advanced bot", bot, "5♦", /ace/i],
    ["a person", human("Alice"), "5♦", /ace/i]
  ])("answers partner's 4NT in hints the way %s would read it", async (_name, partner, answer, meaning) => {
    const user = userEvent.setup();
    const service = setup();
    const suitCards = (suit: Suit, ranks: string) => [...ranks].map((rank) => ({ suit, rank: rank as Rank }));
    const start = newGame();
    const mine = [...suitCards("spades", "KQ84"), ...suitCards("hearts", "A2"), ...suitCards("diamonds", "KQJ65"), ...suitCards("clubs", "J4")];
    const game = apply({ ...start, hands: { ...start.hands, north: mine } }, ...(["1diamonds", "pass", "1spades", "pass", "3spades", "pass", "4notrump", "pass"] as const)
      .map((bid, index): GameAction => ({ type: "bid", seat: (["north", "east", "south", "west"] as const)[index % 4]!, bid })));
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: { ...seatedNorth, south: partner }, game: publicGame(game, ["north"]) }));
    await user.click(screen.getByRole("switch", { name: "Hints" }));
    const hint = (await screen.findByText(/Suggested:/)).closest("p");
    expect(hint?.textContent).toContain(`Suggested: ${answer}`);
    expect(hint?.textContent).toMatch(meaning);
    // The explanation of the call once made says the same.
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "north", seats: { ...seatedNorth, south: partner },
      game: publicGame(apply(game, { type: "bid", seat: "north", bid: "5spades" }), ["north"]) }));
    await user.click(screen.getByRole("button", { name: "Explain North's 5 spades" }));
    expect(/key card/i.test(document.querySelector(".call-meaning")?.textContent ?? "")).toBe(answer === "5♠");
  });

  it("asks BEN for a private opening lead when an opponent is BEN", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = apply(createGameState({ deal: deal(createDeck()), dealer: "west", vulnerability: "None" }),
      { type: "bid", seat: "west", bid: "1notrump" },
      { type: "bid", seat: "north", bid: "pass" },
      { type: "bid", seat: "east", bid: "pass" },
      { type: "bid", seat: "south", bid: "pass" });
    const card = game.hands.north[0]!;
    const ask = vi.spyOn(ben, "askBen").mockResolvedValue({ card: card.suit[0]!.toUpperCase() + card.rank });
    try {
      service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north",
        seats: { ...seatedNorth, east: { kind: "bot", skill: "expert", ben: true } }, game: publicGame(game, ["north"]) }));
      await user.click(screen.getByRole("switch", { name: "Hints" }));
      await waitFor(() => expect(document.querySelector(".hint-controls")?.textContent).toContain("Recommended by BEN"));
      expect(ask.mock.calls[0]?.[0].endpoint).toBe("lead");
      expect(document.querySelectorAll(".hinted-card")).toHaveLength(1);
    } finally {
      ask.mockRestore();
    }
  });

  it("highlights a suggested legal card on the seated player's lead", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = apply(createGameState({ deal: deal(createDeck()), dealer: "west", vulnerability: "None" }),
      { type: "bid", seat: "west", bid: "1notrump" },
      { type: "bid", seat: "north", bid: "pass" },
      { type: "bid", seat: "east", bid: "pass" },
      { type: "bid", seat: "south", bid: "pass" });
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: seatedNorth, game: publicGame(game, ["north"]) }));
    await user.click(screen.getByRole("switch", { name: "Hints" }));

    await waitFor(() => expect(document.querySelectorAll(".hinted-card")).toHaveLength(1));
    const suggested = document.querySelector(".hinted-card");
    expect(suggested?.getAttribute("aria-label")).toMatch(/^Play /);
    expect(document.querySelector(".hint-controls [role=status]")?.textContent).toBeTruthy();
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "north", seats: seatedNorth, game: publicGame(playOne(game), ["north"]) }));
    expect(screen.getByRole("switch", { name: "Hints" }).getAttribute("aria-checked")).toBe("false");
    expect(document.querySelector(".hinted-card")).toBeNull();
  });
});

describe("your own characters", () => {
  it("offers them for a bot seat and seats one", async () => {
    const user = userEvent.setup();
    const storage = memoryStorage();
    storage.setItem("contractplay.ownCharacters", JSON.stringify([GINA]));
    const service = setup({ storage });
    service.push(tableView({ yourSeat: "north", seats: { north: human("Bob"), east: bot, south: bot, west: empty } }));
    const west = within(screen.getByRole("group", { name: "West seat" }));
    await user.selectOptions(west.getByLabelText("Bot"), GINA.id);
    await user.click(west.getByRole("button", { name: "Add bot" }));
    expect(service.sent).toEqual([{ type: "setBot", seat: "west", skill: "advanced",
      custom: { id: GINA.id, name: "Gentle Gina", skill: "advanced", traits: GINA.traits } }]);
  });

  it("shows another player's character by name and dials", () => {
    const service = setup();
    const custom: SeatInfo = { kind: "bot", skill: "advanced", custom: { name: "Odd Otto", traits: { ...TRAIT_PRESETS.normal, preempts: "bold" } } };
    service.push(tableView({ yourSeat: "north", seats: { north: human("Bob"), east: bot, south: bot, west: custom } }));
    const west = within(screen.getByRole("group", { name: "West seat" }));
    expect(west.getByText("Odd Otto · Advanced · Player's character", { selector: "strong" })).toBeTruthy();
    expect(west.getByText("Preempts: Wild")).toBeTruthy();
    const picker = west.getByLabelText("Bot") as HTMLSelectElement;
    expect(picker.value).toBe("seated");
    expect(picker.selectedOptions[0]?.textContent).toBe("Odd Otto");
  });

  it("records a finished hand with your character under its name", () => {
    const storage = memoryStorage();
    storage.setItem("contractplay.ownCharacters", JSON.stringify([GINA]));
    const service = setup({ storage });
    const finished = playCards(oneNoTrump(), 52);
    const view = tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: {
      north: human("Bob"), east: { kind: "bot", skill: "advanced", character: "bea" },
      south: { kind: "bot", skill: "advanced", custom: { id: GINA.id, name: GINA.name, traits: GINA.traits } }, west: bot
    }, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal });
    service.push(view);
    expect(loadPartnerResults(storage)).toEqual([expect.objectContaining({ handId: "online-ABC234-1", partner: GINA.id, online: true, names: { [GINA.id]: GINA.name } })]);
  });

  it("waits for account character sync before recording a finished hand", async () => {
    let finishCharacterSync!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn((url: string) => url === "/api/account/characters"
      ? new Promise<Response>((resolve) => { finishCharacterSync = resolve; })
      : Promise.resolve(Response.json(url === "/api/account/bot-results" ? { results: [] } : { hands: [] }))));
    try {
      const service = setup({ account: { playerId: "account-owner", displayName: "Bob" } });
      const finished = playCards(oneNoTrump(), 52);
      service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: {
        north: human("Bob"), east: { kind: "bot", skill: "advanced", character: "bea" },
        south: { kind: "bot", skill: "advanced", custom: { id: GINA.id, name: GINA.name, traits: GINA.traits } }, west: bot
      }, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
      await waitFor(() => expect(finishCharacterSync).toBeTypeOf("function"));
      expect(loadPartnerResults(service.storage)).toEqual([]);
      await act(async () => { finishCharacterSync(Response.json({ characters: [GINA] })); });
      await waitFor(() => expect(loadPartnerResults(service.storage)).toEqual([expect.objectContaining({
        handId: "online-ABC234-1", partner: GINA.id, online: true, names: { [GINA.id]: GINA.name }
      })]));
    } finally { vi.unstubAllGlobals(); }
  });
});

/** Picks a call in the bidding box and confirms it, as Confirm each call (on by default) asks. */
async function makeCall(user: { click(element: Element): Promise<void> }, name: string) {
  await user.click(screen.getByRole("button", { name }));
  await user.click(screen.getByRole("button", { name: /^Confirm / }));
}

describe("OnlineTable play", () => {
  const inHand = (game: GameState, visible: readonly Seat[], overrides: Partial<TableView> = {}) =>
    tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: seatedNorth, game: publicGame(game, visible), ...overrides });

  it("sends a call with the view's hand number and revision and disables the picker until the next view", async () => {
    const user = userEvent.setup();
    const service = setup();
    const view = inHand(newGame(), ["north"]);
    service.push(view);
    await makeCall(user, "1 spades");
    expect(service.sent).toEqual([{ type: "act", handNumber: 1, revision: 12, action: { type: "bid", seat: "north", bid: "1spades" } }]);
    expect((screen.getByRole("button", { name: "1 spades" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "1 spades" }));
    expect(service.sent).toHaveLength(1);
    // A view with the same revision (a presence change) still ends the wait.
    service.push(view);
    expect((screen.getByRole("button", { name: "1 spades" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it.each(["advanced", "expert"] as const)("uses the same Stayman agreement in preview and history with %s South", async skill => {
    const user = userEvent.setup();
    const service = setup();
    let game = newGame();
    for (const bid of ["pass", "pass", "2notrump", "pass"] as const)
      game = apply(game, { type: "bid", seat: game.currentActor, bid });
    const seats = { ...seatedNorth, south: { kind: "bot" as const, skill } };
    service.push(inHand(game, ["north"], { seats }));
    await user.click(screen.getByRole("button", { name: "3 clubs" }));
    const preview = document.querySelector(".call-preview [role=status]")?.textContent;
    expect(preview).toContain("Stayman");
    expect(preview?.includes("Puppet")).toBe(skill === "expert");
    game = apply(game, { type: "bid", seat: "north", bid: "3clubs" });
    service.push(inHand(game, ["north"], { seats, revision: 13 }));
    await user.click(screen.getByRole("button", { name: "Explain North's 3 clubs" }));
    expect(document.querySelector(".call-meaning")?.textContent).toContain(preview);
  });

  it("shows what a picked call means and sends it only once confirmed", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(inHand(newGame(), ["north"]));
    await user.click(screen.getByRole("button", { name: "1 notrump" }));
    expect(service.sent).toEqual([]);
    expect(document.querySelector(".call-preview [role=status]")?.textContent).toContain(explainBid([{ seat: "north", bid: "1notrump" }], 0, "SAYC", "expert"));
    await user.click(screen.getByRole("button", { name: "Confirm 1NT" }));
    expect(service.sent).toEqual([{ type: "act", handNumber: 1, revision: 12, action: { type: "bid", seat: "north", bid: "1notrump" } }]);
  });

  it("switches to one-tap bidding in Settings and remembers it", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(inHand(newGame(), ["north"]));
    await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
    await user.click(within(screen.getByRole("group", { name: "Game menu", hidden: true })).getByRole("button", { name: "Settings", hidden: true }));
    await user.click(screen.getByRole("checkbox", { name: "Bid with one tap" }));
    expect(service.storage.getItem("contractplay.confirmCalls")).toBe("off");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "1 spades" }));
    expect(service.sent).toEqual([{ type: "act", handNumber: 1, revision: 12, action: { type: "bid", seat: "north", bid: "1spades" } }]);
  });

  it("re-enables input after a refusal", async () => {
    const user = userEvent.setup();
    const service = setup();
    const view = inHand(newGame(), ["north"]);
    service.push(view);
    await makeCall(user, "Pass");
    service.refuse("stale", view);
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("offers no call when it is not the viewer's turn", () => {
    const service = setup();
    const game = apply(newGame(), { type: "bid", seat: "north", bid: "1clubs" });
    service.push(inHand(game, ["north"]));
    expect(screen.queryByRole("button", { name: "1 spades" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pass" })).toBeNull();
    // The viewer's hand is shown at their seat, grouped by suit as in the play, with nothing to play from it.
    const hand = screen.getByRole("region", { name: "North's hand" });
    expect(hand.querySelectorAll(".dummy-suit-row").length).toBe(new Set(game.hands.north.map((card) => card.suit)).size);
    expect(within(hand).getAllByRole("img")).toHaveLength(13);
    expect(screen.queryAllByRole("button", { name: /^Play / })).toHaveLength(0);
  });

  it("lets declarer play a dummy card for dummy's seat", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = playCards(oneNoTrump(), 1);
    expect(game.currentActor).toBe("south");
    service.push(inHand(game, ["north", "south"]));
    expect(within(screen.getByRole("region", { name: "North's hand" })).getAllByRole("img")).toHaveLength(13);
    const dummy = within(screen.getByRole("region", { name: "South's dummy hand" }));
    const card = legalCards(game.hands.south, game.currentTrick[0]!.card.suit)[0]!;
    const buttons = dummy.getAllByRole("button", { name: /^Play / });
    expect(buttons).toHaveLength(13);
    await user.click(dummy.getByRole("button", { name: `Play ${cardLabel(card)}` }));
    expect(service.sent).toEqual([{ type: "act", handNumber: 1, revision: 12, action: { type: "play", seat: "south", card } }]);
  });

  it("suggests the endgame solver's card, as Expert bots play it", async () => {
    const user = userEvent.setup();
    const service = setup();
    let game = apply(createGameState({ deal: deal(shuffle(createDeck(), seededRandom(3))), dealer: "north", vulnerability: "None" }),
      ...(["1notrump", "pass", "pass", "pass"] as const).map((bid, index): GameAction => ({ type: "bid", seat: (["north", "east", "south", "west"] as const)[index]!, bid })));
    while (!(game.currentActor === "north" && game.hands.north.length === 3 && legalCards(game.hands.north, game.currentTrick[0]?.card.suit).length > 1)) {
      game = playOne(game);
      if (game.phase !== "play") throw new Error("no choice for North");
    }
    service.push(inHand(game, ["north", "south"]));
    await user.click(screen.getByRole("switch", { name: "Hints" }));
    await waitFor(() => expect(document.querySelector(".hint-controls [role=status]")?.textContent).toMatch(/possible layout/));
  });

  it("shows the suggested dummy card to declarer without exposing another hand", async () => {
    const user = userEvent.setup();
    const service = setup();
    const game = playCards(oneNoTrump(), 1);
    service.push(inHand(game, ["north", "south"]));
    await user.click(screen.getByRole("switch", { name: "Hints" }));

    await waitFor(() => expect(document.querySelectorAll(".hinted-card")).toHaveLength(1));
    const dummy = within(screen.getByRole("region", { name: "South's dummy hand" }));
    expect(dummy.getAllByRole("button", { name: /^Play / }).find((button) => button.classList.contains("hinted-card"))?.getAttribute("aria-label")).toMatch(/^Play /);
    expect(screen.queryByRole("region", { name: "East's hand" })).toBeNull();
    expect(screen.queryByRole("region", { name: "West's hand" })).toBeNull();
  });

  it.each([["east", "left"], ["west", "right"]] as const)("keeps %s's hand clear of a dummy on the %s", (yourSeat, side) => {
    const service = setup();
    const game = playCards(oneNoTrump(), 1);
    const seats = { north: bot, east: bot, south: bot, west: bot, [yourSeat]: human("Bob") };
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat, seats, game: publicGame(game, [yourSeat, "south"]) }));
    const surface = document.querySelector(".table-surface") as HTMLElement;
    const longestSuit = Math.max(...(["clubs", "diamonds", "hearts", "spades"] as const).map((suit) => game.hands.south.filter((card) => card.suit === suit).length));
    expect(surface.classList.contains(`dummy-on-${side}`)).toBe(true);
    expect(surface.style.getPropertyValue("--dummy-span")).toBe(String(longestSuit));
  });

  it("marks a hand spread along the top so it clears the status corner", () => {
    const service = setup();
    const game = playCards(oneNoTrump(), 1);
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "south", seats: { north: bot, east: bot, south: human("Bob"), west: bot }, game: publicGame(game, ["north", "south"]) }));
    expect(document.querySelector(".table-surface")!.classList.contains("hand-on-top")).toBe(true);
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "east", seats: { north: bot, east: human("Bob"), south: bot, west: bot }, game: publicGame(game, ["east", "south"]) }));
    expect(document.querySelector(".table-surface")!.classList.contains("hand-on-top")).toBe(false);
  });

  it("marks dummy by its seat badge shape, with no DUMMY text, and keeps names in one head row beside a hand along the edge", () => {
    const service = setup();
    const game = playCards(oneNoTrump(), 1);
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "south", seats: { north: bot, east: bot, south: human("Bob"), west: bot }, game: publicGame(game, ["north", "south"]) }));
    for (const position of ["top", "bottom"]) {
      const head = document.querySelector(`.pos-${position}.has-fixed-hand > .seat-head`)!;
      expect(head.querySelector(".seat-compass")).toBeTruthy();
      expect(head.querySelector(".online-seat-label")).toBeTruthy();
    }
    expect(screen.queryByText("DUMMY")).toBeNull();
    expect(screen.getByRole("img", { name: "South, dummy" }).classList.contains("dummy-compass")).toBe(true);
    expect(document.querySelectorAll(".dummy-compass")).toHaveLength(1);

    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "east", seats: { north: bot, east: human("Bob"), south: bot, west: bot }, game: publicGame(game, ["east", "south"]) }));
    expect(document.querySelector(".pos-left .seat-compass")!.classList.contains("dummy-compass")).toBe(true);
  });

  it("lets a human dummy play both hands when the bot partner declares", async () => {
    const user = userEvent.setup();
    const service = setup();
    const seats = { north: bot, east: bot, south: human("Bob"), west: bot };
    const dummyTurn = playCards(oneNoTrump(), 1);
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "south", seats, game: publicGame(dummyTurn, ["north", "south"]) }));
    expect(screen.getByRole("img", { name: "South, dummy" })).toBeTruthy();
    // Every hand sits at its seat on the felt, so no empty bottom strip shrinks the table.
    expect(document.querySelector(".hand-zone")).toBeNull();
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(1);
    const dummyCard = within(screen.getByRole("region", { name: "South's dummy hand" })).getAllByRole("button", { name: /^Play / })[0]!;
    await user.click(dummyCard);
    expect(service.sent.at(-1)).toMatchObject({ type: "act", action: { type: "play", seat: "south" } });

    const declarerTurn = playCards(oneNoTrump(), 3);
    service.push(tableView({ handInProgress: true, handNumber: 1, revision: 13, yourSeat: "south", seats, game: publicGame(declarerTurn, ["north", "south"]) }));
    expect(screen.getByRole("img", { name: "South, dummy" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(3);
    const declarerHand = within(screen.getByRole("region", { name: "North's hand" }));
    const declarerCard = declarerHand.getAllByRole("button", { name: /^Play / })[0]!;
    expect((declarerCard as HTMLButtonElement).disabled).toBe(false);
    await user.click(declarerCard);
    expect(service.sent.at(-1)).toMatchObject({ type: "act", action: { type: "play", seat: "north" } });
  });

  it("shows names, Bot, away, and stand-ins beside the seats", () => {
    const service = setup();
    service.push(inHand(newGame(), ["north"], { seats: { north: human("Bob"), east: human("Ann", { away: true }), south: human("Cy", { standIn: "intermediate" }), west: bot } }));
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText("Ann")).toBeTruthy();
    expect(screen.getByText("away")).toBeTruthy();
    expect(screen.getByText("bot playing for Cy")).toBeTruthy();
    expect(screen.getByText("Bot")).toBeTruthy();
  });

  it("shows a named bot by its name beside its seat", () => {
    const service = setup();
    service.push(inHand(newGame(), ["north"], { seats: { north: human("Bob"), east: { kind: "bot", skill: "expert", character: "dex" }, south: bot, west: bot } }));
    expect(document.querySelector(".seat-east .online-seat-name")?.textContent).toBe("Daring Dex");
    expect(document.querySelector(".seat-west .online-seat-name")?.textContent).toBe("Bot");
  });

  it("holds a completed trick for two seconds", () => {
    vi.useFakeTimers();
    const service = setup();
    const three = playCards(oneNoTrump(), 3);
    service.push(inHand(three, ["north", "south"]));
    const trick = () => screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card");
    expect(trick()).toHaveLength(3);
    service.push(inHand(playOne(three), ["north", "south"], { revision: 13 }));
    expect(trick()).toHaveLength(4);
    act(() => { vi.advanceTimersByTime(1999); });
    expect(trick()).toHaveLength(4);
    act(() => { vi.advanceTimersByTime(1); });
    expect(trick()).toHaveLength(0);
  });

  it("reviews the last completed trick during an in-progress trick", () => {
    const service = setup();
    service.push(inHand(playCards(oneNoTrump(), 5), ["north", "south"]));
    const trick = () => screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card");
    expect(trick()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Last trick" }));
    expect(trick()).toHaveLength(4);
    fireEvent.click(trick()[0]!.closest(".table-surface")!);
    expect(trick()).toHaveLength(1);
    expect(service.sent).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Last trick" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide last trick" }));
    expect(trick()).toHaveLength(1);
  });

  it("draws the held trick, with input disabled, in the very first render of the completing view", () => {
    vi.useFakeTimers();
    const service = setup();
    const three = beforeTrickWonByNorthSouth(playCards(oneNoTrump(), 0));
    service.push(inHand(three, ["north", "south"]));
    const start = service.frames.length;
    service.push(inHand(playOne(three), ["north", "south"], { revision: 13 }));
    const after = service.frames.slice(start);
    expect(after.length).toBeGreaterThan(0);
    for (const frame of after) expect(frame).toMatchObject({ trickCards: 4, enabledCards: 0 });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(service.frames.at(-1)).toMatchObject({ trickCards: 0 });
    expect(service.frames.at(-1)!.enabledCards).toBeGreaterThan(0);
  });

  it("holds the last trick of the hand on the table, then shows the result", () => {
    vi.useFakeTimers();
    const service = setup();
    const last = playCards(oneNoTrump(), 51);
    service.push(inHand(last, ["north", "south"], { revision: 69 }));
    const finished = playOne(last);
    expect(finished.phase).toBe("complete");
    const start = service.frames.length;
    service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
    const held = service.frames.slice(start);
    expect(held.length).toBeGreaterThan(0);
    for (const frame of held) expect(frame).toMatchObject({ table: true, result: false, trickCards: 4 });
    act(() => { vi.advanceTimersByTime(1999); });
    expect(screen.queryByRole("region", { name: "Hand result" })).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy();
    // The result stays on the table: the whole deal face-up, nothing playable.
    expect(screen.getByRole("region", { name: /^Bridge table .*hand result$/ })).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: /^Play / })).toHaveLength(0);
  });

  it("does not carry a held trick into a new hand", () => {
    vi.useFakeTimers();
    const service = setup();
    const three = playCards(oneNoTrump(), 3);
    service.push(inHand(three, ["north", "south"]));
    service.push(inHand(playOne(three), ["north", "south"], { revision: 13 }));
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(4);
    service.push(inHand(newGame(), ["north"], { handNumber: 2, revision: 20 }));
    expect(screen.getByRole("region", { name: "Current trick" }).querySelectorAll(".trick-card")).toHaveLength(0);
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("unlocks an action lost across a reconnect when the view after the reconnect arrives", async () => {
    const user = userEvent.setup();
    const service = setup();
    const view = inHand(newGame(), ["north"]);
    service.push(view);
    await makeCall(user, "Pass");
    service.status("reconnecting");
    service.status("open");
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(true);
    service.push(view);
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("hands an away player to a bot", () => {
    const service = setup();
    service.push(inHand(newGame(), ["north"], { seats: { north: human("Bob"), east: human("Ann", { away: true }), south: bot, west: bot } }));
    fireEvent.click(screen.getByRole("button", { name: /^Hand to a bot/ }));
    expect(service.sent).toEqual([{ type: "handToBot", seat: "east" }]);
  });

  it("offers the host Hand to a bot for a present player after two minutes on turn", () => {
    vi.useFakeTimers();
    const service = setup();
    const game = apply(newGame(), { type: "bid", seat: "north", bid: "1clubs" });
    const view = inHand(game, ["north"], { host: "north", seats: { north: human("Bob"), east: human("Ann"), south: bot, west: bot } });
    service.push(view);
    expect(screen.queryByRole("button", { name: /^Hand to a bot/ })).toBeNull();
    act(() => { vi.advanceTimersByTime(60_000); });
    service.push(view);
    act(() => { vi.advanceTimersByTime(59_999); });
    expect(screen.queryByRole("button", { name: /^Hand to a bot/ })).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    fireEvent.click(screen.getByRole("button", { name: /^Hand to a bot/ }));
    expect(service.sent).toEqual([{ type: "handToBot", seat: "east" }]);
  });

  it("disables calls while the connection is down", () => {
    const service = setup();
    service.push(inHand(newGame(), ["north"]));
    service.status("reconnecting");
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(true);
    service.status("open");
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("does not offer a non-host Hand to a bot for a present player", () => {
    vi.useFakeTimers();
    const service = setup();
    const game = apply(newGame(), { type: "bid", seat: "north", bid: "1clubs" });
    service.push(inHand(game, ["north"], { host: "east", seats: { north: human("Bob"), east: human("Ann"), south: bot, west: bot } }));
    act(() => { vi.advanceTimersByTime(300_000); });
    expect(screen.queryByRole("button", { name: /^Hand to a bot/ })).toBeNull();
  });

  it("lets a player with a stand-in take the seat back and not act meanwhile", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(inHand(newGame(), ["north"], { seats: { ...seatedNorth, north: human("Bob", { standIn: "intermediate" }) } }));
    expect(screen.queryByRole("button", { name: "Pass" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Take my seat back" }));
    expect(service.sent).toEqual([{ type: "resume" }]);
  });

  describe("claims and agreements", () => {
    const menuItem = (name: string) => within(screen.getByRole("group", { name: "Game menu", hidden: true })).queryByRole("button", { name, hidden: true }) as HTMLButtonElement | null;
    const askButton = () => screen.queryByRole("button", { name: "Ask about leads and carding" }) as HTMLButtonElement | null;
    const humanDefenders = { north: human("Bob"), east: human("Ann"), south: bot, west: human("Cy") };
    it("confirms a highlighted lead before sending its card", async () => {
      const user = userEvent.setup();
      const service = setup();
      const game = playCards(oneNoTrump(), 1);
      service.push(inHand(game, ["north", "south"], { revision: 13, seats: humanDefenders }));
      await user.click(screen.getByRole("button", { name: /Ask about leads and carding.*East played/ }));
      expect(service.sent).toEqual([]);
      await user.click(screen.getByRole("button", { name: /Ask West about East/ }));
      expect(service.sent).toEqual([{ type: "askAgreement", revision: 13, defender: "east", card: game.currentTrick[0]!.card }]);
    });

    it("asks the opening leader’s partner and shows the private answer", async () => {
      const user = userEvent.setup();
      const service = setup();
      const game = playCards(oneNoTrump(), 1);
      service.push(inHand(game, ["north", "south"], { revision: 13, seats: humanDefenders }));
      expect(menuItem("Ask about leads and carding")).toBeNull();
      await user.click(askButton()!);
      await user.click(screen.getByRole("button", { name: /Ask West about East/ }));
      expect(service.sent).toEqual([{ type: "askAgreement", revision: 13, defender: "east" }]);
      service.push(inHand(game, ["north", "south"], { revision: 15, seats: humanDefenders,
        agreement: { asker: "north", defender: "east", responder: "west", answer: "High encourages" } }));
      expect(screen.getByText(/High encourages/)).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByText(/High encourages/)).toBeNull();
    });

    it("keeps declarer's button beside the menu from the opening lead, dimmed while the defenders play", () => {
      const service = setup();
      service.push(inHand(oneNoTrump(), ["north"], { revision: 12, seats: humanDefenders }));
      expect(askButton()).toBeNull();
      service.push(inHand(playCards(oneNoTrump(), 1), ["north", "south"], { revision: 13, seats: humanDefenders }));
      expect(askButton()!.closest(".table-tools")).toBeTruthy();
      expect(askButton()!.disabled).toBe(false);
      service.push(inHand(playCards(oneNoTrump(), 2), ["north", "south"], { revision: 14, seats: humanDefenders }));
      expect(askButton()!.disabled).toBe(true);
      service.push(inHand(playCards(oneNoTrump(), 1), ["north", "south"], { revision: 15, seats: humanDefenders, claim: { seat: "north", tricks: 13, waitingOn: ["east", "west"], madeAt: 15 } }));
      expect(askButton()!.disabled).toBe(true);
      service.push(inHand(playCards(oneNoTrump(), 1), ["west", "south"], { revision: 16, yourSeat: "west", seats: humanDefenders }));
      expect(askButton()).toBeNull();
    });

    it("lets a defender who closed the question reopen it from the button", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(inHand(playCards(oneNoTrump(), 1), ["west", "south"], { revision: 14, yourSeat: "west", seats: humanDefenders,
        agreement: { asker: "north", defender: "east", responder: "west" } }));
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByLabelText("Partnership agreements")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Explain leads and carding" }));
      expect(screen.getByLabelText("Partnership agreements")).toBeTruthy();
    });

    it("lets the requested defender explain their agreements", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(inHand(playCards(oneNoTrump(), 1), ["west", "south"], { revision: 14, yourSeat: "west", seats: humanDefenders,
        agreement: { asker: "north", defender: "east", responder: "west" } }));
      await user.type(screen.getByLabelText("Partnership agreements"), "Low encourages");
      await user.click(screen.getByRole("button", { name: "Reply privately" }));
      expect(service.sent).toEqual([{ type: "answerAgreement", revision: 14, answer: "Low encourages" }]);
    });


    it("offers Claim on the viewer's turn and sends a claim for all remaining tricks", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(inHand(oneNoTrump(), ["north"]));
      expect(menuItem("Claim")).toBeNull();

      const game = playCards(oneNoTrump(), 1);
      service.push(inHand(game, ["north", "south"], { revision: 13 }));
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(menuItem("Claim")!);
      await user.click(screen.getByRole("button", { name: "Claim all 13" }));
      expect(service.sent).toEqual([{ type: "claim", tricks: 13 }]);
      expect(screen.queryByRole("button", { name: "Claim all 13" })).toBeNull();
    });

    it("sends a smaller claim chosen with the stepper", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(inHand(playCards(oneNoTrump(), 1), ["north", "south"], { revision: 13 }));
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(menuItem("Claim")!);
      await user.click(screen.getByRole("button", { name: "Fewer tricks" }));
      await user.click(screen.getByRole("button", { name: "Claim" }));
      expect(service.sent).toEqual([{ type: "claim", tricks: 12 }]);
    });

    it("shows the claimer Waiting for the opponents with Withdraw, and no Claim or playable cards meanwhile", async () => {
      const user = userEvent.setup();
      const service = setup();
      const game = playCards(oneNoTrump(), 1);
      service.push(inHand(game, ["north", "south"], { revision: 14, seats: humanDefenders, claim: { seat: "north", tricks: 13, waitingOn: ["east", "west"], madeAt: 14 } }));
      expect(screen.getByText(/Waiting for East, West/)).toBeTruthy();
      expect(menuItem("Claim")).toBeNull();
      expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
      const cards = screen.getAllByRole("button", { name: /^Play / }) as HTMLButtonElement[];
      expect(cards.every((button) => button.disabled)).toBe(true);
      await user.click(screen.getByRole("button", { name: "Withdraw" }));
      expect(service.sent).toEqual([{ type: "withdrawClaim" }]);
    });

    it("asks a responder to accept or reject, naming the claim, and shows the claimer's cards face-up", async () => {
      const user = userEvent.setup();
      const service = setup();
      // East (a defender) claims on the opening lead, before dummy is down, so only the claim shows East's cards.
      const game = oneNoTrump();
      const view = inHand(game, ["north", "east"], { revision: 9, seats: humanDefenders, claim: { seat: "east", tricks: 2, waitingOn: ["north"], madeAt: 9 } });
      service.push(view);
      expect(screen.getByText("East claims 2 of the remaining 13 tricks")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
      expect(within(screen.getByRole("region", { name: "East's hand" })).getAllByRole("img")).toHaveLength(13);

      await user.click(screen.getByRole("button", { name: "Accept" }));
      expect(service.sent).toEqual([{ type: "answerClaim", accept: true, claimId: 9 }]);
      service.push(view);
      await user.click(screen.getByRole("button", { name: "Reject" }));
      expect(service.sent.at(-1)).toEqual({ type: "answerClaim", accept: false, claimId: 9 });
    });

    it("shows the claimer's partner the pending claim without answers or Withdraw", () => {
      const service = setup();
      const game = playCards(oneNoTrump(), 1);
      service.push(inHand(game, ["west", "south"], { yourSeat: "west", revision: 14, seats: humanDefenders, claim: { seat: "east", tricks: 13, waitingOn: ["north"], madeAt: 14 } }));
      expect(screen.getByText(/East claims 13 of the remaining 13 tricks.*Waiting for North/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    });

    it("shows who rejected a claim", () => {
      const service = setup();
      service.push(inHand(playCards(oneNoTrump(), 1), ["north", "south"], { revision: 15, claimRejected: { seat: "north", tricks: 13, by: "east" } }));
      expect(screen.getByText("East rejected the claim of 13 tricks")).toBeTruthy();
      // The service allows one claim per side per trick, so Claim waits for the next card.
      expect(menuItem("Claim")).toBeNull();
      service.push(inHand(playCards(oneNoTrump(), 1), ["north", "south"], { revision: 16, claimRejected: { seat: "east", tricks: 13, by: "north" } }));
      expect(menuItem("Claim")).toBeTruthy();
    });

    it("sends no forced card while a claim is pending", () => {
      vi.useFakeTimers();
      const service = setup();
      let game = playCards(oneNoTrump(), 48);
      while (game.currentActor !== "north" && game.currentActor !== "south") game = playOne(game);
      service.push(inHand(game, ["north", "south"], { revision: 20, seats: humanDefenders, claim: { seat: "north", tricks: 1, waitingOn: ["east", "west"], madeAt: 20 } }));
      act(() => { vi.advanceTimersByTime(2000); });
      expect(service.sent).toEqual([]);
    });

    it("names the claim in the hand result", () => {
      const service = setup();
      const played = playCards(oneNoTrump(), 4);
      const finished = apply(played, { type: "claim", seat: claimSeatFor(played)!, tricks: 5 });
      service.push(tableView({ handNumber: 1, revision: 30, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
      const declarer = claimSeatFor(played) === "north" ? "North (declarer)" : { east: "East", west: "West" }[claimSeatFor(played) as "east" | "west"];
      expect(within(screen.getByRole("region", { name: "Hand result" })).getByText(`Claimed by ${declarer}: 5 of the remaining 12 tricks`)).toBeTruthy();
    });

    it("holds a forced card while the viewer has the claim picker open", () => {
      vi.useFakeTimers();
      const service = setup();
      let game = playCards(oneNoTrump(), 48);
      while (game.currentActor !== "north" && game.currentActor !== "south") game = playOne(game);
      service.push(inHand(game, ["north", "south"], { revision: 20 }));
      fireEvent.click(menuItem("Claim")!);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(service.sent).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: "Claim all 1" }));
      expect(service.sent).toEqual([{ type: "claim", tricks: 1 }]);
    });
  });

  it("counts a finished hand towards the player's results with and against the named bots there, once", () => {
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    const nsScore = finished.score!.score;
    const named = { north: human("Bob"), east: { kind: "bot", skill: "advanced", character: "bea" }, south: { kind: "bot", skill: "expert", character: "kim" }, west: bot } as const;
    const view = tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: named, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal });
    service.push(view);
    service.push({ ...view, revision: 71 });
    expect(loadPartnerResults(service.storage)).toEqual([expect.objectContaining({ handId: "online-ABC234-1", partner: "kim", left: "bea", right: "custom", score: nsScore, online: true })]);
  });

  it("leaves results alone when no named bot sat at the table", () => {
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
    expect(loadSoloData(service.storage).completedHands).toHaveLength(1);
    expect(loadPartnerResults(service.storage)).toEqual([]);
  });

  it("saves a finished hand to history once, even when the view repeats", () => {
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    expect(finished.phase).toBe("complete");
    const view = tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, totals: { ns: 0, ew: 50 }, game: publicGame(finished, []), revealed: finished.initialDeal });
    service.push(view);
    service.push(view);
    const hands = loadSoloData(service.storage).completedHands;
    expect(hands).toHaveLength(1);
    expect(hands[0]!.id).toBe("online-ABC234-1");
    // Named after the viewer's (North's) dealt cards.
    expect(hands[0]!.name).toBe(handName(finished.initialDeal.north));
    expect(hands[0]!.playerSeat).toBe("north");
    expect(hands[0]!.game.completedTricks).toEqual(finished.completedTricks);
    const result = screen.getByRole("region", { name: "Hand result" });
    expect(result.textContent).toContain("by North");
    expect(result.textContent).toContain(`${finished.score!.tricksTaken} of ${finished.score!.tricksRequired} tricks needed`);
    expect(result.textContent).toContain(finished.score!.undertricks > 0 ? `Down ${finished.score!.undertricks}` : "Made");
    expect(result.textContent).toContain("Table score: NS 0 · EW 50");
    expect((within(result).getByRole("button", { name: "Deal" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("asks each player to confirm the next hand, and shows who it still waits for", async () => {
    const user = userEvent.setup();
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    const after = (nextHand: { ready: Seat[]; waitingOn: Seat[] }) => tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal, nextHand });
    service.push(after({ ready: ["south"], waitingOn: ["north", "east"] }));
    const ready = within(screen.getByRole("region", { name: "Hand result" })).getByRole("button", { name: "Ready" }) as HTMLButtonElement;
    expect(ready.title).toBe("Confirm you are ready. The next hand is dealt once East is ready too");
    await user.click(ready);
    expect(service.sent).toEqual([{ type: "deal" }]);
    service.push(after({ ready: ["north", "south"], waitingOn: ["east"] }));
    expect((within(screen.getByRole("region", { name: "Hand result" })).getByRole("button", { name: "Waiting for East" }) as HTMLButtonElement).disabled).toBe(true);
    // East went away: nobody is left to wait for, so Deal deals.
    service.push(after({ ready: ["north", "south"], waitingOn: [] }));
    expect((within(screen.getByRole("region", { name: "Hand result" })).getByRole("button", { name: "Deal" }) as HTMLButtonElement).disabled).toBe(false);
  });

  describe("a replayed deal", () => {
    const firstPlayedAt = new Date(2026, 10, 12, 14, 32).getTime();
    const notice = "Replayed deal · first played 12 Nov 2026, 14:32 · some of you may have played it before.";
    const earlier = { multiplicity: 1, artificial: false, nsScore: 620, contract: "4S", declarer: "south" as const, tricks: 10 };
    const record = (finished: GameState): HandRecord => ({
      scoring: "IMP", event: "Replay", dealer: "north", vulnerability: "None", deal: finished.initialDeal, field: [earlier],
      replay: { dealId: "d1", firstPlayedAt, original: earlier, rescored: false }
    });

    it("shows the notice during play", () => {
      const service = setup();
      const game = oneNoTrump();
      service.push(tableView({ handInProgress: true, handNumber: 1, revision: 12, yourSeat: "north", seats: seatedNorth, game: publicGame(game, ["north"]), replay: { firstPlayedAt } }));
      expect(screen.getByText(notice)).toBeTruthy();
    });

    it("shows no field panel until the view carries the record", () => {
      const service = setup();
      const finished = playCards(oneNoTrump(), 52);
      service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, game: publicGame(finished, []), revealed: finished.initialDeal, replay: { firstPlayedAt } }));
      expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy();
      expect(screen.queryByText("Against the field")).toBeNull();
      expect(loadSoloData(service.storage).completedHands[0]!.record).toBeUndefined();
    });

    it("compares the result with the earlier ones from the viewer's side and saves the record with the hand", () => {
      const service = setup();
      const finished = playCards(oneNoTrump(), 52);
      service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "east", seats: { ...seatedNorth, east: human("Bob") }, game: publicGame(finished, []), revealed: finished.initialDeal, replay: { firstPlayedAt, record: record(finished) } }));
      const panel = within(screen.getByRole("region", { name: "Result against the field" }));
      expect(panel.getByText(/IMPs? against a datum of EW/)).toBeTruthy();
      expect(document.querySelector(".field-original")?.textContent).toBe("Original: 4♠ by S · 10 tricks · NS +620 · 12 Nov 2026");
      expect(loadSoloData(service.storage).completedHands[0]!.record?.replay?.dealId).toBe("d1");
    });

    it("compares observers from North-South", () => {
      const service = setup();
      const finished = playCards(oneNoTrump(), 52);
      service.push(tableView({ handNumber: 1, revision: 70, game: publicGame(finished, []), revealed: finished.initialDeal, replay: { firstPlayedAt, record: record(finished) } }));
      expect(within(screen.getByRole("region", { name: "Result against the field" })).getByText(/against a datum of NS/)).toBeTruthy();
    });
  });

  it("saves no seat for a finished hand watched without a seat", () => {
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    service.push(tableView({ handNumber: 1, revision: 70, game: publicGame(finished, []), revealed: finished.initialDeal }));
    const hands = loadSoloData(service.storage).completedHands;
    expect(hands).toHaveLength(1);
    expect(hands[0]!.name).toBe(handName(finished.initialDeal.south));
    expect(hands[0]!.playerSeat).toBeUndefined();
  });

  it("keeps solo hands and another account's cache when a guest hand finishes", () => {
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    const saved = (id: string) => ({ id, game: finished, savedAt: "2026-10-01T00:00:00.000Z" });
    const solo = Array.from({ length: 25 }, (_, i) => saved(`solo-${i}`));
    const other = Array.from({ length: 25 }, (_, i) => ({ ...saved(`online-OTHER2-${i}`), onlineHistory: { source: "user-imported" as const, competitive: false as const, ownerPlayerId: "other-account" } }));
    saveSoloData(service.storage, { ...loadSoloData(service.storage), completedHands: [...solo, ...other] });
    service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
    const hands = loadSoloData(service.storage).completedHands;
    expect(hands.filter(h => !h.id.startsWith("online-"))).toHaveLength(25);
    expect(hands.filter(h => h.onlineHistory?.ownerPlayerId === "other-account")).toHaveLength(25);
    expect(hands[0]?.id).toBe("online-ABC234-1");
  });

  it("saves a separate local attempt when another account cached the same table hand", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    const service = setup({ account: { playerId: "account-b", displayName: "B" } });
    const finished = playCards(oneNoTrump(), 52);
    saveSoloData(service.storage, { ...loadSoloData(service.storage), completedHands: [{ id: "online-ABC234-1", game: finished, savedAt: "2026-10-01T00:00:00.000Z", onlineHistory: { source: "user-imported", competitive: false, ownerPlayerId: "account-a" } }] });
    service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
    expect(loadSoloData(service.storage).completedHands.map(h => h.onlineHistory?.ownerPlayerId)).toEqual(["account-b", "account-a"]);
    vi.unstubAllGlobals();
  });

  it("lays the whole deal face-up at the seats around the result, with each hand's high-card points", async () => {
    const user = userEvent.setup();
    const service = setup();
    const finished = playCards(oneNoTrump(), 52);
    service.push(tableView({ handNumber: 1, revision: 70, yourSeat: "north", seats: seatedNorth, canDeal: true, game: publicGame(finished, []), revealed: finished.initialDeal }));
    const points = { A: 4, K: 3, Q: 2, J: 1 } as Record<string, number>;
    for (const seat of ["north", "east", "south", "west"] as const) {
      const hand = screen.getByRole("region", { name: `${seat[0]!.toUpperCase()}${seat.slice(1)}'s hand` });
      expect(within(hand).getAllByRole("img")).toHaveLength(13);
      const hcp = finished.initialDeal[seat].reduce((total, card) => total + (points[card.rank] ?? 0), 0);
      expect(hand.closest(".seat")!.querySelector(".hcp-badge")!.textContent).toBe(`${hcp} HCP`);
    }
    expect(document.querySelector(".hand-zone")).toBeNull();

    await user.click(within(screen.getByRole("region", { name: "Hand result" })).getByRole("button", { name: "Deal" }));
    expect(service.sent.at(-1)).toEqual({ type: "deal" });

    // Seating lives in the game menu, not on the result card; it swaps the table for the seat controls, and Back to the
    // table brings the result back.
    expect(within(screen.getByRole("region", { name: "Hand result" })).queryByRole("button", { name: "Seating" })).toBeNull();
    await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
    await user.click(within(screen.getByRole("group", { name: "Game menu", hidden: true })).getByRole("button", { name: "Seating", hidden: true }));
    expect(screen.getByRole("group", { name: "West seat" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Last hand" }).textContent).toContain("by North");
    expect(screen.queryByRole("region", { name: "North's hand" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to the table" }));
    expect(screen.getByRole("region", { name: "Hand result" })).toBeTruthy();
  });
});

describe("OnlineTable connection", () => {
  it("opens without a player identity and renders a read-only observer table", () => {
    const storage = memoryStorage();
    const service = fakeService();
    const onLeave = vi.fn();
    render(<OnlineTable observer account={null} baseUrl="https://x.test" tableId="BOT123" storage={storage}
      onLeave={onLeave} connect={service.connect} />);
    expect(service.connectMock.mock.calls[0]![0]).toMatchObject({ observer: true, tableId: "BOT123" });
    expect(service.connectMock.mock.calls[0]![0]).not.toHaveProperty("identity");
    service.status("open");
    const game = newGame();
    service.push(tableView({ observer: true, benchmark: true, handNumber: 1, handInProgress: true, seats: seatedNorth,
      game: publicGame(game, []), canDeal: false }));
    expect(screen.getByRole("region", { name: "Benchmark match Friday club, read-only observer" })).toBeTruthy();
    expect(screen.getByText("Watching bot benchmark · read-only")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take a seat" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Game menu" })).toBeNull();
    expect(screen.queryAllByRole("button", { name: /^Play / })).toHaveLength(0);
    expect(service.sent).toEqual([]);

    let playing = oneNoTrump();
    playing = playOne(playing);
    service.push(tableView({ observer: true, benchmark: true, handNumber: 1, handInProgress: true, seats: seatedNorth,
      game: publicGame(playing, []), canDeal: false }));
    expect(document.querySelectorAll(".hidden-hand")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Take a seat" })).toBeNull();
    // The bidding history closes on an outside click, but the next deal's auction still shows its calls.
    expect(screen.getAllByRole("group", { name: / calls$/ })).toHaveLength(4);
    fireEvent.click(document.body);
    expect(screen.queryAllByRole("group", { name: / calls$/ })).toHaveLength(0);
    service.push(tableView({ observer: true, benchmark: true, handNumber: 2, handInProgress: true, seats: seatedNorth,
      game: publicGame(apply(newGame(), { type: "bid", seat: "north", bid: "pass" }), []), canDeal: false }));
    expect(screen.getAllByRole("group", { name: / calls$/ })).toHaveLength(1);
    expect(service.sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Back to open tables" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(service.sent).toEqual([]);
  });

  it("offers a benchmark admin Stop, which cancels the run and leaves the table", async () => {
    const requests: Array<[string, RequestInit | undefined]> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      requests.push([url, init]);
      return Response.json({ jobId: "job-1", status: url.endsWith("/stop") ? "cancelled" : "running" });
    }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      const service = fakeService();
      const onLeave = vi.fn();
      render(<OnlineTable observer account={null} baseUrl="https://x.test" tableId="BOT123" storage={memoryStorage()}
        onLeave={onLeave} connect={service.connect} />);
      service.status("open");
      service.push(tableView({ observer: true, benchmark: true, handNumber: 1, handInProgress: true, seats: seatedNorth,
        game: publicGame(newGame(), []), canDeal: false }));
      const stop = await screen.findByRole("button", { name: "Stop" });
      expect(requests[0]![0]).toBe("/api/admin/benchmarks/tables/BOT123");
      fireEvent.click(stop);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(requests).toHaveLength(1);
      fireEvent.click(stop);
      await vi.waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
      expect(requests[1]).toEqual(["/api/admin/benchmarks/tables/BOT123/stop", expect.objectContaining({ method: "POST" })]);
      expect(service.sent).toEqual([]);
    } finally {
      confirm.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("shows no Stop to a viewer who is not a benchmark admin, or once the run has ended", async () => {
    for (const response of [new Response(null, { status: 403 }), Response.json({ jobId: "job-1", status: "cancelled" })]) {
      const fetchMock = vi.fn(async () => response);
      vi.stubGlobal("fetch", fetchMock);
      const service = fakeService();
      render(<OnlineTable observer account={null} baseUrl="https://x.test" tableId="BOT123" storage={memoryStorage()}
        onLeave={vi.fn()} connect={service.connect} />);
      service.status("open");
      service.push(tableView({ observer: true, benchmark: true, handNumber: 1, handInProgress: true, seats: seatedNorth,
        game: publicGame(newGame(), []), canDeal: false }));
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await Promise.resolve();
      expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("asks for a name first, then connects", async () => {
    const user = userEvent.setup();
    const service = setup({ named: false });
    expect(service.connectMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Your name"), "Carol");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(service.connectMock).toHaveBeenCalledTimes(1);
    expect(service.connectMock.mock.calls[0]![0]).toMatchObject({ baseUrl: "https://x.test", tableId: "ABC234", identity: { name: "Carol" } });
  });

  it("closes the connection on unmount", () => {
    const service = setup();
    service.unmount();
    expect(service.close).toHaveBeenCalledTimes(1);
  });

  it("shows Reconnecting… while the connection is down", () => {
    const service = setup();
    service.push(tableView());
    service.status("reconnecting");
    expect(screen.getByText("Reconnecting…")).toBeTruthy();
    service.status("open");
    expect(screen.queryByText("Reconnecting…")).toBeNull();
  });

  it("asks for a reload when the app was updated", () => {
    const service = setup();
    service.status("reload");
    expect(screen.getByText("ContractPlay was updated. Reload to keep playing.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  });

  it("explains a table that no longer exists and goes back to the lobby", async () => {
    const user = userEvent.setup();
    const service = setup();
    service.push(tableView());
    service.status("gone");
    expect(screen.getByText("This table no longer exists.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(service.onLeave).toHaveBeenCalled();
  });

  it("clears a refusal message after five seconds", () => {
    vi.useFakeTimers();
    const service = setup();
    const view = tableView();
    service.push(view);
    service.refuse("seat-taken", view);
    act(() => { vi.advanceTimersByTime(4999); });
    expect(screen.getByRole("alert")).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("clears a refusal message when the hand number changes", () => {
    const service = setup();
    const view = tableView({ yourSeat: "north", seats: seatedNorth, canDeal: true });
    service.push(view);
    service.refuse("hand-in-progress", view);
    expect(screen.getByRole("alert")).toBeTruthy();
    service.push(tableView({ yourSeat: "north", seats: seatedNorth, handNumber: 1, handInProgress: true, game: publicGame(newGame(), ["north"]) }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows nothing for a stale refusal and a message for others", () => {
    const service = setup();
    const view = tableView();
    service.push(view);
    service.refuse("stale", view);
    expect(screen.queryByRole("alert")).toBeNull();
    service.refuse("seat-taken", view);
    expect(screen.getByRole("alert").textContent).toBe("That seat was just taken.");
    service.refuse("not-your-turn", view);
    expect(screen.getByRole("alert").textContent).toBe("It isn't your turn.");
    service.refuse("hand-in-progress", view);
    expect(screen.getByRole("alert").textContent).toBe("That isn't possible right now.");
  });

  describe("game menu", () => {
    const live = (game: GameState, overrides: Partial<TableView> = {}) => tableView({
      yourSeat: "north", seats: seatedNorth, host: "north", handNumber: 1, handInProgress: true, game: publicGame(game, ["north"]), ...overrides
    });
    const menu = () => screen.getByRole("group", { name: "Game menu", hidden: true });
    const item = (name: string) => within(menu()).getByRole("button", { name, hidden: true }) as HTMLButtonElement;
    const takeBackButton = () => screen.getByRole("button", { name: "Take back" }) as HTMLButtonElement;

    it("is collapsed by default and opens from its toggle", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(live(newGame()));
      const details = menu().closest("details")!;
      expect(details.open).toBe(false);
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      expect(details.open).toBe(true);
      await user.click(item("Back to lobby"));
      expect(service.onLeave).toHaveBeenCalled();
      expect(details.open).toBe(false);
    });

    it("leaves the human leaderboard and recent hands to the lobby", () => {
      const service = setup();
      const absent = () => ["Human leaderboard", "Recent hands"].forEach((name) =>
        expect(within(menu()).queryByRole("button", { name, hidden: true })).toBeNull());
      service.push(live(newGame()));
      absent();
      const finished = playCards(oneNoTrump(), 52);
      service.push(live(finished, { handInProgress: false, revealed: finished.initialDeal }));
      absent();
    });

    it("switches the cards between a fan and a line, and remembers it", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(live(newGame()));
      expect(document.querySelector(".table-panel")?.classList).toContain("hand-layout-fan");
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(item("Settings"));
      fireEvent.change(screen.getByRole("combobox", { name: "Cards" }), { target: { value: "line" } });
      expect(document.querySelector(".table-panel")?.classList).toContain("hand-layout-line");
      expect(service.storage.getItem("contractplay.handLayout")).toBe("line");
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(item("Settings")).toBeTruthy();
      service.unmount();
      const reloaded = setup({ storage: service.storage });
      reloaded.push(live(newGame()));
      expect(document.querySelector(".table-panel")?.classList).toContain("hand-layout-line");
    });

    it("sits a full-screen toggle beside the menu", async () => {
      const service = setup();
      service.push(live(newGame()));
      let fullscreenElement: Element | null = null;
      Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
      document.documentElement.requestFullscreen = vi.fn(() => { fullscreenElement = document.documentElement; return Promise.resolve(); });
      fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
      expect(await screen.findByRole("button", { name: "Exit full screen" })).toBeTruthy();
      expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
      delete (document as { fullscreenElement?: unknown }).fullscreenElement;
    });

    it("opens seating mid-hand, read-only until the hand ends, and goes back to the table", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(live(newGame()));
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(item("Seating"));
      expect(screen.getByRole("group", { name: "West seat" })).toBeTruthy();
      expect(screen.getByText("A hand is in progress. Seats can change when it ends.")).toBeTruthy();
      expect(within(screen.getByRole("group", { name: "West seat" })).queryByRole("button")).toBeNull();
      expect(screen.queryByRole("button", { name: "Deal" })).toBeNull();
      await user.click(screen.getByRole("button", { name: "Back to the table" }));
      expect(screen.queryByRole("group", { name: "West seat" })).toBeNull();
      expect(document.querySelector(".table-panel")).toBeTruthy();
      expect(service.sent).toEqual([]);
    });

    it("reviews the corrected previous result privately while the current auction advances", async () => {
      const user = userEvent.setup();
      const service = setup();
      const finished = playCards(oneNoTrump(), 52);
      const complete = live(finished, { handInProgress: false, revealed: finished.initialDeal });
      service.push(complete);
      service.push(live(playCards(oneNoTrump(), 51)));
      service.push(complete);
      service.push(live(newGame(), { handNumber: 2 }));
      await user.click(item("Previous result"));
      const panel = screen.getByRole("dialog", { name: "Previous result" });
      expect(panel.textContent).toContain("Hand 1");
      for (const [seat, cards] of Object.entries(finished.initialDeal)) {
        const hand = within(panel).getByRole("region", { name: new RegExp(seat, "i") });
        expect(hand.textContent).toContain(`${highCardPoints([...cards])} HCP`);
        for (const card of cards) expect(within(hand).getByTitle(cardLabel(card))).toBeTruthy();
      }
      expect(panel.textContent).toContain("by North");
      expect(panel.textContent).toContain("+" + Math.abs(finished.score!.score));
      service.push(live(apply(newGame(), { type: "bid", seat: "north", bid: "pass" }), { handNumber: 2 }));
      expect(panel.textContent).toContain("East to bid");
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(screen.getByLabelText("Game menu", { selector: "summary" }));
      expect(service.sent).toEqual([]);
      const passed = apply(newGame(), ...(["north", "east", "south", "west"] as const).map(seat => ({ type: "bid", seat, bid: "pass" } as const)));
      service.push(live(passed, { handNumber: 2, handInProgress: false, revealed: passed.initialDeal }));
      service.push(live(oneNoTrump(), { handNumber: 3 }));
      await user.click(item("Previous result"));
      expect(screen.getByRole("dialog").textContent).toContain("Passed out");
      await user.click(screen.getByRole("button", { name: "Back to the table" }));
      expect(screen.queryByRole("dialog")).toBeNull();

      // jsdom has no layout, so the dialog's box is empty and any other point is on the backdrop.
      await user.click(item("Previous result"));
      const again = screen.getByRole("dialog", { name: "Previous result" });
      fireEvent.mouseDown(again, { clientX: 50, clientY: 50 });
      fireEvent.click(again, { clientX: 50, clientY: 50 });
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("shows the final rubber points instead of the duplicate score and closes on a new deal", async () => {
      const user = userEvent.setup();
      const service = setup();
      const finished = playCards(oneNoTrump(), 52);
      const complete = live(finished, { scoring: "rubber", handInProgress: false, revealed: finished.initialDeal });
      const hand = { handId: "hand-1", above: { NS: 30, EW: 0 }, below: { NS: 40, EW: 0 } };
      service.push(complete);
      service.push({ ...complete, rubber: { activeHandId: hand.handId, hands: [hand] } });
      service.push(live(oneNoTrump(), { scoring: "rubber", handNumber: 2 }));
      await user.click(item("Previous result"));
      expect(screen.getByRole("dialog").textContent).toContain("NS +70 · EW +0");
      service.push(live(newGame(), { handNumber: 3 }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("hides previous result without a consecutive settled hand at this table", () => {
      const service = setup();
      const finished = playCards(oneNoTrump(), 52);
      const complete = live(finished, { handInProgress: false, revealed: finished.initialDeal });
      for (const views of [
        [live(newGame())],
        [complete, live(newGame(), { handNumber: 3 })],
        [complete, live(newGame(), { id: "XYZ234", handNumber: 2 })],
        [complete, live(oneNoTrump()), live(newGame(), { handNumber: 2 })]
      ]) {
        views.forEach(view => service.push(view));
        expect(menu().textContent).not.toContain("Previous result");
      }
    });

    it("offers Take back only after the viewer's own call with only bots since, and sends it", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(live(newGame()));
      expect(takeBackButton().disabled).toBe(true);
      const afterBots = apply(newGame(), { type: "bid", seat: "north", bid: "1clubs" }, { type: "bid", seat: "east", bid: "pass" }, { type: "bid", seat: "south", bid: "pass" });
      service.push(live(afterBots, { revision: 4 }));
      expect(takeBackButton().disabled).toBe(false);
      await user.click(takeBackButton());
      expect(service.sent.at(-1)).toEqual({ type: "takeBack" });
      expect(takeBackButton().disabled).toBe(true);
      const humanEast = { ...seatedNorth, east: human("Ann") };
      service.push(live(afterBots, { revision: 5, seats: humanEast }));
      expect(takeBackButton().disabled).toBe(true);
    });

    it("stops offering Take back for a call once the auction is locked", () => {
      const service = setup();
      const dummy = { yourSeat: "south" as const, seats: { ...seatedNorth, south: human("Sue") } };
      service.push(live(oneNoTrump(), dummy));
      expect(takeBackButton().disabled).toBe(false);
      service.push(live(playOne(oneNoTrump()), { ...dummy, revision: 4, auctionLocked: true }));
      expect(takeBackButton().disabled).toBe(true);
    });

    it("offers the host Cancel this hand, and leaves only once the service frees the seat", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(live(newGame()));
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(item("Cancel this hand"));
      expect(service.sent.at(-1)).toEqual({ type: "cancelHand" });
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(item("Leave the table"));
      expect(service.sent.at(-1)).toEqual({ type: "leave" });
      expect(service.onLeave).not.toHaveBeenCalled();
      service.push(tableView({ seats: { ...seatedNorth, north: { kind: "bot", skill: "intermediate" } }, handNumber: 1, handInProgress: true }));
      expect(service.onLeave).toHaveBeenCalled();
    });

    /** The last trick, with North (declaring for a bot dummy) to play a single remaining card. */
    const forcedForNorth = () => {
      let game = playCards(oneNoTrump(), 48);
      while (game.currentActor !== "north" && game.currentActor !== "south") game = playOne(game);
      return game;
    };

    it("plays a forced card for the viewer after a short pause", () => {
      vi.useFakeTimers();
      const service = setup();
      const game = forcedForNorth();
      service.push(live(game, { revision: 20, game: publicGame(game, ["north", "south"]) }));
      act(() => { vi.advanceTimersByTime(499); });
      expect(service.sent).toEqual([]);
      act(() => { vi.advanceTimersByTime(1); });
      expect(service.sent).toEqual([{ type: "act", handNumber: 1, revision: 20, action: { type: "play", seat: game.currentActor, card: game.hands[game.currentActor][0] } }]);
    });

    it("leaves a forced card the viewer just took back to the viewer", () => {
      vi.useFakeTimers();
      const service = setup();
      const game = forcedForNorth();
      service.push(live(game, { revision: 21, game: publicGame(game, ["north", "south"]) }));
      fireEvent.click(takeBackButton());
      expect(service.sent).toEqual([{ type: "takeBack" }]);
      service.push(live(game, { revision: 22, game: publicGame(game, ["north", "south"]) }));
      act(() => { vi.advanceTimersByTime(2000); });
      expect(service.sent).toEqual([{ type: "takeBack" }]);
    });

    describe("queueing the next card", () => {
      /** Forced cards are left to the player, so only the queue can send a card. */
      const setupQueue = () => {
        const storage = memoryStorage();
        storage.setItem("contractplay.forcedPlay", "off");
        return setup({ storage });
      };

      it("plays declarer's queued card on declarer's turn, not on dummy's", () => {
        vi.useFakeTimers();
        const service = setupQueue();
        const start = oneNoTrump(); // North declares, East leads, South is a bot dummy North plays for.
        const southToPlay = playOne(start);
        const northToPlay = playCards(southToPlay, 2);
        expect(northToPlay.currentActor).toBe("north");
        const card = legalCards(northToPlay.hands.north, northToPlay.currentTrick[0]!.card.suit)[0]!;

        service.push(live(start, { revision: 10 }));
        fireEvent.click(screen.getByRole("button", { name: `Queue ${cardLabel(card)}` }));
        expect(screen.getByText(`Queued: ${cardLabel(card)}`)).toBeTruthy();

        service.push(live(southToPlay, { revision: 11, game: publicGame(southToPlay, ["north", "south"]) }));
        act(() => { vi.advanceTimersByTime(2000); });
        expect(service.sent).toEqual([]);

        service.push(live(northToPlay, { revision: 13, game: publicGame(northToPlay, ["north", "south"]) }));
        act(() => { vi.advanceTimersByTime(499); });
        expect(service.sent).toEqual([]);
        act(() => { vi.advanceTimersByTime(1); });
        expect(service.sent).toEqual([{ type: "act", handNumber: 1, revision: 13, action: { type: "play", seat: "north", card } }]);
      });

      it("cancels a queued play during the pause at the start of the turn", () => {
        vi.useFakeTimers();
        const service = setupQueue();
        const start = oneNoTrump();
        const northToPlay = playCards(start, 3);
        const card = legalCards(northToPlay.hands.north, northToPlay.currentTrick[0]!.card.suit)[0]!;
        service.push(live(start, { revision: 10 }));
        fireEvent.click(screen.getByRole("button", { name: `Queue ${cardLabel(card)}` }));
        service.push(live(northToPlay, { revision: 13, game: publicGame(northToPlay, ["north", "south"]) }));
        act(() => { vi.advanceTimersByTime(250); });
        fireEvent.click(document.querySelector(".table-surface")!);
        act(() => { vi.advanceTimersByTime(500); });
        expect(service.sent).toEqual([]);
      });

      it("sends a queued card that is also the forced card only once", () => {
        vi.useFakeTimers();
        const service = setup(); // Forced play stays on.
        // The last trick with West to play and North (the viewer, holding one card) next.
        let westToPlay: GameState | undefined;
        while (!westToPlay) {
          let game = playCards(oneNoTrump(), 48);
          while (game.currentActor !== "west" && game.currentTrick.length < 4 && game.hands.north.length === 1) game = playOne(game);
          if (game.currentActor === "west" && game.hands.north.length === 1) westToPlay = game;
        }
        const northToPlay = playOne(westToPlay);
        expect(northToPlay.currentActor).toBe("north");
        const card = northToPlay.hands.north[0]!;

        service.push(live(westToPlay, { revision: 30, game: publicGame(westToPlay, ["north", "south"]) }));
        fireEvent.click(screen.getByRole("button", { name: `Queue ${cardLabel(card)}` }));
        service.push(live(northToPlay, { revision: 31, game: publicGame(northToPlay, ["north", "south"]) }));
        const acts = () => service.sent.filter((message) => message.type === "act");
        act(() => { vi.advanceTimersByTime(500); });
        expect(acts()).toEqual([{ type: "act", handNumber: 1, revision: 31, action: { type: "play", seat: "north", card } }]);
        act(() => { vi.advanceTimersByTime(2000); });
        expect(acts()).toHaveLength(1);
      });

      it("lets a human dummy queue for both declaring hands when the bot partner declares", () => {
        const service = setupQueue();
        const seats = { north: bot, east: bot, south: human("Bob"), west: bot };
        const westToPlay = playCards(oneNoTrump(), 2); // East led and South (dummy) played; West is to play.
        service.push(tableView({ handInProgress: true, handNumber: 1, revision: 14, yourSeat: "south", seats, game: publicGame(westToPlay, ["north", "south"]) }));
        expect(within(screen.getByRole("region", { name: "North's hand" })).getAllByRole("button", { name: /^Queue / })).toHaveLength(13);
        expect(within(screen.getByRole("region", { name: "South's dummy hand" })).getAllByRole("button", { name: /^Queue / })).toHaveLength(12);
      });

      it("drops the queue when another player takes an action back", () => {
        vi.useFakeTimers();
        const service = setupQueue();
        const start = oneNoTrump();
        const southToPlay = playOne(start);
        const northToPlay = playCards(southToPlay, 2);
        const card = legalCards(northToPlay.hands.north, northToPlay.currentTrick[0]!.card.suit)[0]!;
        service.push(live(southToPlay, { revision: 11, game: publicGame(southToPlay, ["north", "south"]) }));
        const westToPlay = playOne(southToPlay);
        service.push(live(westToPlay, { revision: 12, game: publicGame(westToPlay, ["north", "south"]) }));
        fireEvent.click(screen.getByRole("button", { name: `Queue ${cardLabel(card)}` }));
        expect(screen.getByText(`Queued: ${cardLabel(card)}`)).toBeTruthy();

        // East takes back the opening lead: fewer cards played in the same hand.
        service.push(live(start, { revision: 13 }));
        expect(screen.queryByText(/^Queued:/)).toBeNull();
        service.push(live(northToPlay, { revision: 14, game: publicGame(northToPlay, ["north", "south"]) }));
        expect(screen.queryAllByRole("button", { name: /^Unqueue / })).toHaveLength(0);
        act(() => { vi.advanceTimersByTime(2000); });
        expect(service.sent).toEqual([]);
      });

      it("drops the queue when the connection breaks", () => {
        const service = setupQueue();
        const westToPlay = playCards(oneNoTrump(), 2);
        service.push(live(westToPlay, { revision: 15, game: publicGame(westToPlay, ["north", "south"]) }));
        fireEvent.click(screen.getAllByRole("button", { name: /^Queue / })[0]!);
        expect(screen.getAllByRole("button", { name: /^Unqueue / })).toHaveLength(1);
        service.status("reconnecting");
        service.status("open");
        service.push(live(westToPlay, { revision: 15, game: publicGame(westToPlay, ["north", "south"]) }));
        expect(screen.queryAllByRole("button", { name: /^Unqueue / })).toHaveLength(0);
        expect(screen.getAllByRole("button", { name: /^Queue / }).length).toBeGreaterThan(0);
      });

      it("offers no queue while a bot plays for the viewer", () => {
        const service = setupQueue();
        const autoNorth: SeatInfo = { kind: "human", name: "Bob", away: false, standIn: "intermediate", autoPlay: true };
        service.push(live(oneNoTrump(), { revision: 10 }));
        expect(screen.getAllByRole("button", { name: /^Queue / }).length).toBeGreaterThan(0);
        service.push(live(oneNoTrump(), { revision: 11, seats: { ...seatedNorth, north: autoNorth } }));
        expect(screen.queryAllByRole("button", { name: /^Queue / })).toHaveLength(0);
      });

      it("drops the queue when the viewer takes a card back", () => {
        const service = setupQueue();
        const westToPlay = playCards(oneNoTrump(), 2); // East led, North played dummy's card; West is to play.
        service.push(live(westToPlay, { revision: 15, game: publicGame(westToPlay, ["north", "south"]) }));
        fireEvent.click(screen.getAllByRole("button", { name: /^Queue / })[0]!);
        expect(screen.getAllByRole("button", { name: /^Unqueue / })).toHaveLength(1);
        fireEvent.click(takeBackButton());
        expect(screen.queryAllByRole("button", { name: /^Unqueue / })).toHaveLength(0);
      });
    });

    it("lets human partners propose, answer and see a seat swap", async () => {
      const user = userEvent.setup();
      const service = setup();
      const partners = { ...seatedNorth, south: human("Sue") };
      service.push(live(newGame(), { seats: partners }));
      expect(within(menu()).queryByRole("button", { name: "Swap seats with partner", hidden: true })).toBeNull();
      service.push(live(newGame(), { revision: 2, seats: partners, canProposeSwap: true }));
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(item("Swap seats with partner"));
      expect(service.sent.at(-1)).toEqual({ type: "proposeSeatSwap" });

      service.push(live(newGame(), { revision: 2, seats: partners, swapProposal: { id: 2, from: "north", to: "south" } }));
      expect(screen.getByRole("group", { name: "Seat swap" }).textContent).toContain("Waiting for Sue to agree to swap seats");
      await user.click(screen.getByRole("button", { name: "Withdraw" }));
      expect(service.sent.at(-1)).toEqual({ type: "answerSeatSwap", id: 2, approve: false });

      service.push(live(newGame(), { revision: 3, seats: partners, swapProposal: { id: 3, from: "south", to: "north" } }));
      expect(screen.getByRole("group", { name: "Seat swap" }).textContent).toContain("Sue asks to swap seats with you");
      await user.click(screen.getByRole("button", { name: "Swap seats" }));
      expect(service.sent.at(-1)).toEqual({ type: "answerSeatSwap", id: 3, approve: true });

      service.push(live(oneNoTrump(), { revision: 4, seats: partners, seatSwap: { side: "NS" } }));
      expect(screen.getByText("Bob and Sue swapped seats.")).toBeTruthy();
    });

    it("offers Auto play in the auction and card play, and shows it until the viewer stops it", async () => {
      const user = userEvent.setup();
      const service = setup();
      service.push(live(newGame()));
      expect(within(menu()).queryByRole("button", { name: "Auto play this hand", hidden: true })).toBeTruthy();
      service.push(live(oneNoTrump(), { revision: 4 }));
      await user.click(screen.getByLabelText("Game menu", { selector: "summary" }));
      await user.click(item("Auto play this hand"));
      expect(service.sent.at(-1)).toEqual({ type: "autoPlay" });

      const autoNorth: SeatInfo = { kind: "human", name: "Bob", away: false, standIn: "intermediate", autoPlay: true };
      service.push(live(oneNoTrump(), { revision: 5, seats: { ...seatedNorth, north: autoNorth } }));
      expect(within(menu()).queryByRole("button", { name: "Auto play this hand", hidden: true })).toBeNull();
      expect(screen.getByText("auto play")).toBeTruthy();
      await user.click(within(screen.getByRole("group", { name: "Auto play is on" })).getByRole("button", { name: "Stop auto play" }));
      expect(service.sent.at(-1)).toEqual({ type: "resume" });
    });

    it("does not offer a non-host Cancel this hand", () => {
      const service = setup();
      service.push(live(newGame(), { host: "east", seats: { ...seatedNorth, east: human("Ann") } }));
      expect(within(menu()).queryByRole("button", { name: "Cancel this hand", hidden: true })).toBeNull();
    });
  });
});

it("restores an account on a fresh device and connects without a guest identity", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/api/auth/me"
    ? Response.json({ playerId: "account-player", displayName: "Account" }) : Response.json({ hands: [] })));
  const service = fakeService();
  const storage = memoryStorage();
  try {
    render(<OnlineTable baseUrl="https://x.test" tableId="ABC234" storage={storage} onLeave={vi.fn()} connect={service.connect} />);
    await waitFor(() => expect(service.connectMock).toHaveBeenCalled());
    expect(service.connectMock.mock.calls[0]?.[0].identity).toEqual({ playerId: "account-player", displayName: "Account" });
    expect(storage.getItem("contractplay.online.identity")).toBeNull();
    service.status("identity-conflict");
    expect(screen.getByRole("region", { name: "Account seat conflict" }).textContent).toMatch(/multiple seats/i);
    expect(screen.getByRole("region", { name: "Account seat conflict" }).textContent).toMatch(/host/i);
    expect(screen.getByRole("button", { name: "Back to lobby" })).toBeTruthy();
  } finally { vi.unstubAllGlobals(); }
});

it("explains an account change and returns to the lobby", () => {
  const service = setup({ account: { playerId: "account-player", displayName: "Account" } });
  service.status("account-changed");
  expect(screen.getByRole("region", { name: "Account changed" }).textContent).toMatch(/another tab/i);
  fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
  expect(service.onLeave).toHaveBeenCalled();
});

it("uploads a completed account hand and uses its canonical archive response", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      expect(url).toBe("/api/account/online-hands/online-ABC234-7");
      const hand = JSON.parse(init.body as string).hand;
      return Response.json({ hands: [{ ...hand, name: "Account archive" }] });
    }
    return Response.json({ hands: [] });
  }));
  try {
    const game = playCards(oneNoTrump(), 52);
    const test = setup({ account: { playerId: "account-player", displayName: "Owner" } });
    test.push(tableView({ handNumber: 7, game: publicGame(game, ["north"]), revealed: game.initialDeal, yourSeat: "north", seats: seatedNorth }));
    await waitFor(() => expect(loadSoloData(test.storage).completedHands[0]?.name).toBe("Account archive"));
    expect(loadSoloData(test.storage).completedHands[0]?.onlineHistory?.ownerPlayerId).toBe("account-player");
  } finally { vi.unstubAllGlobals(); }
});

it.each(["preparation", "playback"])("keeps Expert replay local and ends %s on the next deal", async phase => {
  const storage = memoryStorage();
  const service = setup({ storage });
  const finished = playCards(oneNoTrump(), 52);
  const table = { yourSeat: "north", seats: seatedNorth, style: "2/1" } as const;
  service.push(tableView({ ...table, handNumber: 1, revision: 70, game: publicGame(finished, []), revealed: finished.initialDeal }));
  const before = loadSoloData(storage);
  const sent = [...service.sent];
  const actions = within(screen.getByRole("group", { name: "Hand actions" }));
  expect(actions.getByText("Deal")).toBeTruthy();
  fireEvent.click(actions.getByText("Replay with Expert bots"));
  fireEvent.click(screen.getByText("Replay original contract"));
  if (phase === "playback") {
    await screen.findByText("Card 0 of 52", {}, { timeout: 5000 });
    fireEvent.click(screen.getByText("Auto-play"));
  }
  expect(screen.getByLabelText("Expert replay")).toBeTruthy();
  expect(service.sent).toEqual(sent);
  expect(loadSoloData(storage)).toEqual(before);
  service.push(tableView({ ...table, handNumber: 2, revision: 71, handInProgress: true, game: publicGame(newGame(), ["north"]) }));
  expect(screen.queryByLabelText("Expert replay")).toBeNull();
  expect(screen.queryByText("Replay with Expert bots")).toBeNull();
});

describe("playing a finished hand again", () => {
  const finished = () => playCards(oneNoTrump(), 52);
  const table = { yourSeat: "north", seats: { ...seatedNorth, east: human("Ann") }, handNumber: 1, canDeal: true, nextHand: { ready: [], waitingOn: ["north", "east"] as Seat[] } } as const;
  const result = (game: GameState, extra: Partial<TableView> = {}) => tableView({ ...table, nextHand: { ready: [], waitingOn: ["north", "east"] }, revision: 70, game: publicGame(game, []), revealed: game.initialDeal, canPlayAgain: true, ...extra });
  const by = { seat: "north", name: "Bob" } as const;

  it("plays the replay without saving or counting it, and keeps the first result as the previous one", async () => {
    const service = setup();
    const first = finished();
    service.push(result(first));
    const history = loadSoloData(service.storage);
    fireEvent.click(screen.getByText("Replay"));
    expect(screen.getByText(/Others at the table can watch/)).toBeTruthy();
    fireEvent.click(screen.getByText("Play it yourself"));
    expect(service.sent.at(-1)).toEqual({ type: "playAgain" });

    const original = { contract: first.contract!, score: first.score! };
    const replay = (game: GameState, revision: number): TableView => tableView({ ...table, nextHand: { ready: [], waitingOn: ["north", "east"] }, seats: seatedNorth, revision, playAgain: { by, original }, canPlayAgain: true,
      handInProgress: game.phase !== "complete", game: publicGame(game, ["north"]), ...(game.phase === "complete" ? { revealed: game.initialDeal } : {}) });
    service.push(replay(newGame(), 71));
    expect(screen.queryByLabelText("Hand result")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop replay", hidden: true }));
    expect(service.sent.at(-1)).toEqual({ type: "stopPlayAgain" });

    // The same deal in another contract, so the two results differ.
    const twoSpades = apply(newGame(), { type: "bid", seat: "north", bid: "2spades" }, { type: "bid", seat: "east", bid: "pass" }, { type: "bid", seat: "south", bid: "pass" }, { type: "bid", seat: "west", bid: "pass" });
    service.push(replay(playCards(twoSpades, 52), 130));
    const card = within(await screen.findByLabelText("Hand result", {}, { timeout: 4000 }));
    expect(screen.getByLabelText("Hand result").textContent).toMatch(/First time: 1NT by North · \d+ tricks/);
    expect(card.getByText("Replay · does not count toward your scores")).toBeTruthy();
    expect(loadSoloData(service.storage)).toEqual(history);

    service.push(tableView({ ...table, nextHand: { ready: [], waitingOn: [] }, handNumber: 2, revision: 131, handInProgress: true, game: publicGame(newGame(), ["north"]) }));
    fireEvent.click(screen.getByRole("button", { name: "Previous result", hidden: true }));
    expect(screen.getByLabelText("Previous result").textContent).toContain("1NT by North");
  });

  it("goes straight back to the result when a replay is stopped", () => {
    const service = setup();
    const first = finished();
    service.push(result(first));
    service.push(result(newGame(), { revealed: undefined as never, handInProgress: true, revision: 71, playAgain: { by } }));
    service.push(result(first, { revision: 72 }));
    // No completed trick is held on the table between the two.
    expect(screen.getByLabelText("Hand result")).toBeTruthy();
  });

  it("shows someone else's replay as it is played, but not over an open Expert replay", () => {
    const service = setup();
    const first = finished();
    service.push(result(first));
    fireEvent.click(screen.getByText("Replay"));
    const watching = (game: GameState) => result(first, { canPlayAgain: undefined as never, playAgain: { by: { seat: "east", name: "Ann" }, watch: { game: publicGame(game, ["north", "east", "south", "west"]), seats: { ...seatedNorth, north: bot, east: human("Ann") } } } });
    service.push(watching(newGame()));
    expect(screen.queryByLabelText("Watching Ann replay the hand")).toBeNull();
    fireEvent.click(screen.getByText("Back to result"));
    expect(screen.getByLabelText("Watching Ann replay the hand")).toBeTruthy();
    fireEvent.click(screen.getByText("Ready"));
    expect(service.sent.at(-1)).toEqual({ type: "deal" });
    service.push(watching(finished()));
    expect(within(screen.getByLabelText("Replay result")).getByText("Ann’s replay · does not count")).toBeTruthy();
    fireEvent.click(screen.getByText("Back to result"));
    expect(screen.getByLabelText("Hand result")).toBeTruthy();
    expect(loadSoloData(service.storage).completedHands).toHaveLength(1);
  });
});
