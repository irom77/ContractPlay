// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CallCheck, CallControls, SeatCall } from "./CallControls.js";
import type { CallView, TableCall } from "./tableCall.js";

afterEach(cleanup);
const bob = { id: "b", seat: "north" as const, name: "Bob", mic: true }, ann = { id: "a", seat: "south" as const, name: "Ann", mic: true };
const base: CallView = { offered: true, phase: "off", people: [], links: {}, talking: [], silenced: [], soundOff: false, soundBlocked: false, mic: true, micLive: true, checking: false, asking: false, microphones: [] };
const on: CallView = { ...base, phase: "on", you: "a", people: [bob, ann], links: { b: "connected" } };
const fake = () => ({ openCheck: vi.fn(), closeCheck: vi.fn(), join: vi.fn(), leave: vi.fn(), setMic: vi.fn(), setSilenced: vi.fn(), setSoundOff: vi.fn(), startMic: vi.fn(), hear: vi.fn(), retry: vi.fn(), dismissNotice: vi.fn(), level: () => 0 });
const show = (view: CallView, canJoin = true) => {
  const call = fake();
  render(<><CallControls call={call as unknown as TableCall} view={view} canJoin={canJoin} /><CallCheck call={call as unknown as TableCall} view={view} /></>);
  return { call, user: userEvent.setup() };
};

describe("CallControls", () => {
  it("shows nothing where calls are not offered, or to someone who cannot join", () => {
    show({ ...base, offered: false });
    expect(screen.queryByRole("group")).toBeNull();
    cleanup();
    show(base, false);
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("offers to join, saying how many are in the call", async () => {
    const { call, user } = show({ ...base, people: [bob] });
    await user.click(screen.getByRole("button", { name: "Join call · 1" }));
    expect(call.openCheck).toHaveBeenCalled();
  });

  it("mutes in one tap, and keeps the rest in a menu", async () => {
    const { call, user } = show(on);
    await user.click(screen.getByRole("button", { name: "Mute your microphone" }));
    expect(call.setMic).toHaveBeenCalledWith(false);
    await user.click(screen.getByRole("button", { name: "Call menu" }));
    await user.click(screen.getByRole("button", { name: "Mute Bob for you" }));
    expect(call.setSilenced).toHaveBeenCalledWith("Bob", true);
    await user.click(screen.getByRole("switch", { name: "Turn off table sound" }));
    expect(call.setSoundOff).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole("button", { name: "Leave call" }));
    expect(call.leave).toHaveBeenCalled();
  });

  it("offers one tap to fix blocked sound, an interrupted microphone and a failed connection", async () => {
    const { call, user } = show({ ...on, soundBlocked: true, micLive: false, links: { b: "failed" } });
    await user.click(screen.getByRole("button", { name: "Tap to hear the table" }));
    await user.click(screen.getByRole("button", { name: "Turn it back on" }));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect([call.hear, call.startMic, call.retry].map((action) => action.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("says who is in the call before joining, and offers to just listen without a microphone", async () => {
    const { call, user } = show({ ...base, people: [bob, ann], checking: true, micLive: false, micProblem: "blocked" });
    expect(screen.getByText(/Bob and Ann are in the call/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("blocking the microphone");
    await user.click(screen.getByRole("button", { name: "Just listen" }));
    expect(call.join).toHaveBeenCalled();
  });
});

describe("SeatCall", () => {
  it.each([
    ["talking", { ...on, talking: ["b"] }], ["microphone on", on], ["muted", { ...on, people: [{ ...bob, mic: false }, ann] }],
    ["muted", { ...on, silenced: ["Bob"] }], ["reconnecting", { ...on, links: { b: "reconnecting" as const } }]
  ])("shows %s", (state, view) => {
    render(<SeatCall view={view} seat="north" />);
    expect(screen.getByRole("img", { name: `In the call, ${state}` })).toBeTruthy();
  });

  it("shows nothing at a seat that is not in the call", () => {
    render(<SeatCall view={on} seat="east" />);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
