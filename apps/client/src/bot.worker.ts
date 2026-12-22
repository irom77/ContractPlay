import type { DoubleDummySolver } from "@contractplay/core";
import { Dds, loadDds } from "bridge-dds";
import { answerQuestion, type BotQuestion } from "./botQuestions.js";
import { ddsBoard, ddsScores } from "./botSolverDeal.js";

/**
 * Runs the `sim` engine off the page: dealing likely layouts, finishing auctions on them and solving them with DDS.
 * Each batch of layouts gets a time budget for solving; past it the bot decides on the layouts solved, or by its rules.
 */
const SOLVING_BUDGET_MS = 1200;
let loading: Promise<Dds> | undefined;

const solver: DoubleDummySolver = {
  async scoreCards(positions, options) {
    const dds = await (loading ??= loadDds().then((module) => new Dds(module)));
    const started = performance.now();
    return positions.map((position) => performance.now() - started > SOLVING_BUDGET_MS ? undefined
      : new Map(ddsScores(dds.SolveBoardPBN(ddsBoard(position), -1, options?.best ? 1 : 3, 1))));
  }
};

self.addEventListener("message", (event: MessageEvent<Readonly<{ id: number; question: BotQuestion }>>) => {
  const { id, question } = event.data;
  answerQuestion(question, solver).then((answer) => self.postMessage({ id, answer }))
    .catch((error: unknown) => self.postMessage({ id, error: error instanceof Error ? error.message : String(error) }));
});
