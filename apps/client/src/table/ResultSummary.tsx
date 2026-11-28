import type { ContractScore } from "@contractplay/core";
import type { PbnMetadata } from "@contractplay/persistence";
import type { HandRecord } from "@contractplay/core";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Made or down, the tricks taken against the tricks needed, and the over- or undertricks. */
export function ContractOutcome({ score }: { score: ContractScore }) {
  const made = score.undertricks === 0;
  return <p className={`contract-outcome ${made ? "outcome-made" : "outcome-down"}`}>
    <strong>{made ? "Made" : `Down ${score.undertricks}`}</strong>
    <span>{score.tricksTaken} of {score.tricksRequired} tricks needed</span>
    <span>{made ? (score.overtricks ? plural(score.overtricks, "overtrick") : "exactly") : plural(score.undertricks, "undertrick")}</span>
  </p>;
}

/** Persistent result status shown on the result panel, including flags added by future record formats. */
export function HandRecordFlags({ metadata, record }: { metadata?: PbnMetadata | undefined; record?: HandRecord | undefined }) {
  const tags = metadata?.tags ?? [];
  const invalidated = metadata?.invalidated || record?.invalidated || tags.some((tag) => tag.name.toLowerCase() === "invalidated" && tag.value.toLowerCase() === "yes");
  const flags = [...new Set([...(metadata?.flags ?? []), ...(record?.flags ?? []), ...tags.filter((tag) => tag.name.toLowerCase() === "flag").map((tag) => tag.value)])];
  if (!invalidated && flags.length === 0) return null;
  return <p className="hand-record-flags" role="status" aria-label="Hand record flags">{invalidated ? <strong>Invalidated</strong> : null}{flags.map((flag) => <span key={flag}>{flag}</span>)}</p>;
}
