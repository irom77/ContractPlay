import { vi } from "vitest";

/** Stand-ins for the browser's calling features, for tests. */
export class FakeTrack {
  enabled = true; muted = false; readyState = "live"; kind = "audio";
  onmute: (() => void) | null = null; onunmute: (() => void) | null = null; onended: (() => void) | null = null;
  stop() { this.readyState = "ended"; }
  getSettings() { return { deviceId: "mic-1" }; }
}

export class FakePeerConnection {
  static all: FakePeerConnection[] = [];
  connectionState = "new"; signalingState = "stable";
  localDescription: { type: string; sdp: string } | null = null; remoteDescription: { type: string; sdp: string } | null = null;
  onicecandidate: ((event: unknown) => void) | null = null; ontrack: ((event: unknown) => void) | null = null; onconnectionstatechange: (() => void) | null = null;
  candidates: unknown[] = []; restarts = 0; sending: unknown = null; energy = 0; seconds = 0;
  private transceivers: unknown[] = [];
  constructor(public config: { iceServers: unknown[]; iceTransportPolicy: string }) { FakePeerConnection.all.push(this); }
  private addAudio() {
    const transceiver = { direction: "recvonly", receiver: { track: { kind: "audio" } }, sender: { replaceTrack: async (track: unknown) => { this.sending = track; } } };
    this.transceivers.push(transceiver);
    return transceiver;
  }
  addTransceiver() { return this.addAudio(); }
  getTransceivers() { return this.transceivers; }
  async createOffer({ iceRestart }: { iceRestart?: boolean }) { if (iceRestart) this.restarts += 1; return { type: "offer", sdp: "offer" }; }
  async createAnswer() { return { type: "answer", sdp: "answer" }; }
  async setLocalDescription(description: { type: string; sdp: string }) { this.localDescription = description; this.signalingState = description.type === "offer" ? "have-local-offer" : "stable"; }
  async setRemoteDescription(description: { type: string; sdp: string }) {
    this.remoteDescription = description; this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
    if (!this.transceivers.length) this.addAudio();
  }
  async addIceCandidate(candidate: unknown) { this.candidates.push(candidate); }
  setConfiguration(config: { iceServers: unknown[]; iceTransportPolicy: string }) { this.config = config; }
  async getStats() { return new Map([["in", { type: "inbound-rtp", kind: "audio", totalAudioEnergy: this.energy, totalSamplesDuration: this.seconds }]]); }
  close() { this.connectionState = "closed"; }
  become(state: string) { this.connectionState = state; this.onconnectionstatechange?.(); }
}

export function stubCalling() {
  FakePeerConnection.all = [];
  const tracks: FakeTrack[] = [];
  const getUserMedia = vi.fn<(constraints: unknown) => Promise<unknown>>(async () => { const track = new FakeTrack(); tracks.push(track); return { getAudioTracks: () => [track] }; });
  vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
  vi.stubGlobal("MediaStream", class { constructor(readonly tracks: unknown[]) {} });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia, enumerateDevices: async () => [] } });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
  return { tracks, getUserMedia };
}
