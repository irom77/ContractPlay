import { describe, expect, it } from "vitest";
import { loadReplayFrequency, replayFrequencyLabel, saveReplayFrequency } from "./replayFrequency.js";

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("replay frequency preference", () => {
  it("defaults to every second hand and remembers a selected frequency", () => {
    const storage = new MemoryStorage();
    expect(loadReplayFrequency(storage)).toBe(2);
    saveReplayFrequency(storage, 4);
    expect(loadReplayFrequency(storage)).toBe(4);
  });

  it("uses the default for invalid values or unavailable storage", () => {
    const storage = new MemoryStorage();
    storage.values.set("contractplay.replayFrequency", "99");
    expect(loadReplayFrequency(storage)).toBe(2);
    expect(loadReplayFrequency({ getItem() { throw new Error("blocked"); } })).toBe(2);
    expect(() => saveReplayFrequency({ setItem() { throw new Error("full"); } }, 3)).not.toThrow();
  });

  it("labels the never option clearly", () => {
    expect(replayFrequencyLabel(0)).toBe("Never");
    expect(replayFrequencyLabel(2)).toBe("1 in 2");
  });
});
