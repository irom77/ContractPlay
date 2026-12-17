import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { isTauri } from "@tauri-apps/api/core";
import changes from "../../../CHANGES.md?raw";

export const ReleasePreview = createContext<"read" | "unread" | "available" | undefined>(undefined);

// Native modals make the gallery controls inert and can capture navigation keys.
export function usePreviewMode() {
  return useContext(ReleasePreview) !== undefined;
}

const seenKey = "contractplay.seenRelease";
const version = __CONTRACTPLAY_VERSION__;
const highlights = changes.split(/^## /m).slice(1, 7).flatMap(section => {
  const [heading, ...lines] = section.split("\n");
  const summary = lines.find(line => line.startsWith("- "));
  return heading && /^\d+\.\d+\.\d+ - /.test(heading) && summary
    ? [{ heading, summary: summary.slice(2).replace(/\*\*|`/g, "") }] : [];
});

function unreadRelease() {
  try { return localStorage.getItem(seenKey) !== version; }
  catch { return true; }
}

function useAvailableUpdate(preview: boolean) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (preview || !import.meta.env.PROD || isTauri()) return;
    const controller = new AbortController();
    async function check() {
      if (document.hidden) return;
      try {
        const response = await fetch("./version.json", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const latest: unknown = await response.json();
        if (typeof latest === "string" && /^\d+\.\d+\.\d+$/.test(latest)) {
          setAvailable(latest.localeCompare(version, "en", { numeric: true }) > 0);
        }
      } catch { /* The installed notes are still available offline. */ }
    }
    void check();
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 15 * 60_000);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [preview]);
  return available;
}

export function AboutDialog({ onClose, onRefresh }: { onClose: () => void; onRefresh?: () => void }) {
  const preview = useContext(ReleasePreview);
  useEffect(() => {
    if (preview) return;
    try { localStorage.setItem(seenKey, version); }
    catch { /* Storage may be disabled. */ }
  }, [preview]);
  return createPortal(
    <div className="about-backdrop brand-backdrop" onClick={onClose} onKeyDown={(event) => {
      if (event.key === "Escape") onClose();
    }}>
      <section className="about-dialog release-dialog" role="dialog" aria-modal="true" aria-label="ContractPlay" onClick={(event) => event.stopPropagation()}>
        <span className="brand-mark" aria-hidden="true">C</span>
        <h2>ContractPlay</h2>
        <p className="about-version">Version {__CONTRACTPLAY_VERSION__}</p>
        <p>Play, learn, and review contract bridge.</p>
        {onRefresh && <button type="button" className="primary-button" onClick={onRefresh}>Refresh to load the latest version</button>}
        <div className="release-notes" tabIndex={0}>
          <h3>What’s new</h3>
          {highlights.map(({ heading, summary }) => <article key={heading}>
            <strong>{heading}</strong>
            <p>{summary}</p>
          </article>)}
        </div>
        <button className="primary-button" type="button" autoFocus onClick={onClose}>Close</button>
      </section>
    </div>, document.body
  );
}

export function ContractPlayBrand() {
  const [open, setOpen] = useState(false);
  const preview = useContext(ReleasePreview);
  const [unread, setUnread] = useState(() => preview ? preview === "unread" : unreadRelease());
  const [mockUpdate, setMockUpdate] = useState(preview === "available");
  const available = useAvailableUpdate(!!preview) || mockUpdate;
  function refresh() {
    if (!preview) return window.location.reload();
    setMockUpdate(false);
    setOpen(false);
    setUnread(true);
  }
  const badge = available ? "Update available" : unread ? "What’s new" : undefined;
  return <>
    <button type="button" className="brand" aria-haspopup="dialog" aria-label="ContractPlay" aria-description={badge}
      onClick={() => { setOpen(true); setUnread(false); }}>
      <span className="brand-mark" aria-hidden="true">C</span>ContractPlay
      {badge && <span className="release-badge">{badge}</span>}
    </button>
    {open && <AboutDialog {...(available ? { onRefresh: refresh } : {})} onClose={() => setOpen(false)} />}
  </>;
}
