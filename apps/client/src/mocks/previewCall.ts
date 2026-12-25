import { SEATS } from "@contractplay/core";
import type { CallPerson, TableView } from "@contractplay/protocol";
import type { CallView, VoiceCall } from "../call/tableCall.js";

/** The call as a preview starts it; people are named by their seat (`you`, `talking`, `links`). */
export type PreviewVoice = Partial<Omit<CallView, "offered" | "people" | "you">>;

/**
 * A table call for the UI previews: every button answers, but it never opens the microphone or a connection.
 * Everyone else at the table is in the call, and West is muted. Starting with a notice means calls are stopped:
 * nobody is in one, and joining shows the notice again.
 */
export class PreviewCall implements VoiceCall {
  private current: CallView;
  private readonly listeners = new Set<() => void>();
  private readonly people: readonly CallPerson[];
  private readonly own: CallPerson | undefined;
  private readonly stopped: string | undefined;

  constructor(table: TableView, voice: PreviewVoice = {}) {
    const everyone = SEATS.flatMap((seat): CallPerson[] => {
      const info = table.seats[seat];
      return info.kind === "human" ? [{ id: seat, seat, name: info.name, mic: seat !== "west" }] : [];
    });
    this.own = everyone.find(({ seat }) => seat === table.yourSeat);
    this.stopped = voice.notice;
    this.people = this.stopped ? [] : everyone.filter((person) => person !== this.own);
    this.current = { offered: true, phase: "off", people: [], links: {}, talking: [], silenced: [], soundOff: false, soundBlocked: false, mic: true, micLive: false,
      checking: false, asking: false, microphones: [{ id: "built-in", label: "Built-in microphone" }, { id: "headset", label: "Headset" }], microphone: "built-in" };
    this.set({ ...voice, links: { ...Object.fromEntries(this.people.map(({ id }) => [id, "connected"])), ...voice.links } });
  }

  readonly view = (): CallView => this.current;
  readonly subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(change: Partial<CallView>): void {
    const next = { ...this.current, ...change };
    const inCall = next.phase === "on" && this.own;
    this.current = { ...next, you: inCall ? inCall.id : undefined,
      people: inCall ? [...this.people, { ...inCall, mic: next.mic && next.micLive }] : this.people };
    for (const listener of this.listeners) listener();
  }

  // The previews' table connection has nothing to say about the call.
  receive(): void {}
  connected(): void {}
  reset(): void {}

  openCheck(): void { this.set({ checking: true, notice: undefined, ...(this.current.phase === "off" ? { micLive: this.current.mic } : {}) }); }
  closeCheck(): void { this.set({ checking: false }); }
  join(): void { this.set(this.stopped ? { checking: false, notice: this.stopped } : { checking: false, phase: "on", micLive: this.current.mic }); }
  leave(): void { this.set({ phase: "off", micProblem: undefined, checking: false }); }
  setMic(mic: boolean): void { this.set({ mic, micLive: mic, micProblem: undefined }); }
  startMic(): Promise<void> { this.setMic(true); return Promise.resolve(); }
  chooseMicrophone(microphone: string): void { this.set({ microphone }); }
  setSoundOff(soundOff: boolean): void { this.set({ soundOff }); }
  setSilenced(name: string, silent: boolean): void {
    this.set({ silenced: silent ? [...this.current.silenced, name] : this.current.silenced.filter((other) => other !== name) });
  }
  hear(): void { this.set({ soundBlocked: false }); }
  retry(): void { this.set({ links: Object.fromEntries(this.people.map(({ id }) => [id, "connected"])) }); }
  dismissNotice(): void { this.set({ notice: undefined }); }
  /** A made-up voice for the level bar. */
  level(): number { return 0.35 + 0.25 * Math.sin(Date.now() / 250); }
}
