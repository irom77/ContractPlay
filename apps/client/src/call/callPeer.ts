import type { CallSignal, IceServer } from "@contractplay/protocol";

export type LinkState = "connecting" | "connected" | "reconnecting" | "failed";

/** How long the answering side waits for an offer before asking for one. */
export const OFFER_WAIT_MS = 4000;
/** How long a connection may stay broken, or take to connect, before it is repaired. */
export const DROP_WAIT_MS = 4000;
export const CONNECT_WAIT_MS = 10_000;
export const MAX_REPAIRS = 6;

const newLink = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * The sound connection to one other person. One side always makes the offer, so two offers can never cross; the other
 * asks it to connect again when something breaks. Only the relay is used, so neither learns the other's address.
 */
export class CallPeer {
  readonly audio = new Audio();
  state: LinkState = "connecting";
  private pc: RTCPeerConnection | undefined;
  private link: string | undefined;
  private chain: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private repairs = 0;
  /** Numbers this side's offers. Both sides may ask for new paths at once, and only the answer to the latest offer fits. */
  private round = 0;
  private closed = false;
  private energy: { sum: number; seconds: number } | undefined;

  constructor(private readonly offers: boolean, private readonly host: {
    ice(): IceServer[]; track(): MediaStreamTrack | undefined;
    signal(data: CallSignal): void; changed(): void; soundBlocked(): void;
  }) {
    this.audio.autoplay = true;
    this.audio.setAttribute("playsinline", "");
    if (offers) this.run(() => this.connectAnew());
    else this.wait(OFFER_WAIT_MS);
  }

  /** Steps run one after another: an answer or candidate must not overtake the description before it. */
  private run(step: () => Promise<void>): void {
    this.chain = this.chain.then(async () => {
      if (this.closed) return;
      try { await step(); } catch { if (!this.closed) this.wait(1000); }
    });
  }

  private setState(state: LinkState): void {
    if (this.closed || this.state === state) return;
    this.state = state;
    this.host.changed();
  }

  private wait(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.repair(), ms);
  }

  private repair(): void {
    if (this.closed || this.pc?.connectionState === "connected") return;
    this.repairs += 1;
    if (this.repairs > MAX_REPAIRS) return this.setState("failed");
    // First find a new path for the same connection. If that is not enough, the other page may have lost its half: start over.
    const link = this.repairs === 1 && this.pc?.remoteDescription ? this.link : undefined;
    if (!this.offers) this.host.signal({ ...(link ? { link } : {}), restart: true });
    else this.run(() => link ? this.offer(true) : this.connectAnew());
    this.wait(CONNECT_WAIT_MS);
  }

  private create(link: string): RTCPeerConnection {
    this.pc?.close();
    const pc = new RTCPeerConnection({ iceServers: this.host.ice(), iceTransportPolicy: "relay" });
    this.pc = pc;
    this.link = link;
    this.energy = undefined;
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate || this.pc !== pc) return;
      const { candidate: text, sdpMid, sdpMLineIndex, usernameFragment } = candidate;
      this.host.signal({ link, candidate: { candidate: text, ...(sdpMid === null ? {} : { sdpMid }), ...(sdpMLineIndex === null ? {} : { sdpMLineIndex }),
        ...(usernameFragment ? { usernameFragment } : {}) } });
    };
    pc.ontrack = ({ track }) => {
      if (this.pc !== pc) return;
      this.audio.srcObject = new MediaStream([track]);
      this.play();
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc || this.closed) return;
      if (pc.connectionState === "connected") {
        clearTimeout(this.timer);
        this.repairs = 0;
        this.setState("connected");
      } else if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
        if (this.state === "connected") this.setState("reconnecting");
        this.wait(pc.connectionState === "failed" ? 500 : DROP_WAIT_MS);
      }
    };
    return pc;
  }

  private async connectAnew(): Promise<void> {
    const pc = this.create(newLink());
    await pc.addTransceiver("audio", { direction: "sendrecv" }).sender.replaceTrack(this.host.track() ?? null);
    await this.offer(false);
    this.wait(CONNECT_WAIT_MS);
  }

  private async offer(iceRestart: boolean): Promise<void> {
    const pc = this.pc, link = this.link;
    if (!pc || !link) return;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart }));
    this.round += 1;
    this.host.signal({ link, description: { type: "offer", sdp: pc.localDescription!.sdp, round: this.round } });
  }

  take(data: CallSignal): void {
    this.run(async () => {
      if ("restart" in data) {
        if (!this.offers) return;
        return data.link && data.link === this.link ? this.offer(true) : this.connectAnew();
      }
      if ("candidate" in data) { if (data.link === this.link) await this.pc?.addIceCandidate(data.candidate).catch(() => { /* For a path already given up. */ }); return; }
      if (data.description.type === "answer") {
        if (this.offers && data.link === this.link && data.description.round === this.round && this.pc?.signalingState === "have-local-offer") await this.pc.setRemoteDescription(data.description);
        return;
      }
      if (this.offers) return;
      const pc = data.link === this.link && this.pc ? this.pc : this.create(data.link);
      await pc.setRemoteDescription(data.description);
      for (const transceiver of pc.getTransceivers()) if (transceiver.receiver.track.kind === "audio") {
        transceiver.direction = "sendrecv";
        await transceiver.sender.replaceTrack(this.host.track() ?? null);
      }
      await pc.setLocalDescription(await pc.createAnswer());
      this.host.signal({ link: data.link, description: { type: "answer", sdp: pc.localDescription!.sdp, round: data.description.round } });
      if (pc.connectionState !== "connected") this.wait(CONNECT_WAIT_MS);
    });
  }

  /** New relay passwords: move to them before the old ones stop working. */
  renew(): void {
    this.run(async () => {
      if (!this.pc) return;
      this.pc.setConfiguration({ iceServers: this.host.ice(), iceTransportPolicy: "relay" });
      if (this.offers) await this.offer(true);
      else if (this.link) this.host.signal({ link: this.link, restart: true });
    });
  }

  /** The page is visible again, or the player asked: repair now rather than when a timer next fires. */
  retry(): void {
    this.play();
    if (this.pc?.connectionState === "connected") return;
    this.repairs = 0;
    if (this.state === "failed") this.setState("reconnecting");
    this.repair();
  }

  setTrack(track: MediaStreamTrack | undefined): void {
    this.run(async () => {
      for (const { sender, receiver } of this.pc?.getTransceivers() ?? []) if (receiver.track.kind === "audio") await sender.replaceTrack(track ?? null);
    });
  }

  play(): void {
    if (!this.audio.srcObject) return;
    this.audio.play()?.catch((error: unknown) => { if (!this.closed && error instanceof Error && error.name === "NotAllowedError") this.host.soundBlocked(); });
  }

  /** How loud this person has been since the last look, from 0 to 1. */
  async loudness(): Promise<number> {
    if (this.state !== "connected" || !this.pc) return 0;
    let now: { sum: number; seconds: number } | undefined;
    (await this.pc.getStats()).forEach((report: { type: string; kind?: string; totalAudioEnergy?: number; totalSamplesDuration?: number }) => {
      if (report.type === "inbound-rtp" && report.kind === "audio") now = { sum: report.totalAudioEnergy ?? 0, seconds: report.totalSamplesDuration ?? 0 };
    });
    const before = this.energy;
    this.energy = now;
    return before && now && now.seconds > before.seconds ? Math.sqrt(Math.max(0, now.sum - before.sum) / (now.seconds - before.seconds)) : 0;
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.pc?.close();
    this.audio.pause();
    this.audio.srcObject = null;
  }
}
