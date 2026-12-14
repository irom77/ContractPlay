// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { soloScreens } from "../mocks/scenarios.js";
import { ExpertReplay } from "./ExpertReplay.js";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const data = soloScreens.find(s => s.id === "solo-result")!.build();
if (data.kind !== "solo") throw Error();
const game = data.data.currentGame!;
const click = (name: string) => fireEvent.click(screen.getByText(name));

it("pauses, steps across trick boundaries and stops at the comparison", async () => {
  vi.useFakeTimers();
  render(<ExpertReplay game={game} bottomSeat="north" onBack={vi.fn()} />);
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
});

it("allows leaving while preparing", () => {
  const back = vi.fn();
  render(<ExpertReplay game={game} bottomSeat="north" onBack={back} />);
  click("Back to result");
  expect(back).toHaveBeenCalledOnce();
});
