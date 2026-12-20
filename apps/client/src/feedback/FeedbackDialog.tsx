import { useEffect, useState } from "react";
import type { FeedbackDiagnostics } from "./diagnostics.js";

type FeedbackKind = "bug" | "enhancement" | "bridge_issue";
type FeedbackDialogProps = {
  baseUrl: string;
  diagnostics: FeedbackDiagnostics;
  screenshot?: string;
  onClose(): void;
};

export function FeedbackDialog({ baseUrl, diagnostics, screenshot: initialScreenshot, onClose }: FeedbackDialogProps) {
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [contactEmail, setContactEmail] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [screenshot, setScreenshot] = useState(initialScreenshot);
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError("Enter a title and description before sending.");
      return;
    }
    setError(undefined);
    setSending(true);
    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/feedback`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}), title: title.trim(), description: description.trim(),
          ...(screenshot ? { screenshot } : {}), diagnostics })
      });
      if (response.status === 429) {
        setError("You've sent a lot of feedback in the last hour. Please wait a while and try again; your message is still here.");
        return;
      }
      if (!response.ok) throw new Error("The feedback service returned an error.");
      setSent(true);
    } catch {
      setError("Couldn't send your feedback. Please check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  return <div className="about-backdrop" onClick={onClose}>
    <section className="about-dialog menu-dialog feedback-dialog" role="dialog" aria-modal="true" aria-label="Send feedback"
      onClick={(event) => event.stopPropagation()}>
      <h2>Send feedback</h2>
      {sent ? <p className="feedback-success" role="status">Thanks for your feedback.</p> : <>
        <p className="quiet-copy feedback-disclosure">Submitting shares your message, screenshot and available game details with ContractPlay administrators. A revealed deal may include all four hands. Add an email if you would like a reply.</p>
        <form className="feedback-form" noValidate onSubmit={(event) => { void submit(event); }}>
          <label className="feedback-field">Feedback type
            <select aria-label="Feedback type" value={kind} onChange={(event) => setKind(event.target.value as FeedbackKind)}>
              <option value="bug">Bug</option><option value="enhancement">Enhancement</option>
              <option value="bridge_issue">Bidding or play issue</option>
            </select>
          </label>
          <label className="feedback-field">Title
            <input aria-label="Title" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="feedback-field">Email for follow-up (optional)
            <input aria-label="Email for follow-up (optional)" type="email" maxLength={254} value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} />
          </label>
          <label className="feedback-field">What happened or what would you like?
            <textarea aria-label="What happened or what would you like?" maxLength={5000} rows={5}
              value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <div className="feedback-attachment" aria-label="Screenshot attachment">
            {screenshot ? <><img src={screenshot} alt="Screenshot attached" />
              <button className="secondary-button" type="button" onClick={() => setScreenshot(undefined)}>Remove screenshot</button></>
              : <p className="quiet-copy">No screenshot attached.</p>}
          </div>
          {error ? <p className="error-message" role="alert">{error}</p> : null}
          <button className="primary-button" type="submit" disabled={sending}>{sending ? "Sending…" : "Send feedback"}</button>
        </form>
      </>}
      <button className="secondary-button" type="button" autoFocus onClick={onClose}>Close</button>
    </section>
  </div>;
}
