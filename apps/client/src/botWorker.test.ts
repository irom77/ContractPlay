import { RANKS, SUITS, type PublicBid } from "@contractplay/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BotQuestions } from "./botQuestions.js";
import type * as BotWorker from "./botWorker.js";

class FakeWorker extends EventTarget {
  static all: FakeWorker[] = [];
  posted: { id: number; question: { kind: string } }[] = [];
  terminate = vi.fn();
  constructor() { super(); FakeWorker.all.push(this); }
  // As a browser does, refuse anything a worker could not receive.
  postMessage(message: FakeWorker["posted"][number]) { this.posted.push(structuredClone(message)); }
  reply(data: object) { this.dispatchEvent(new MessageEvent("message", { data })); }
}

const hand = RANKS.map((rank) => ({ suit: SUITS[0]!, rank }));
const auction: PublicBid[] = [];
const bid: BotQuestions["bid"] = { config: { skill: "expert", biddingStyle: "SAYC", engine: "sim" }, hand, auction, seat: "north", vulnerability: "None" };
let askBot: typeof BotWorker.askBot;

beforeEach(async () => {
  FakeWorker.all = [];
  vi.stubGlobal("Worker", FakeWorker);
  vi.resetModules();
  ({ askBot } = await import("./botWorker.js"));
});
afterEach(() => vi.unstubAllGlobals());

it("matches each answer to its question, in one worker", async () => {
  const first = askBot("bid", bid), second = askBot("bid", bid);
  const [worker] = FakeWorker.all;
  expect(FakeWorker.all).toHaveLength(1);
  expect(worker!.posted.map(({ question }) => question.kind)).toEqual(["bid", "bid"]);
  worker!.reply({ id: worker!.posted[1]!.id, answer: "2hearts" });
  worker!.reply({ id: worker!.posted[0]!.id, answer: "1hearts" });
  expect(await Promise.all([first, second])).toEqual(["1hearts", "2hearts"]);
});

it("answers by the rules when the worker fails, then starts another", async () => {
  const asked = askBot("bid", bid);
  FakeWorker.all[0]!.dispatchEvent(new Event("error"));
  expect(await asked).toMatch(/^[1-7]spades$/);
  expect(FakeWorker.all[0]!.terminate).toHaveBeenCalled();
  const hint = askBot("bidHint", { hand, auction, seat: "north", style: "SAYC", partnerSkill: "expert", keyCards: true, vulnerability: "None" });
  expect(FakeWorker.all).toHaveLength(2);
  FakeWorker.all[1]!.reply({ id: FakeWorker.all[1]!.posted[0]!.id, error: "no solver" });
  expect((await hint).bid).toMatch(/^[1-7]spades$/);
});

it("answers by the rules where there are no workers", async () => {
  vi.stubGlobal("Worker", undefined);
  expect(await askBot("bid", bid)).toMatch(/^[1-7]spades$/);
});
