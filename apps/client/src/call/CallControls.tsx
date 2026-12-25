import { useEffect, useRef, useState } from "react";
import type { Seat } from "@contractplay/core";
import { useDismiss } from "../dismiss.js";
import type { MicProblem } from "./microphone.js";
import type { CallView, VoiceCall } from "./tableCall.js";

const icon = (paths: string) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths} /></svg>;
const MIC = "M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4M6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20";
const micIcon = icon(MIC), micOffIcon = icon(`${MIC}M5 4l14 16`);
const phoneIcon = icon("M6.5 4h3l1.5 4-2 1.5a10 10 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 6a2 2 0 0 1 2-2");
const dotsIcon = <svg viewBox="0 0 24 24" aria-hidden="true" className="call-dots"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;

const problemText: Record<MicProblem, string> = {
  blocked: "Your browser is blocking the microphone. Allow it for this site in the browser’s settings, then try again. You can still listen.",
  missing: "No microphone was found. You can still listen.",
  failed: "The microphone could not start. Another app may be using it. You can still listen."
};

const listNames = (names: readonly string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

type Props = { call: VoiceCall; view: CallView };

/** Join call, or in the call: microphone, menu and anything that needs the player's attention. */
export function CallControls({ call, view, canJoin, initialMenuOpen = false }: Props & { canJoin: boolean; initialMenuOpen?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(initialMenuOpen);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(menuOpen, (target) => !!root.current?.contains(target), () => setMenuOpen(false));
  const inCall = view.phase === "on";
  useEffect(() => { if (!inCall) setMenuOpen(false); }, [inCall]);
  if (!view.offered || (view.phase === "off" && !canJoin && !view.notice)) return null;

  const others = view.people.filter(({ id }) => id !== view.you);
  const failed = inCall && Object.values(view.links).includes("failed");
  // Muted by the player, or by something else: iPadOS stops the microphone for a phone call or another app.
  const stopped = inCall && view.mic && !view.micLive && !view.asking;
  return <div className="call-controls" ref={root} role="group" aria-label="Voice call">
    {menuOpen ? <div className="call-menu" role="group" aria-label="Call menu">
      <button type="button" role="switch" aria-checked={view.soundOff} onClick={() => call.setSoundOff(!view.soundOff)}>Turn off table sound<span className="hint-switch" aria-hidden="true" /></button>
      {others.length ? <>
        <p>Only for you</p>
        {others.map(({ id, name }) => {
          const silent = view.silenced.includes(name);
          return <button key={id} type="button" aria-pressed={silent} aria-label={`${silent ? "Unmute" : "Mute"} ${name} for you`} onClick={() => call.setSilenced(name, !silent)}>
            <span className="call-menu-name">{name}</span><strong>{silent ? "Unmute" : "Mute"}</strong></button>;
        })}
      </> : null}
      <button type="button" onClick={() => { setMenuOpen(false); call.openCheck(); }}>Microphone…</button>
      <button type="button" className="call-leave" onClick={() => call.leave()}>Leave call</button>
    </div> : null}
    {view.notice ? <p className="call-notice" role="status">{view.notice} <button type="button" onClick={() => call.dismissNotice()}>OK</button></p> : null}
    {failed ? <p className="call-notice" role="status">The call could not connect to everyone. The card game is not affected. <button type="button" onClick={() => call.retry()}>Try again</button></p> : null}
    {view.soundBlocked ? <p className="call-notice" role="status"><button type="button" onClick={() => call.hear()}>Tap to hear the table</button></p> : null}
    {stopped ? <p className="call-notice" role="status">{view.micProblem ? "Your microphone is not working." : "Your microphone was interrupted."} Nobody can hear you. <button type="button" onClick={() => void call.startMic()}>Turn it back on</button></p> : null}
    {view.phase === "off" ? canJoin ? <button type="button" className="call-join" onClick={() => call.openCheck()}
      title="Talk with the others at this table">{phoneIcon}<span><span className="call-join-text">Join call{view.people.length ? " · " : ""}</span>{view.people.length || ""}</span></button> : null
      : view.phase === "joining" ? <span className="call-join" role="status">{phoneIcon}Joining…</span>
      : <span className="call-buttons">
        <button type="button" className={view.mic && view.micLive ? "" : "call-muted"} aria-pressed={!view.mic} aria-label={view.mic ? "Mute your microphone" : "Unmute your microphone"}
          title={view.mic ? "Mute your microphone" : "Unmute your microphone"} onClick={() => call.setMic(!view.mic)}>{view.mic && view.micLive ? micIcon : micOffIcon}</button>
        <button type="button" aria-expanded={menuOpen} aria-label="Call menu" title="Call menu" onClick={() => setMenuOpen(!menuOpen)}>{dotsIcon}</button>
      </span>}
  </div>;
}

/** Before joining, or from the call menu: try the microphone and choose which one to use. */
export function CallCheck({ call, view }: Props) {
  if (!view.checking) return null;
  const inCall = view.phase !== "off";
  const names = view.people.filter(({ id }) => id !== view.you).map(({ name }) => name);
  const close = () => call.closeCheck();
  return <div className="about-backdrop" onClick={close}>
    <section className="about-dialog menu-dialog call-check" role="dialog" aria-modal="true" aria-label={inCall ? "Microphone" : "Join the table call"}
      onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <h2>{inCall ? "Microphone" : "Join the table call"}</h2>
      {inCall ? null : <p>{names.length ? `${listNames(names)} ${names.length > 1 ? "are" : "is"} in the call. ` : ""}Everyone in the call will hear you.</p>}
      <button type="button" className="call-mic-switch" role="switch" aria-checked={view.mic} onClick={() => call.setMic(!view.mic)}>{view.mic ? micIcon : micOffIcon}Microphone<span className="hint-switch" aria-hidden="true" /></button>
      {view.mic && view.micLive ? <Level call={call} /> : null}
      {view.asking ? <p role="status">Allow the microphone if your browser asks.</p> : null}
      {view.mic && view.micProblem ? <p className="call-problem" role="alert">{problemText[view.micProblem]} <button type="button" onClick={() => void call.startMic()}>Try again</button></p> : null}
      {view.mic && view.microphones.length > 1 ? <select aria-label="Choose a microphone" value={view.microphone ?? ""} onChange={(event) => call.chooseMicrophone(event.target.value)}>
        {view.microphones.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select> : null}
      <p>Calls are never recorded. Sitting in the same room? Turn off table sound in the call menu to avoid an echo.</p>
      <div className="call-check-actions">
        {inCall ? <button type="button" className="primary-button" autoFocus onClick={close}>Done</button> : <>
          <button type="button" className="secondary-button" onClick={close}>Not now</button>
          <button type="button" className="primary-button" autoFocus onClick={() => call.join()}>{view.mic && view.micProblem ? "Just listen" : "Join call"}</button>
        </>}
      </div>
    </section>
  </div>;
}

function Level({ call }: { call: VoiceCall }) {
  const [level, setLevel] = useState(0);
  useEffect(() => { const timer = setInterval(() => setLevel(call.level()), 100); return () => clearInterval(timer); }, [call]);
  return <div className="call-level" role="img" aria-label="Your microphone level"><span style={{ width: `${Math.round(level * 100)}%` }} /></div>;
}

/** Marks a player who is in the call, at their seat: talking, muted or reconnecting. */
export function SeatCall({ view, seat }: { view: CallView; seat: Seat }) {
  const person = view.people.find((each) => each.seat === seat);
  if (!view.offered || !person) return null;
  const own = person.id === view.you;
  const link = view.links[person.id];
  const waiting = view.phase === "on" && !own && link !== "connected";
  const silent = !person.mic || view.silenced.includes(person.name);
  const state = waiting ? link === "failed" ? "not connected" : link === "reconnecting" ? "reconnecting" : "connecting" : silent ? "muted" : view.talking.includes(person.id) ? "talking" : "microphone on";
  return <span className={`seat-call ${silent ? "seat-call-muted" : ""} ${state === "talking" ? "seat-call-talking" : ""} ${waiting ? "seat-call-waiting" : ""}`} role="img"
    aria-label={`In the call, ${state}`} title={`In the call · ${state}`}>{silent ? micOffIcon : micIcon}</span>;
}
