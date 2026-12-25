import type { StorageLike } from "@contractplay/persistence";
import type { CallClientMessage, CallEndReason, CallPerson, CallRefusal, CallServerMessage, IceServer } from "@contractplay/protocol";
import { CallPeer, type LinkState } from "./callPeer.js";
import { captureMicrophone, listMicrophones, loadCallPreferences, saveCallPreferences, type CallPreferences, type MicProblem } from "./microphone.js";

/** How long someone whose table connection dropped keeps their place, and their sound, before they count as gone. */
export const RETURN_MS = 15_000;
const JOIN_WAIT_MS = 20_000;
const REJOIN_MS = 10_000;
const TALK_CHECK_MS = 400;
const TALK_HOLD_MS = 900;
const TALK_LOUDNESS = 0.01;

const PAUSED = "Voice is paused until next month. The card game is not affected.";
/** What a player reads when their call ends without them leaving it. */
export const callEndText: Record<CallEndReason, string | undefined> = {
  "other-device": "You joined the call on another device.",
  "left-seat": "You left the call because you no longer have a seat.",
  paused: "An admin has paused voice calls. The card game is not affected.", limit: PAUSED, "not-allowed": "You can no longer use calls."
};
const refusalText: Record<CallRefusal, string> = {
  "not-allowed": "Take a seat to join the call.", "too-many": "Too many tries. Wait a while, then join again.",
  paused: "An admin has paused voice calls. The card game is not affected.", limit: PAUSED,
  unavailable: "The call could not connect. The card game is not affected."
};

export type CallView = {
  /** The server offers calls to this player at this table. */
  offered: boolean;
  phase: "off" | "joining" | "on";
  /** Everyone in the call, including those briefly gone (their link is "reconnecting"). */
  people: readonly CallPerson[];
  you?: string | undefined;
  links: Readonly<Record<string, LinkState>>;
  talking: readonly string[];
  /** Names this player has silenced for themselves; ids change when a page reloads. */
  silenced: readonly string[];
  soundOff: boolean;
  /** The browser wants a tap before it plays sound. */
  soundBlocked: boolean;
  /** The player wants to be heard; `micLive` is whether the microphone is really working. */
  mic: boolean; micLive: boolean; micProblem?: MicProblem | undefined;
  /** The check screen is open; `asking` while the browser waits for the player's permission. */
  checking: boolean; asking: boolean;
  microphones: readonly { id: string; label: string }[]; microphone?: string | undefined;
  notice?: string | undefined;
};

const off: CallView = { offered: false, phase: "off", people: [], links: {}, talking: [], silenced: [], soundOff: false, soundBlocked: false,
  mic: true, micLive: false, checking: false, asking: false, microphones: [] };

/** What the table's screens use of a call; the UI previews supply their own. */
export type VoiceCall = Pick<TableCall, keyof TableCall>;

/**
 * One table's voice call, outside React so that sound carries on while the table's screens change. It hears about the
 * call from the table connection and never touches the game.
 */
export class TableCall {
  private current: CallView = off;
  private readonly listeners = new Set<() => void>();
  private readonly peers = new Map<string, CallPeer>();
  private readonly missing = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly heard = new Map<string, number>();
  /** This page's secret; it proves a returning page is the same member. */
  private readonly callId = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  private ice: IceServer[] = [];
  private renewAt = Infinity;
  private track: MediaStreamTrack | undefined;
  private capture = 0;
  /** A `callJoin` is on its way on this connection. */
  private asked = false;
  private retries = 0;
  private timers: ReturnType<typeof setInterval>[] = [];
  private joinTimer: ReturnType<typeof setTimeout> | undefined;
  private wakeLock: { release(): Promise<void> } | undefined;
  private meter: { context: AudioContext; analyser: AnalyserNode; track: MediaStreamTrack } | undefined;
  private preferences: CallPreferences;

  constructor(private readonly send: (message: CallClientMessage) => void, private readonly storage: StorageLike) {
    this.preferences = loadCallPreferences(storage);
  }

