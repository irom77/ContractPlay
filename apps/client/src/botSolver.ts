import type { DoubleDummySolver } from "@contractplay/core";
import { ddsBoard } from "./botSolverDeal.js";

/**
 * The `sim` bots' double-dummy solver in the browser: WASM DDS in its own Web Worker, so solving never blocks the
 * table or the par analysis. Each decision gets a time budget; past it the bot plays on fewer layouts or by the rules.
 */
export const BOT_SOLVER_BUDGET_MS = 1200;

type Reply = Readonly<{ id: number; scores?: ([string, number][] | null)[]; error?: string }>;
type Waiting = { resolve: (scores: (ReadonlyMap<string, number> | undefined)[]) => void; reject: (error: Error) => void };

let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, Waiting>();

function getWorker(): Worker {
  if (worker) return worker;
  const instance = new Worker(new URL("./botSolver.worker.ts", import.meta.url), { type: "module" });
  instance.addEventListener("message", (event: MessageEvent<Reply>) => {
    const result = waiting.get(event.data.id);
    if (!result) return;
    waiting.delete(event.data.id);
    if (event.data.scores) result.resolve(event.data.scores.map((scores) => scores ? new Map(scores) : undefined));
    else result.reject(new Error(event.data.error ?? "The bot solver returned no scores"));
  });
  const fail = () => {
    const error = new Error("The bot solver worker failed");
    for (const result of waiting.values()) result.reject(error);
    waiting.clear();
    instance.terminate();
    if (worker === instance) worker = undefined;
  };
  instance.addEventListener("error", fail);
  instance.addEventListener("messageerror", fail);
  worker = instance;
  return instance;
}

export function browserDoubleDummy(budgetMs = BOT_SOLVER_BUDGET_MS): DoubleDummySolver {
  return {
    scoreCards(positions, options) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        try {
          getWorker().postMessage({ id, boards: positions.map(ddsBoard), budgetMs, best: options?.best ?? false });
        } catch (cause) {
          waiting.delete(id);
          reject(cause instanceof Error ? cause : new Error(String(cause)));
        }
      });
    }
  };
}
