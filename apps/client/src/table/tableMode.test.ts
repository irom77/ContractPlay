import { describe, expect, it } from "vitest";
import { soloMode } from "./tableMode.js";

const playing = { reviewing: false, benchmarkPractice: false, dealtAgain: false, againstBots: true };

describe("soloMode", () => {
  it("names each way of playing, without a frame", () => {
    expect(soloMode(playing)).toEqual({ label: "Solo" });
    expect(soloMode({ ...playing, againstBots: false })).toEqual({ label: "Solo · All seats" });
    expect(soloMode({ ...playing, dealtAgain: true })).toEqual({ label: "Solo · Deal again" });
    expect(soloMode({ ...playing, benchmarkPractice: true })).toEqual({ label: "Practice" });
  });

  it("frames a review, whatever hand is still on the table behind it", () => {
    expect(soloMode({ reviewing: true, benchmarkPractice: false, dealtAgain: true, againstBots: false })).toEqual({ label: "Review", frame: "replay" });
  });
});
