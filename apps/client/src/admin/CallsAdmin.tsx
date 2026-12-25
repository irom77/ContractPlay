import { useCallback, useEffect, useState } from "react";

export type CallsStatus = {
  month: string; limitGb: number; standingLimitGb: number; raisedGb: number | null; paused: boolean; usedBytes: number; forecastBytes: number;
  measuredAt: number | null; checkedAt: number; level: 0 | 70 | 90 | 95 | 98; calls: number; people: number;
  configured: boolean; adminsOnly: boolean; measuring: "ok" | "stale" | "off";
};
type Change = { paused?: boolean; limitGb?: number; raisedGb?: number | null };
const FREE_GB = 1000, MAX_GB = 10_000, PRICE_PER_GB = 0.05;

const gb = (bytes: number) => { const value = bytes / 1e9; return `${value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString("en")} GB`; };
const gbText = (value: number) => `${value.toLocaleString("en")} GB`;

function warning(status: CallsStatus): string | undefined {
  if (!status.configured) return undefined;
  if (status.paused) return "Calls are paused for everyone.";
  if (status.level >= 98) return "The monthly limit is reached. All calls have ended and new ones are refused.";
  if (status.level >= 95) return "Calls have used 95% of the monthly limit. New joins are refused; calls in progress continue until 98%.";
  const uncounted = status.measuring !== "stale" ? "" : `Cloudflare’s usage count ${status.measuredAt ? "is out of date" : "has not been read yet"}. ${status.adminsOnly ? "Only admins can use calls until it is read." : "After a day without it, only admins can use calls."}`;
  if (status.level) return `Calls have used ${status.level}% of the monthly limit. ${uncounted}`.trim();
  if (uncounted) return uncounted;
  return undefined;
}

/** Loads call traffic for the Calls tab and the banner above every admin tab. */
export function useCallsStatus(baseUrl: string, onDenied: (status: 401 | 403) => void) {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/admin/calls`;
  const [status, setStatus] = useState<CallsStatus>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const request = useCallback(async (change?: Change) => {
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(url, { credentials: "same-origin", ...(change ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) } : {}) });
      if (response.status === 401 || response.status === 403) { onDenied(response.status); return; }
      if (!response.ok) throw new Error();
      setStatus(await response.json() as CallsStatus);
    } catch { setError(change ? "Couldn't save the change. Refresh to see the current settings, then try again." : "Couldn't load call usage. Check the service and try again."); }
    finally { setBusy(false); }
  }, [url, onDenied]);
  useEffect(() => { void request(); }, [request]);
  return { status, error, busy, request };
}

export function CallsBanner({ status }: { status: CallsStatus | undefined }) {
  const text = status && warning(status);
  return text ? <p className={`calls-banner ${status.level >= 90 && !status.paused ? "calls-urgent" : ""}`} role="alert">{text} <a href="#calls">Calls</a></p> : null;
}

/** This month's voice traffic against the limit that keeps ContractPlay inside Cloudflare's free allowance. */
export function CallsAdmin({ status, error, busy, request }: ReturnType<typeof useCallsStatus>) {
  const [limit, setLimit] = useState("");
  const [raise, setRaise] = useState("");
  const whole = (text: string, min: number, max: number) => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max ? Number(text) : undefined;
  const newLimit = whole(limit, 1, FREE_GB), newRaise = whole(raise, (status?.standingLimitGb ?? FREE_GB) + 1, MAX_GB);
  const share = status ? Math.min(100, status.usedBytes / (status.limitGb * 1e7)) : 0;

  return <section aria-label="Calls" className="calls-admin">
    <div className="section-heading"><div><h1>Calls</h1><p className="quiet-copy">Voice traffic this month, counted against a limit so it stays inside Cloudflare’s free {gbText(FREE_GB)}.</p></div>
      <button className="secondary-button" type="button" disabled={busy} onClick={() => { void request(); }}>Refresh</button></div>
    {error ? <p role="alert" className="error-message admin-message">{error}</p> : null}
    {status && !status.configured ? <p>Calls are off: this service has no relay key. See the platform delivery guide.</p> : null}
    {status ? <>
      {status.configured && status.adminsOnly ? <p>Only admins can use calls for now.</p> : null}
      <div className="calls-bar" role="img" aria-label={`${Math.round(share)}% of the limit used`}><span style={{ width: `${share}%` }} /></div>
      <dl className="calls-facts">
        <div><dt>Used in {status.month}</dt><dd>{gb(status.usedBytes)} of {gbText(status.limitGb)}</dd></div>
        <div><dt>Forecast for the month</dt><dd>{gb(status.forecastBytes)}</dd></div>
        <div><dt>In calls now</dt><dd>{status.people} at {status.calls} {status.calls === 1 ? "table" : "tables"}</dd></div>
        <div><dt>Last checked</dt><dd>{status.checkedAt ? new Date(status.checkedAt).toLocaleString() : "Not yet"}</dd></div>
      </dl>
      <p className="quiet-copy">{status.measuring === "ok" ? "Uses the higher of Cloudflare’s count and our own estimate."
        : status.measuring === "off" ? "Uses our own estimate only: Cloudflare’s count is not set up."
        : status.measuredAt ? `Cloudflare’s count is out of date (last read ${new Date(status.measuredAt).toLocaleString()}), so our own estimate is used.`
        : "Cloudflare’s count has not been read yet, so our own estimate is used."}</p>
      <div className="calls-actions">
        <button className="secondary-button" type="button" disabled={busy} onClick={() => {
          if (status.paused || window.confirm("Pause calls? Every call in progress ends now, and nobody can join until you resume.")) void request({ paused: !status.paused });
        }}>{status.paused ? "Resume calls" : "Pause all calls"}</button>
      </div>
      <form className="calls-actions" onSubmit={(event) => { event.preventDefault(); if (newLimit) { void request({ limitGb: newLimit }); setLimit(""); } }}>
        <label>Monthly limit in GB (now {status.standingLimitGb.toLocaleString("en")}, at most {FREE_GB.toLocaleString("en")})
          <input inputMode="numeric" value={limit} onChange={(event) => setLimit(event.target.value)} /></label>
        <button className="secondary-button" type="submit" disabled={busy || !newLimit}>Set limit</button>
      </form>
      <form className="calls-actions" onSubmit={(event) => {
        event.preventDefault();
        if (!newRaise) return;
        const cost = Math.max(0, newRaise - FREE_GB) * PRICE_PER_GB;
        if (!window.confirm(`Raise the limit to ${gbText(newRaise)} for this month only?${cost ? ` Traffic above ${gbText(FREE_GB)} is charged by Cloudflare at $${PRICE_PER_GB} per GB: up to $${cost.toFixed(2)}.` : ""}`)) return;
        void request({ raisedGb: newRaise }); setRaise("");
      }}>
        <label>Raise it for this month only, in GB<input inputMode="numeric" value={raise} onChange={(event) => setRaise(event.target.value)} /></label>
        <button className="secondary-button" type="submit" disabled={busy || !newRaise}>Raise this month</button>
        {status.raisedGb !== null ? <button className="secondary-button" type="button" disabled={busy} onClick={() => { void request({ raisedGb: null }); }}>Back to {gbText(status.standingLimitGb)}</button> : null}
      </form>
    </> : error ? null : <p className="quiet-copy" role="status">Loading call usage…</p>}
  </section>;
}