  readonly view = (): CallView => this.current;
  readonly subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(change: Partial<CallView>): void {
    this.current = { ...this.current, ...change };
    for (const listener of this.listeners) listener();
  }

  // ---------- The check screen ----------

  openCheck(): void {
    const inCall = this.current.phase !== "off";
    this.set({ checking: true, notice: undefined, ...(inCall ? {} : { mic: this.preferences.mic, micProblem: undefined }) });
    if (this.current.mic && !this.live()) void this.startMic();
    else void this.findMicrophones();
  }

  closeCheck(): void {
    this.set({ checking: false });
    this.stopMeter();
    if (this.current.phase === "off") this.stopMic();
  }

  // ---------- Joining and leaving ----------

  join(): void {
    if (this.current.phase !== "off") return this.closeCheck();
    this.preferences = { ...this.preferences, mic: this.current.mic };
    saveCallPreferences(this.storage, this.preferences);
    this.set({ checking: false, phase: "joining", notice: undefined });
    this.stopMeter();
    this.ask();
    this.joinTimer = setTimeout(() => { if (this.current.phase === "joining") { this.send({ type: "callLeave" }); this.stop(refusalText.unavailable); } }, JOIN_WAIT_MS);
    document.addEventListener("visibilitychange", this.onVisible);
    this.keepAwake();
    this.timers = [setInterval(() => void this.listen(), TALK_CHECK_MS),
      // Asked again every minute until it is answered.
      setInterval(() => { if (Date.now() >= this.renewAt) this.send({ type: "callRefresh" }); }, 60_000)];
  }

  leave(): void {
    if (this.current.phase !== "off") this.send({ type: "callLeave" });
    this.stop();
  }

  private ask(): void {
    this.asked = true;
    this.send({ type: "callJoin", callId: this.callId, mic: this.heardNow() });
  }

  /** Ends the call on this page: every connection, the microphone and the timers. */
  private stop(notice?: string): void {
    for (const id of [...this.peers.keys()]) this.drop(id);
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    clearTimeout(this.joinTimer);
    document.removeEventListener("visibilitychange", this.onVisible);
    this.stopMeter();
    this.stopMic();
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = undefined;
    this.renewAt = Infinity;
    this.retries = 0;
    this.asked = false;
    this.set({ phase: "off", you: undefined, links: {}, talking: [], soundBlocked: false, micProblem: undefined, checking: false, notice,
      people: this.current.people.filter(({ id }) => id !== this.current.you && !this.missing.has(id)) });
    for (const timer of this.missing.values()) clearTimeout(timer);
    this.missing.clear();
  }

  // ---------- From the table connection ----------

  /** The table connection opened or broke. Sound does not pass through it, so the call goes on meanwhile. */
  connected(open: boolean): void {
    if (!open) this.asked = false;
  }

  /** The page now shows another table, or none. */
  reset(): void {
    this.leave();
    this.set({ ...off, mic: this.preferences.mic });
  }

  receive(message: CallServerMessage): void {
    if (message.type === "callRoster") return this.roster(message);
    if (this.current.phase === "off") return;
    switch (message.type) {
      case "callIce": {
        clearTimeout(this.joinTimer);
        this.retries = 0;
        this.ice = message.iceServers;
        this.renewAt = Date.now() + message.renewMs;
        this.set({ phase: "on" });
        for (const peer of this.peers.values()) peer.renew();
        return;
      }
      case "callSignal": return this.peers.get(message.from)?.take(message.data);
      case "callEnded": return this.stop(callEndText[message.reason]);
      case "callRefused": {
        // Coming back after a dropped connection: the sound may still be fine, so try a few more times.
        if (message.reason === "unavailable" && this.current.phase === "on" && this.retries < 3) {
          this.retries += 1;
          this.joinTimer = setTimeout(() => { if (this.current.phase === "on") this.ask(); }, REJOIN_MS);
          return;
        }
        return this.stop(refusalText[message.reason]);
      }
    }
  }

