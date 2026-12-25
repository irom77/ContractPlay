// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallClientMessage, CallPerson, CallSignal } from "@contractplay/protocol";
import { FakePeerConnection, stubCalling } from "./fakeRtc.js";
import { CONNECT_WAIT_MS, DROP_WAIT_MS, MAX_REPAIRS, OFFER_WAIT_MS } from "./callPeer.js";
import { RETURN_MS, TableCall } from "./tableCall.js";

const me = "8888888888888888", low = "1111111111111111", high = "ffffffffffffffff";
const person = (id: string, seat: CallPerson["seat"], name: string, mic = true): CallPerson => ({ id, seat, name, mic });
const ann = person(me, "south", "Ann"), bob = person(low, "north", "Bob"), cat = person(high, "east", "Cat");
const ice = { type: "callIce" as const, iceServers: [{ urls: "turn:x", username: "u", credential: "p" }], renewMs: 45 * 60_000 };
const flush = () => vi.advanceTimersByTimeAsync(0);

let media: ReturnType<typeof stubCalling>;
beforeEach(() => { vi.useFakeTimers(); media = stubCalling(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function setup() {
  const sent: CallClientMessage[] = [], data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  const call = new TableCall((message) => void sent.push(message), storage);
  call.receive({ type: "callRoster", people: [] });
  const signals = () => sent.flatMap((message) => message.type === "callSignal" ? [message] : []);
  return { call, sent, storage, signals, count: (type: string) => sent.filter((message) => message.type === type).length };
}
async function inCall(people: CallPerson[] = [ann, bob]) {
  const all = setup();
  all.call.openCheck(); await flush();
  all.call.join();
  all.call.receive(ice);
  all.call.receive({ type: "callRoster", you: me, people });
  await flush();
  return all;
}
const last = () => FakePeerConnection.all.at(-1)!;
/** The other side answers the last offer and the connection comes up. */
async function answer(all: ReturnType<typeof setup>, from: string) {
  const offer = all.signals().filter(({ to, data }) => to === from && "description" in data).at(-1)!;
  all.call.receive({ type: "callSignal", from, data: { link: offer.data.link!, description: { type: "answer", sdp: "answer", round: round(offer) } } });
  await flush();
  last().become("connected");
}
const round = (message: { data: CallSignal }) => "description" in message.data ? message.data.description.round : NaN;

describe("joining", () => {
  it("uses no microphone until the player opens the check screen, and stops it if they decide not to join", async () => {
    const { call, sent } = setup();
    expect(media.getUserMedia).not.toHaveBeenCalled();
    call.openCheck(); await flush();
    expect(call.view()).toMatchObject({ checking: true, micLive: true });
    call.closeCheck();
    expect(media.tracks[0]!.readyState).toBe("ended");
    expect(sent).toEqual([]);
  });

  it("joins only when the player says so, and remembers the microphone choice", async () => {
    const { call, sent, storage } = setup();
    call.openCheck(); await flush();
    call.setMic(false);
    expect(media.tracks[0]!.readyState).toBe("ended");
    call.join();
    expect(sent).toEqual([{ type: "callJoin", callId: expect.stringMatching(/^[a-f0-9]{32}$/), mic: false }]);
    call.leave();
    new TableCall(() => {}, storage).openCheck();
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("can join to listen when the browser blocks the microphone", async () => {
    const { call, sent } = setup();
    media.getUserMedia.mockRejectedValueOnce(Object.assign(new Error(), { name: "NotAllowedError" }));
    call.openCheck(); await flush();
    expect(call.view()).toMatchObject({ micProblem: "blocked", micLive: false });
    call.join();
    expect(sent.at(-1)).toMatchObject({ type: "callJoin", mic: false });
  });

  it("explains a refusal and gives the microphone back", async () => {
    const { call } = setup();
    call.openCheck(); await flush();
    call.join();
    call.receive({ type: "callRefused", reason: "limit" });
    expect(call.view()).toMatchObject({ phase: "off", notice: expect.stringContaining("paused until next month") });
    expect(media.tracks[0]!.readyState).toBe("ended");
  });

  it("gives up when nothing answers", async () => {
    const { call, sent } = setup();
    call.join();
    await vi.advanceTimersByTimeAsync(21_000);
    expect(call.view()).toMatchObject({ phase: "off", notice: expect.stringContaining("could not connect") });
    expect(sent.at(-1)).toEqual({ type: "callLeave" });
  });
});

describe("connections", () => {
  it("uses only the relay, and exactly one side offers", async () => {
    const all = await inCall([ann, bob, cat]);
    expect(FakePeerConnection.all).toHaveLength(1);
    expect(last().config).toEqual({ iceServers: ice.iceServers, iceTransportPolicy: "relay" });
    expect(last().sending).toBe(media.tracks[0]);
    expect(all.signals()).toEqual([{ type: "callSignal", to: low, data: { link: expect.any(String), description: { type: "offer", sdp: "offer", round: 1 } } }]);
    all.call.receive({ type: "callSignal", from: high, data: { link: "abcd1234", description: { type: "offer", sdp: "offer", round: 1 } } });
    await flush();
    expect(all.signals().at(-1)).toEqual({ type: "callSignal", to: high, data: { link: "abcd1234", description: { type: "answer", sdp: "answer", round: 1 } } });
    expect(last().sending).toBe(media.tracks[0]);
  });

  it("asks for an offer that never came, and starts over when the other page has lost its half", async () => {
    const all = await inCall([ann, cat]);
    await vi.advanceTimersByTimeAsync(OFFER_WAIT_MS);
    expect(all.signals()).toEqual([{ type: "callSignal", to: high, data: { restart: true } }]);
    const other = await inCall([ann, bob]);
    await answer(other, low);
    other.call.receive({ type: "callSignal", from: low, data: { restart: true } });
    await flush();
    expect(FakePeerConnection.all).toHaveLength(2);
  });

  it("ignores messages for a connection that has been replaced", async () => {
    const { call } = await inCall([ann, cat]);
    call.receive({ type: "callSignal", from: high, data: { link: "aaaaaaaa", description: { type: "offer", sdp: "offer", round: 1 } } });
    call.receive({ type: "callSignal", from: high, data: { link: "bbbbbbbb", description: { type: "offer", sdp: "offer", round: 1 } } });
    call.receive({ type: "callSignal", from: high, data: { link: "aaaaaaaa", candidate: { candidate: "old" } } });
    call.receive({ type: "callSignal", from: high, data: { link: "bbbbbbbb", candidate: { candidate: "new" } } });
    await flush();
    expect(last().candidates).toEqual([{ candidate: "new" }]);
    expect(FakePeerConnection.all[0]!.connectionState).toBe("closed");
  });

  it("repairs a broken connection, then starts over, then says it failed until the player tries again", async () => {
    const all = await inCall();
    await answer(all, low);
    expect(all.call.view().links).toEqual({ [low]: "connected" });
    last().become("disconnected");
    expect(all.call.view().links).toEqual({ [low]: "reconnecting" });
    await vi.advanceTimersByTimeAsync(DROP_WAIT_MS);
    expect(last().restarts).toBe(1);
    await vi.advanceTimersByTimeAsync(CONNECT_WAIT_MS);
    expect(FakePeerConnection.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(CONNECT_WAIT_MS * MAX_REPAIRS);
    expect(all.call.view().links).toEqual({ [low]: "failed" });
    all.call.retry(); await flush();
    await answer(all, low);
    expect(all.call.view().links).toEqual({ [low]: "connected" });
  });

  it("renews relay passwords and moves the running connection to the new ones", async () => {
    const all = await inCall();
    await answer(all, low);
    await vi.advanceTimersByTimeAsync(44 * 60_000);
    expect(all.count("callRefresh")).toBe(0);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(all.count("callRefresh")).toBeGreaterThan(0);
    all.call.receive({ ...ice, iceServers: [{ urls: "turn:x", username: "new", credential: "p" }] });
    await flush();
    expect(last().config.iceServers).toEqual([{ urls: "turn:x", username: "new", credential: "p" }]);
    expect(last().restarts).toBe(1);
    expect(FakePeerConnection.all).toHaveLength(1);
  });
});

describe("both sides renewing at once", () => {
  it("does not take the answer to an earlier offer for the answer to the latest one", async () => {
    const all = await inCall();
    await answer(all, low);
    all.call.receive(ice);
    all.call.receive({ type: "callSignal", from: low, data: { link: all.signals()[0]!.data.link!, restart: true } });
    await flush();
    const [, second, third] = all.signals().filter(({ data }) => "description" in data);
    const reply = async (offer: typeof second, sdp: string) => {
      all.call.receive({ type: "callSignal", from: low, data: { link: offer!.data.link!, description: { type: "answer", sdp, round: round(offer!) } } });
      await flush();
    };
    await reply(second, "to the second");
    expect(last().signalingState).toBe("have-local-offer");
    await reply(third, "to the third");
    expect(last().remoteDescription).toMatchObject({ sdp: "to the third" });
    expect(FakePeerConnection.all).toHaveLength(1);
  });
});

describe("people coming and going", () => {
  it("holds a dropped player's place for a while, but not one who hung up", async () => {
    const all = await inCall([ann, bob]);
    await answer(all, low);
    all.call.receive({ type: "callRoster", you: me, people: [ann] });
    expect(all.call.view()).toMatchObject({ links: { [low]: "reconnecting" }, people: [{ name: "Ann" }, { name: "Bob" }] });
    await vi.advanceTimersByTimeAsync(RETURN_MS - 1000);
    all.call.receive({ type: "callRoster", you: me, people: [ann, bob] });
    await vi.advanceTimersByTimeAsync(RETURN_MS);
    expect(all.call.view().links).toEqual({ [low]: "connected" });
    all.call.receive({ type: "callRoster", you: me, people: [ann], left: [low] });
    expect(all.call.view()).toMatchObject({ links: {}, people: [{ name: "Ann" }] });
    expect(last().connectionState).toBe("closed");
  });

  it("takes its place back after the table connection dropped, keeping the sound", async () => {
    const all = await inCall();
    await answer(all, low);
    const first = all.sent[0];
    all.call.connected(false); all.call.connected(true);
    all.call.receive({ type: "callRoster", people: [bob] });
    all.call.receive({ type: "callRoster", people: [bob] });
    expect(all.sent.filter(({ type }) => type === "callJoin")).toEqual([first, first]);
    expect(last().connectionState).toBe("connected");
    all.call.receive({ type: "callRefused", reason: "unavailable" });
    expect(all.call.view().phase).toBe("on");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(all.count("callJoin")).toBe(3);
  });

  it("stops everything when the call ends, and does not come back by itself", async () => {
    const all = await inCall();
    all.call.receive({ type: "callEnded", reason: "paused" });
    expect(all.call.view()).toMatchObject({ phase: "off", links: {}, notice: expect.stringContaining("paused") });
    expect([last().connectionState, media.tracks[0]!.readyState]).toEqual(["closed", "ended"]);
    all.call.receive({ type: "callRoster", people: [] });
    await vi.advanceTimersByTimeAsync(3 * 60 * 60_000);
    expect(all.count("callJoin")).toBe(1);
    expect(all.count("callRefresh")).toBe(0);
  });

  it("shows who is talking, and silences one person even after their page reloads", async () => {
    const all = await inCall();
    await answer(all, low);
    await vi.advanceTimersByTimeAsync(400);
    Object.assign(last(), { energy: 0.01, seconds: 0.4 });
    await vi.advanceTimersByTimeAsync(400);
    Object.assign(last(), { energy: 0.02, seconds: 0.8 });
    await vi.advanceTimersByTimeAsync(400);
    expect(all.call.view().talking).toEqual([low]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(all.call.view().talking).toEqual([]);
    const sounds: HTMLAudioElement[] = [];
    const Original = Audio;
    vi.stubGlobal("Audio", class { constructor() { const sound = new Original(); sounds.push(sound); return sound; } });
    all.call.setSilenced("Bob", true);
    all.call.receive({ type: "callRoster", you: me, people: [ann, person("2222222222222222", "north", "Bob")], left: [low] });
    expect(sounds.map(({ muted }) => muted)).toEqual([true]);
    all.call.setSilenced("Bob", false);
    expect(sounds[0]!.muted).toBe(false);
    all.call.setSoundOff(true);
    expect(sounds[0]!.muted).toBe(true);
  });
});

describe("the microphone in a call", () => {
  it("tells the others when the player mutes", async () => {
    const { call, sent } = await inCall();
    call.setMic(false);
    expect(media.tracks[0]).toMatchObject({ enabled: false, readyState: "live" });
    expect(sent.at(-1)).toEqual({ type: "callState", mic: false });
    call.setMic(true);
    expect(sent.at(-1)).toEqual({ type: "callState", mic: true });
  });

  it("shows an iPad interruption as muted, and restores the microphone once the page is back", async () => {
    const { call, sent } = await inCall();
    const [track] = media.tracks;
    track!.muted = true; track!.onmute!();
    expect(sent.at(-1)).toEqual({ type: "callState", mic: false });
    expect(call.view()).toMatchObject({ mic: true, micLive: false });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    track!.readyState = "ended"; track!.onended!(); await flush();
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange")); await flush();
    expect(call.view().micLive).toBe(true);
    expect(sent.filter(({ type }) => type === "callState").at(-1)).toEqual({ type: "callState", mic: true });
    expect(last().sending).toBe(media.tracks[1]);
  });

  it("does not turn a muted microphone back on after an interruption", async () => {
    const { call } = await inCall();
    call.setMic(false);
    media.tracks[0]!.readyState = "ended";
    document.dispatchEvent(new Event("visibilitychange")); await flush();
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
  });
});
