import type { StorageLike } from "@contractplay/persistence";

export type MicProblem = "blocked" | "missing" | "failed";
const KEY = "contractplay.call";

/** The last choices on this device: whether to join with the microphone on, and which one. */
export type CallPreferences = { mic: boolean; deviceId?: string };
export function loadCallPreferences(storage: StorageLike): CallPreferences {
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? "{}") as Partial<CallPreferences>;
    return { mic: saved.mic !== false, ...(typeof saved.deviceId === "string" ? { deviceId: saved.deviceId } : {}) };
  } catch { return { mic: true }; }
}
export function saveCallPreferences(storage: StorageLike, preferences: CallPreferences): void {
  try { storage.setItem(KEY, JSON.stringify(preferences)); } catch { /* Remembered for this visit only. */ }
}

export async function captureMicrophone(deviceId?: string): Promise<{ track: MediaStreamTrack } | { problem: MicProblem }> {
  try {
    // `ideal`, so a microphone since unplugged falls back to another instead of failing.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: {
      echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { ideal: deviceId } } : {}) } });
    const track = stream.getAudioTracks()[0];
    return track ? { track } : { problem: "missing" };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { problem: name === "NotAllowedError" || name === "SecurityError" ? "blocked" : name === "NotFoundError" ? "missing" : "failed" };
  }
}

export async function listMicrophones(): Promise<{ id: string; label: string }[]> {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter(({ kind, deviceId, label }) => kind === "audioinput" && deviceId && label)
      .map(({ deviceId, label }) => ({ id: deviceId, label }));
  } catch { return []; }
}