  private roster({ people, you, left = [] }: Extract<CallServerMessage, { type: "callRoster" }>): void {
    const { phase } = this.current;
    // Not in the roster though this page is in the call: the table connection was replaced. Take the place back.
    if (phase !== "off" && !you && !this.asked) this.ask();
    if (phase === "off" || (phase === "joining" && !you)) return this.set({ offered: true, people });
    if (you) this.asked = false;
    const here = new Set(people.map(({ id }) => id));
    const own = you ?? this.current.you;
    if (you) for (const { id } of people) if (id !== you) {
      clearTimeout(this.missing.get(id));
      this.missing.delete(id);
      if (!this.peers.has(id)) this.peers.set(id, this.connect(id, you > id));
    }
    for (const id of this.peers.keys()) {
      if (here.has(id)) continue;
      if (left.includes(id)) this.drop(id);
      else if (!this.missing.has(id)) this.missing.set(id, setTimeout(() => { this.drop(id); this.showLinks(); }, RETURN_MS));
    }
    const waiting = this.current.people.filter(({ id, seat }) => this.missing.has(id) && !people.some((person) => person.seat === seat));
    this.set({ offered: true, you: own, people: [...people, ...waiting] });
    this.applySound();
    this.showLinks();
    this.tellMic();
  }

  // ---------- People ----------

  private connect(id: string, offers: boolean): CallPeer {
    const peer = new CallPeer(offers, {
      ice: () => this.ice, track: () => this.live(),
      signal: (data) => this.send({ type: "callSignal", to: id, data }),
      changed: () => this.showLinks(), soundBlocked: () => this.set({ soundBlocked: true })
    });
    return peer;
  }

  private drop(id: string): void {
    this.peers.get(id)?.close();
    this.peers.delete(id);
    this.heard.delete(id);
    clearTimeout(this.missing.get(id));
    if (this.missing.delete(id)) this.set({ people: this.current.people.filter((person) => person.id !== id) });
  }

  private showLinks(): void {
    this.set({ links: Object.fromEntries([...this.peers].map(([id, peer]) => [id, this.missing.has(id) ? "reconnecting" : peer.state])) });
  }

  private async listen(): Promise<void> {
    const now = Date.now();
    await Promise.all([...this.peers].map(async ([id, peer]) => { if (await peer.loudness().catch(() => 0) > TALK_LOUDNESS) this.heard.set(id, now); }));
    const talking = [...this.peers.keys()].filter((id) => now - (this.heard.get(id) ?? 0) < TALK_HOLD_MS);
    if (talking.join() !== this.current.talking.join()) this.set({ talking });
  }

  setSoundOff(soundOff: boolean): void { this.set({ soundOff }); this.applySound(); }
  setSilenced(name: string, silent: boolean): void {
    this.set({ silenced: silent ? [...this.current.silenced, name] : this.current.silenced.filter((other) => other !== name) });
    this.applySound();
  }
  private applySound(): void {
    for (const { id, name } of this.current.people) {
      const peer = this.peers.get(id);
      if (peer) peer.audio.muted = this.current.soundOff || this.current.silenced.includes(name);
    }
  }
  /** From a tap, which lets the browser play sound. */
  hear(): void { this.set({ soundBlocked: false }); for (const peer of this.peers.values()) peer.play(); }
  retry(): void { for (const peer of this.peers.values()) if (peer.state === "failed") peer.retry(); }
  dismissNotice(): void { this.set({ notice: undefined }); }

  // ---------- The microphone ----------

  private live(): MediaStreamTrack | undefined { return this.track?.readyState === "live" ? this.track : undefined; }
  private heardNow(): boolean { const track = this.live(); return this.current.mic && !!track && !track.muted; }

  setMic(mic: boolean): void {
    this.set({ mic, micProblem: undefined });
    if (this.current.phase === "off") { if (mic) void this.startMic(); else this.stopMic(); return; }
    const track = this.live();
    if (track) track.enabled = mic;
    if (mic && !track) void this.startMic();
    this.tellMic();
  }

