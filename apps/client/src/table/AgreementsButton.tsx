/**
 * Opens the leads and carding question. Beside Take back, so declarer finds it without opening the menu: there from the
 * opening lead until play ends, and dimmed while it is not declarer's side's turn. The defender who owes a reply gets it in gold.
 */
export function AgreementsButton({ replying = false, disabled, onOpen }: { replying?: boolean; disabled: boolean; onOpen: () => void }) {
  const label = replying ? "Explain leads and carding" : "Ask about leads and carding";
  return <button className={`icon-button agreements-button${replying ? " replying" : ""}`} type="button" aria-label={label} title={label} disabled={disabled} onClick={onOpen}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3.5h16a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5h-8L7 21.5v-4H4A1.5 1.5 0 0 1 2.5 16V5A1.5 1.5 0 0 1 4 3.5ZM9.6 8.2a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.8-1.2 1.6M12 14.6v.1" /></svg>
  </button>;
}
