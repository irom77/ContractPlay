import { describe, expect, it } from "vitest";
import { summarizeRubber } from "@contractplay/core";
import { afterOnePassedOut, fourHumans, othersReady, send, sendOk, tableWithBots } from "./test-helpers.js";
import { summaryOf, viewFor } from "./view.js";
import type { TableState } from "./state.js";

const limit = (t: TableState, maxHands: number | null) =>
  ({ type: "setRubberLimit" as const, maxHands, revision: t.revision, handNumber: t.handNumber });
const answer = (id: number, approve = true) => ({ type: "answerRubberLimit" as const, id, approve });

describe("changing the online rubber limit", () => {
  it("lets any seated player change it directly before the first deal", () => {
    const t = fourHumans();
    expect(send(t, "outside", limit(t, 4)).refused).toBe("not-allowed");
    expect(summaryOf(sendOk(t, "p1", limit(t, 5))).maxHands).toBe(5);
    expect(send(t, "p0", limit(t, 101)).refused).toBe("not-allowed");
    expect(send(fourHumans("duplicate"), "p0", limit(t, 4)).refused).toBe("not-allowed");
    const changed = sendOk(t, "p0", limit(t, 4));
    expect(summaryOf(changed).maxHands).toBe(4);
    expect(sendOk(changed, "p0", { type: "deal" }).rubber?.maxHands).toBe(4);
  });

  it("counts passed-out deals and requires each seated human exactly once", () => {
    const start = afterOnePassedOut("rubber");
    expect(send(start, "p0", limit(start, 1)).refused).toBe("not-allowed");
    let t = sendOk(start, "p0", limit(start, 2));
    const id = t.limitVote!.id;
    expect(viewFor(t, "p1").limitVote).toEqual({ id, required: 4, approved: 1, voted: false, maxHands: 2 });
    expect(send(t, "outside", answer(id)).refused).toBeTruthy();
    t = sendOk(t, "p1", answer(id));
    t = sendOk(t, "p1", answer(id));
    t = sendOk(t, "p2", answer(id));
    expect(t.rubber?.maxHands).toBeUndefined();
    t = sendOk(t, "p3", answer(id));
    expect(t.limitVote).toBeUndefined();
    expect(t.rubber?.maxHands).toBe(2);
    expect(t.rubber?.hands).toEqual(start.rubber?.hands);
  });

  it("lets a player who is not the host propose a change, which the host must approve", () => {
    const start = afterOnePassedOut("rubber");
    let t = sendOk(start, "p2", limit(start, 4));
    expect(t.rubber?.maxHands).toBeUndefined();
    expect(viewFor(t, "p2").limitVote).toMatchObject({ approved: 1, required: 4, voted: true });
    expect(viewFor(t, "p0").limitVote).toMatchObject({ voted: false });
    expect(send(t, "p0", limit(t, 6)).refused).toBe("not-allowed");
    const { id } = t.limitVote!;
    for (const player of ["p0", "p1", "p3"]) t = sendOk(t, player, answer(id));
    expect(t.rubber?.maxHands).toBe(4);
  });

  it("rejects stale votes and cancels pending votes when players leave", () => {
    let t = afterOnePassedOut("rubber");
    t = sendOk(t, "p0", limit(t, 6));
    const id = t.limitVote!.id;
    t = sendOk(t, "p1", answer(id, false));
    expect(t.limitVote).toBeUndefined();
    t = sendOk(t, "p0", limit(t, 7));
    expect(send(t, "p1", answer(id)).refused).toBe("stale");
    t = sendOk(t, "p2", { type: "leave" });
    expect(t.limitVote).toBeUndefined();
    expect(t.rubber?.maxHands).toBeUndefined();
  });

  it("does not require bots to approve", () => {
    const t = sendOk(tableWithBots(), "alice", { type: "deal" });
    const changed = sendOk(t, "alice", limit(t, 6));
    expect(changed.rubber?.maxHands).toBe(6);
    expect(sendOk(changed, "alice", limit(changed, null)).rubber?.maxHands).toBeUndefined();
  });

  it("keeps a settled draw intact when the host removes the next limit", () => {
    const start = afterOnePassedOut("rubber");
    const t = { ...start, rubber: { ...start.rubber!, maxHands: 1 } };
    const changed = sendOk(t, "p0", limit(t, null));
    expect(summarizeRubber(changed.rubber!).wonOn).toBe("hand-1");
    expect(summaryOf(changed).maxHands).toBeUndefined();
    const next = sendOk(othersReady(changed, "p0"), "p0", { type: "deal" });
    expect(next.rubber?.maxHands).toBeUndefined();
    expect(next.rubber?.hands).toEqual([]);
  });
});
