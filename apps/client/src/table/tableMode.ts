/** What the viewer is doing at a table, named in its status card. */
export type TableMode = {
  label: string;
  /** The online table's name, shown after the label, or on its own when that is empty. */
  tableName?: string | undefined;
  /** A dark frame around the screen: the viewer is looking back at a hand, or watching one, and cannot affect it. */
  frame?: "replay" | "watching" | undefined;
};

export type SoloSituation = { reviewing: boolean; benchmarkPractice: boolean; dealtAgain: boolean; againstBots: boolean };

export function soloMode({ reviewing, benchmarkPractice, dealtAgain, againstBots }: SoloSituation): TableMode {
  if (reviewing) return { label: "Review", frame: "replay" };
  if (benchmarkPractice) return { label: "Practice" };
  if (dealtAgain) return { label: "Solo · Deal again" };
  return { label: againstBots ? "Solo" : "Solo · All seats" };
}
