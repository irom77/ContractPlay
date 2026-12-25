import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_BYTES, MAX_SIGNAL_BYTES, parseClientMessage } from "./index.js";

const parse = (message: unknown) => parseClientMessage(JSON.stringify(message));
const to = "0123456789abcdef", link = "ab12cd34";
const relay = "candidate:1 1 udp 41 104.30.1.2 50000 typ relay raddr 203.0.113.7 rport 61000 generation 0";

describe("call messages", () => {
  it.each([
    { type: "callJoin", callId: "a".repeat(32), mic: true }, { type: "callState", mic: false }, { type: "callRefresh" }, { type: "callLeave" },
    { type: "callSignal", to, data: { restart: true } }, { type: "callSignal", to, data: { link, restart: true } },
    { type: "callSignal", to, data: { link, description: { type: "offer", sdp: "v=0\r\na=mid:0\r\n", round: 1 } } }
  ])("accepts %j", (message) => expect(parse(message)).toEqual(message));

  it.each([
    { type: "callJoin", callId: "short", mic: true }, { type: "callJoin", callId: "a".repeat(32) }, { type: "callState", mic: "yes" },
    { type: "callSignal", to: "everyone", data: { restart: true } }, { type: "callSignal", to, data: {} }, { type: "callSignal", to, data: { restart: false } },
    { type: "callSignal", to, data: { description: { type: "offer", sdp: "v=0", round: 1 } } }, { type: "callSignal", to, data: { link: "BAD", restart: true } },
    { type: "callSignal", to, data: { link, description: { type: "rollback", sdp: "", round: 1 } } },
    { type: "callSignal", to, data: { link, description: { type: "answer", sdp: "v=0" } } }
  ])("rejects %j", (message) => expect(parse(message)).toBeUndefined());

  it("drops fields it does not know", () =>
    expect(parse({ type: "callState", mic: true, seat: "north" })).toEqual({ type: "callState", mic: true }));

  it("lets only signals exceed the usual message size, up to their own limit", () => {
    const offer = (length: number) => parse({ type: "callSignal", to, data: { link, description: { type: "offer", sdp: "a".repeat(length), round: 1 } } });
    expect(offer(MAX_MESSAGE_BYTES)).toBeDefined();
    expect(offer(MAX_SIGNAL_BYTES)).toBeUndefined();
    expect(parse({ type: "callState", mic: true, pad: "a".repeat(MAX_MESSAGE_BYTES) })).toBeUndefined();
  });

  it("never passes on a player's own address", () => {
    expect(parse({ type: "callSignal", to, data: { link, candidate: { candidate: relay, sdpMid: "0", sdpMLineIndex: 0 } } }))
      .toEqual({ type: "callSignal", to, data: { link, candidate: { candidate: "candidate:1 1 udp 41 104.30.1.2 50000 typ relay raddr 0.0.0.0 rport 9 generation 0", sdpMid: "0", sdpMLineIndex: 0 } } });
    for (const candidate of ["candidate:1 1 udp 41 203.0.113.7 50000 typ host", "candidate:1 1 udp 41 203.0.113.7 5 typ srflx raddr 10.0.0.2 rport 9", `${relay}\r\na=candidate:1 1 udp 41 203.0.113.7 5 typ host`]) {
      expect(parse({ type: "callSignal", to, data: { link, candidate: { candidate } } })).toBeUndefined();
    }
    const sdp = `v=0\r\na=${relay}\na=candidate:2 1 udp 41 203.0.113.7 5 typ host\ra=candidate:3 1 udp 41 203.0.113.8 5 typ srflx\r\na=mid:0\r\n`;
    const text = JSON.stringify(parse({ type: "callSignal", to, data: { link, description: { type: "answer", sdp, round: 1 } } }));
    expect(text).not.toContain("203.0.113");
    expect(text).toContain("typ relay raddr 0.0.0.0");
    expect(text).toContain("a=mid:0");
  });
});