  chooseMicrophone(id: string): void {
    this.preferences = { ...this.preferences, deviceId: id };
    saveCallPreferences(this.storage, this.preferences);
    this.set({ mic: true });
    void this.startMic();
  }

  async startMic(): Promise<void> {
    const request = ++this.capture;
    this.set({ asking: true, micProblem: undefined });
    // iPadOS allows one capture at a time, so the old one goes first.
    this.release();
    const result = await captureMicrophone(this.preferences.deviceId);
    const wanted = request === this.capture && (this.current.checking || this.current.phase !== "off");
    if (!wanted) { if ("track" in result) result.track.stop(); if (request === this.capture) this.set({ asking: false }); return; }
    if ("problem" in result) { this.set({ asking: false, micProblem: result.problem, micLive: false }); this.tellMic(); return; }
    const { track } = result;
    this.track = track;
    track.enabled = this.current.mic;
    // iPadOS mutes or ends capture for a phone call, Siri or another app.
    track.onmute = track.onunmute = () => { if (this.track === track) this.tellMic(); };
    track.onended = () => { if (this.track === track) { this.tellMic(); this.recover(); } };
    this.set({ asking: false, microphone: track.getSettings?.().deviceId });
    for (const peer of this.peers.values()) peer.setTrack(track);
    this.tellMic();
    await this.findMicrophones();
  }

  private async findMicrophones(): Promise<void> { this.set({ microphones: await listMicrophones() }); }

  private release(): void {
    const track = this.track;
    this.track = undefined;
    track?.stop();
  }

  private stopMic(): void {
    this.capture += 1;
    this.release();
    this.set({ micLive: false, asking: false });
  }

  /** Shows whether the microphone works, and tells the others when that differs from what they see. */
  private tellMic(): void {
    const live = !!this.live() && !this.track!.muted;
    if (live !== this.current.micLive) this.set({ micLive: live });
    if (this.current.phase !== "on") return;
    const known = this.current.people.find(({ id }) => id === this.current.you);
    if (known && known.mic !== this.heardNow()) {
      this.set({ people: this.current.people.map((person) => person === known ? { ...person, mic: this.heardNow() } : person) });
      this.send({ type: "callState", mic: this.heardNow() });
    }
  }

  private recover(): void {
    if (this.current.phase === "off" || document.visibilityState !== "visible") return;
    if (this.current.mic && !this.current.asking && !this.live() && this.current.micProblem !== "blocked") void this.startMic();
  }

  /** Back from another app or a locked screen: capture, connections and the wake lock may all be gone. */
  private readonly onVisible = (): void => {
    if (document.visibilityState !== "visible") return;
    this.recover();
    for (const peer of this.peers.values()) peer.retry();
    if (Date.now() >= this.renewAt) this.send({ type: "callRefresh" });
    this.keepAwake();
  };

  /** A sleeping screen ends the call on an iPad. */
  private keepAwake(): void {
    void navigator.wakeLock?.request("screen").then((lock) => {
      if (this.current.phase === "off") void lock.release().catch(() => {}); else this.wakeLock = lock;
    }).catch(() => { /* Not supported or not allowed; the call still works. */ });
  }

  /** The player's own loudness for the check screen, from 0 to 1. */
  level(): number {
    const track = this.live();
    if (!track || typeof AudioContext === "undefined") return 0;
    if (this.meter?.track !== track) {
      this.stopMeter();
      const context = new AudioContext(), analyser = context.createAnalyser();
      context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
      this.meter = { context, analyser, track };
    }
    if (this.meter!.context.state === "suspended") void this.meter!.context.resume();
    const samples = new Float32Array(this.meter!.analyser.fftSize);
    this.meter!.analyser.getFloatTimeDomainData(samples);
    return Math.min(1, Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length) * 6);
  }
  private stopMeter(): void { void this.meter?.context.close().catch(() => {}); this.meter = undefined; }
}
