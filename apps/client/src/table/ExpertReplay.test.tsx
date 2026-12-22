// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { soloScreens } from "../mocks/scenarios.js";
import { applyAction } from "@contractplay/core";
import { buildExpertReplay } from "../expertReplay.js";
import { ExpertReplay } from "./ExpertReplay.js";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const data = soloScreens.find(s => s.id === "solo-result")!.build();
if (data.kind !== "solo") throw Error();
const game = data.data.currentGame!;
const click = (name: string) => fireEvent.click(screen.getByText(name));

it("pauses, steps across trick boundaries and stops at the comparison and restarts on Auto-play", async () => {
  vi.useFakeTimers();
  render(<ExpertReplay game={game} bottomSeat="north" onBack={vi.fn()} />);
  click("Replay original contract");
  await act(async () => vi.runAllTimersAsync());
  expect(screen.getByText("Prev").hasAttribute("disabled")).toBe(true);
  click("Auto-play");
  act(() => vi.advanceTimersByTime(999));
  click("Pause");
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.getByText("Card 0 of 52")).toBeTruthy();
  click("Auto-play");
  for (let i = 0; i < 4; i++) click("Next");
  const trick = () => screen.getByLabelText("Current trick");
  expect(trick().children).toHaveLength(4);
  const cards = trick().textContent;
  click("Next");
  click("Prev");
  expect(trick().textContent).toBe(cards);
  click("Auto-play");
  for (let i = 4; i < 52; i++) act(() => vi.advanceTimersByTime(2000));
  expect(screen.getByText("Next").hasAttribute("disabled")).toBe(true);
  expect(screen.getByText(/Declarer took/)).toBeTruthy();
  click("Prev");
  expect(screen.getByText("Card 51 of 52")).toBeTruthy();
  click("Next");
  click("Auto-play");
  expect(screen.getByText("Card 0 of 52")).toBeTruthy();
  expect(screen.queryByText(/Declarer took/)).toBeNull();
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByText("Card 1 of 52")).toBeTruthy();
});

it("allows leaving while preparing", () => {
  const back = vi.fn();
  render(<ExpertReplay game={game} bottomSeat="north" onBack={back} />);
  click("Replay original contract");
  click("Back to result");
  expect(back).toHaveBeenCalledOnce();
});

it("offers a way back after a failed reconstruction", async () => {
  const back = vi.fn();
  render(<ExpertReplay game={{ ...game, history: { actions: [], cursor: 0 } }} bottomSeat="north" onBack={back} />);
  click("Replay original contract");
  await screen.findByText("Unable to prepare this replay.");
  click("Back to result");
  expect(back).toHaveBeenCalledOnce();
});

it.each([-1, 0, 1])("compares Expert tricks against a claimed result with difference %i", async diff => {
  const frames = await buildExpertReplay(game, new AbortController().signal);
  const taken = frames[52]!.score!.tricksTaken;
  const original = taken - diff;
  const lead = frames[0]!;
  const claim = applyAction(lead, { type: "claim", seat: lead.currentActor, tricks: 13 - original });
  if (!claim.ok) throw Error(claim.error.message);
  vi.useFakeTimers();
  render(<ExpertReplay game={claim.state} bottomSeat="north" onBack={vi.fn()} />);
  click("Replay original contract");
  await act(async () => vi.runAllTimersAsync());
  click("Auto-play");
  for (let i = 0; i < 52; i++) act(() => vi.advanceTimersByTime(2000));
  const result = (count: number) => count === 10 ? "=" : count > 10 ? "+" + (count - 10) : String(count - 10);
  expect(screen.getByText(`Original ${original} (${result(original)})`)).toBeTruthy();
  expect(screen.getByText(`Experts ${taken} (${result(taken)})`)).toBeTruthy();
  expect(screen.getByText("Declarer took " + (diff === 0 ? "the same number of tricks" : diff > 0 ? "1 more trick" : "1 fewer trick"))).toBeTruthy();
});

it("waits for the viewer before playing the Expert auction", async () => {
  const before = structuredClone(game);
  render(<ExpertReplay game={game} bottomSeat="north" onBack={vi.fn()} />);
  const backInPanel = () => expect(screen.getByText("Back to result").closest(".expert-options")).toBeTruthy();
  backInPanel();
  click("Rebid with Expert bots");
  await screen.findByLabelText("Expert calls");
  backInPanel();
  expect(screen.queryByText("Card 0 of 52")).toBeNull();
  click("Play Expert contract");
  await screen.findByText("Card 0 of 52");
  expect(game).toEqual(before);
});

it("keeps auto-play running when its button also dismisses the bidding history", async () => {
  vi.useFakeTimers();
  render(<ExpertReplay game={game} bottomSeat="north" onBack={vi.fn()} />);
  click("Replay original contract");
  await act(async () => vi.runAllTimersAsync());
  const contract = () => screen.getByRole("button", { name: /auction, \d+ calls/, hidden: true });
  fireEvent.click(contract());
  expect(contract().getAttribute("aria-expanded")).toBe("true");
  click("Auto-play");
  expect(contract().getAttribute("aria-expanded")).toBe("false");
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByText("Card 1 of 52")).toBeTruthy();
});
