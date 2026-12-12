import { useState } from "react";
import { createPortal } from "react-dom";

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div className="about-backdrop brand-backdrop" onClick={onClose} onKeyDown={(event) => {
      if (event.key === "Escape") onClose();
    }}>
      <section className="about-dialog" role="dialog" aria-modal="true" aria-label="ContractPlay" onClick={(event) => event.stopPropagation()}>
        <span className="brand-mark" aria-hidden="true">C</span>
        <h2>ContractPlay</h2>
        <p className="about-version">Version {__CONTRACTPLAY_VERSION__}</p>
        <p>Play, learn, and review contract bridge.</p>
        <button className="primary-button" type="button" autoFocus onClick={onClose}>Close</button>
      </section>
    </div>, document.body
  );
}

export function ContractPlayBrand() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="brand" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span className="brand-mark" aria-hidden="true">C</span>ContractPlay
    </button>
    {open && <AboutDialog onClose={() => setOpen(false)} />}
  </>;
}
