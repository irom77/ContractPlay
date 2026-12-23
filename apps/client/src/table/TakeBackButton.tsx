/**
 * Takes back the last call or card. Sits beside the game menu, since it is used often. A counter-clockwise arrow, so it
 * is not mistaken for Reload page. Disabled rather than hidden when there is nothing to take back, so the corner keeps its shape.
 */
export function TakeBackButton({ disabled, title, onTakeBack }: { disabled: boolean; title: string; onTakeBack: () => void }) {
  return <button className="icon-button" type="button" aria-label="Take back" title={`Take back: ${title}`} disabled={disabled} onClick={onTakeBack}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5 4 9.5 8.5 14M4 9.5h10.5a5 5 0 0 1 0 10H9" /></svg>
  </button>;
}
