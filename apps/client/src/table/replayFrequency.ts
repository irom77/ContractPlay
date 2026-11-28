import type { ReplayFrequency } from "@contractplay/protocol";

export type { ReplayFrequency } from "@contractplay/protocol";
export const replayFrequencyStorageKey = "contractplay.replayFrequency";
export const replayFrequencies: readonly ReplayFrequency[] = [2, 3, 4, 0];

export function loadReplayFrequency(storage: Pick<Storage, "getItem"> | undefined): ReplayFrequency {
  try {
    const value = storage?.getItem(replayFrequencyStorageKey);
    if (value === "0" || value === "2" || value === "3" || value === "4") return Number(value) as ReplayFrequency;
  } catch { /* use the default when storage is unavailable */ }
  return 2;
}

export function saveReplayFrequency(storage: Pick<Storage, "setItem"> | undefined, value: ReplayFrequency): void {
  try { storage?.setItem(replayFrequencyStorageKey, String(value)); } catch { /* the choice just won't be remembered */ }
}

export function replayFrequencyLabel(value: ReplayFrequency): string {
  return value === 0 ? "Never" : `1 in ${value}`;
}
