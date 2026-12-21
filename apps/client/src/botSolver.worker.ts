import { Dds, loadDds } from "bridge-dds";
import { ddsScores, type DdsBoard } from "./botSolverDeal.js";

/**
 * Solves the bots' sampled layouts with DDS, one after another, until the time budget runs out; a layout past the
 * budget comes back as null and the bot decides on the layouts solved (or plays its rules card).
 */
type Request = Readonly<{ id: number; boards: readonly DdsBoard[]; budgetMs: number; best?: boolean }>;
let solver: Promise<Dds> | undefined;

self.addEventListener("message", (event: MessageEvent<Request>) => {
  const { id, boards, budgetMs, best } = event.data;
  void (solver ??= loadDds().then((module) => new Dds(module))).then((dds) => {
    const started = performance.now();
    const scores = boards.map((board) => performance.now() - started > budgetMs ? null : ddsScores(dds.SolveBoardPBN(board, -1, best ? 1 : 3, 1)));
    self.postMessage({ id, scores });
  }).catch((error: unknown) => {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  });
});
