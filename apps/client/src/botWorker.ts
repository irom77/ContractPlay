import { answerQuestion, type BotAnswers, type BotQuestion, type BotQuestions } from "./botQuestions.js";

/** The `sim` bots' Web Worker: a decision by simulation is worked out there from start to finish, so it never blocks the table. */
type Answer = BotAnswers[keyof BotAnswers];
type Reply = Readonly<{ id: number; answer?: Answer; error?: string }>;
type Waiting = Readonly<{ resolve: (answer: Answer) => void; reject: (error: Error) => void }>;

let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, Waiting>();

function getWorker(): Worker {
  if (worker) return worker;
  const instance = new Worker(new URL("./bot.worker.ts", import.meta.url), { type: "module" });
  instance.addEventListener("message", (event: MessageEvent<Reply>) => {
    const { id, answer, error } = event.data;
    const result = waiting.get(id);
    if (!result) return;
    waiting.delete(id);
    if (answer) result.resolve(answer);
    else result.reject(new Error(error ?? "The bot worker returned no answer"));
  });
  const fail = () => {
    const error = new Error("The bot worker failed");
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

/** Asks the `sim` engine. Should the worker fail, the page answers by the rules, which takes no simulation. */
export async function askBot<Kind extends keyof BotQuestions>(kind: Kind, details: BotQuestions[Kind]): Promise<BotAnswers[Kind]> {
  const question = { kind, ...details } as unknown as BotQuestion;
  const answer = await new Promise<Answer>((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ id, question });
    } catch (cause) {
      waiting.delete(id);
      reject(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }).catch(() => answerQuestion(question));
  return answer as BotAnswers[Kind];
}
