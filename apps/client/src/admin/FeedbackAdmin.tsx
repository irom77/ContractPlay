import { useCallback, useEffect, useState } from "react";

type FeedbackKind = "bug" | "enhancement" | "bridge_issue";
type FeedbackSummary = { id: string; kind: FeedbackKind; title: string; createdAt: number };
type FeedbackReport = FeedbackSummary & { contactEmail: string | null; description: string; screenshot: string | null; diagnostics: unknown };

function kindLabel(kind: FeedbackKind) {
  return kind === "bridge_issue" ? "Bidding or play issue" : kind === "bug" ? "Bug" : "Enhancement";
}

function kindClass(kind: FeedbackKind) {
  return kind === "bridge_issue" ? "feedback-bridge-issue" : `feedback-${kind}`;
}

export function FeedbackAdmin({ baseUrl, onDenied }: { baseUrl: string; onDenied: (status: 401 | 403) => void }) {
  const [reports, setReports] = useState<FeedbackSummary[]>();
  const [selected, setSelected] = useState<FeedbackReport>();
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const apiUrl = baseUrl.replace(/\/+$/, "");
  const refresh = useCallback(async () => {
    setError(undefined);
    try {
      const response = await fetch(`${apiUrl}/api/admin/feedback`, { credentials: "same-origin" });
      if (response.status === 401 || response.status === 403) { onDenied(response.status); return; }
      if (!response.ok) throw new Error();
      const body = await response.json() as { reports: FeedbackSummary[] };
      setReports(body.reports);
    } catch { setError("Couldn't load feedback. Check the service and try again."); }
  }, [apiUrl, onDenied]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function show(report: FeedbackSummary) {
    setSelected(undefined); setLoadingDetail(true); setError(undefined);
    try {
      const response = await fetch(`${apiUrl}/api/admin/feedback/${encodeURIComponent(report.id)}`, { credentials: "same-origin" });
      if (response.status === 401 || response.status === 403) { onDenied(response.status); return; }
      if (!response.ok) throw new Error();
      setSelected(await response.json() as FeedbackReport);
    } catch { setError("Couldn't load this report. Refresh the inbox and try again."); }
    finally { setLoadingDetail(false); }
  }

  async function remove(report: FeedbackReport) {
    if (!window.confirm(`Delete feedback “${report.title}”?`)) return;
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(`${apiUrl}/api/admin/feedback/${encodeURIComponent(report.id)}`, { method: "DELETE", credentials: "same-origin" });
      if (response.status === 401 || response.status === 403) { onDenied(response.status); return; }
      if (!response.ok) throw new Error();
      setSelected(undefined); setReports((current) => current?.filter(({ id }) => id !== report.id));
    } catch { setError("Couldn't delete this report. Refresh the inbox and try again."); }
    finally { setBusy(false); }
  }

  return <section aria-label="Feedback inbox" className="feedback-admin">
    <div className="section-heading"><div><h1>Feedback inbox</h1><p className="quiet-copy">Private bug reports and enhancement requests from players.</p></div>
      <button className="secondary-button" type="button" onClick={() => { void refresh(); }}>Refresh</button></div>
    {error ? <p role="alert" className="error-message admin-message">{error}</p> : null}
    <div className="feedback-inbox">
      <section aria-label="Reports" className="feedback-report-list">
        {!reports ? <p role="status" className="quiet-copy">Loading feedback…</p> : reports.length === 0 ? <p className="quiet-copy">No feedback yet.</p> : reports.map((report) =>
          <button type="button" key={report.id} className="feedback-report-row" aria-pressed={selected?.id === report.id} onClick={() => { void show(report); }}>
            <span className={`admin-badge ${kindClass(report.kind)}`}>{kindLabel(report.kind)}</span>
            <strong>{report.title}</strong><time dateTime={new Date(report.createdAt).toISOString()}>{new Date(report.createdAt).toLocaleString()}</time>
          </button>)}
      </section>
      <section aria-label="Report details" className="feedback-report-detail">
        {loadingDetail ? <p role="status" className="quiet-copy">Loading report…</p> : selected ? <>
          <div className="admin-table-heading"><div><span className={`admin-badge ${kindClass(selected.kind)}`}>{kindLabel(selected.kind)}</span><h2>{selected.title}</h2><time className="quiet-copy">{new Date(selected.createdAt).toLocaleString()}</time></div>
            <button className="admin-remove" type="button" disabled={busy} onClick={() => { void remove(selected); }}>Delete report</button></div>
          <p className="feedback-description">{selected.description}</p>
          {selected.contactEmail ? <p className="feedback-contact">Reply to: <a href={`mailto:${selected.contactEmail}`}>{selected.contactEmail}</a></p> : null}
          {selected.screenshot ? <a href={selected.screenshot} target="_blank" rel="noreferrer"><img className="feedback-admin-screenshot" src={selected.screenshot} alt="Screenshot attached to feedback" /></a> : <p className="quiet-copy">No screenshot attached.</p>}
          <h3>Diagnostics</h3><pre className="feedback-diagnostics">{JSON.stringify(selected.diagnostics, null, 2)}</pre>
        </> : <p className="quiet-copy">Choose a report to view its details.</p>}
      </section>
    </div>
  </section>;
}
