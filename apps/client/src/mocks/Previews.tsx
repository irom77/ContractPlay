import { useEffect, useMemo, useState } from "react";
import { saveSoloData } from "@contractplay/persistence";
import { ReleasePreview } from "../ContractPlayBrand.js";
import App from "../App.js";
import type { StorageLike } from "@contractplay/persistence";
import type { CallClientMessage, ClientMessage } from "@contractplay/protocol";
import type { connectTable } from "../online/connection.js";
import { saveIdentity } from "../online/identity.js";
import type { SoloSetup } from "../soloSetup.js";
import { EmailGate, Lobby } from "../online/Lobby.js";
import type { AccountSession } from "../online/auth.js";
import { OnlineTable } from "../online/OnlineTable.js";
import type { BenchmarkAdminApi } from "../online/benchmarkStop.js";
import { ExpertReplay } from "../table/ExpertReplay.js";
import { AdminFrame } from "../admin/Admin.js";
import { CallsAdmin, type CallsStatus } from "../admin/CallsAdmin.js";
import { PreviewCall } from "./previewCall.js";
import { previewCategories, previewScreens, type PreviewData } from "./scenarios.js";

const previewAccount: AccountSession = { playerId: "preview-player", displayName: "Alex" };
const previewAuth = { currentAccount: async (): Promise<AccountSession> => previewAccount, requestMagicLink: async () => {}, signOut: async () => {}, syncHistory: async () => {},
  updateDisplayName: async (displayName: string) => ({ ...previewAccount, displayName }) };

/** Lobby previews seen as an admin, with the Admin link in the top row. */
const previewAdminAuth = { ...previewAuth, currentAccount: async (): Promise<AccountSession> => ({ ...previewAccount, admin: true }) };

/** Keeps each preview's name, hints setting, and saved hands away from the real device storage. */
function memoryStorage(entries: Record<string, string> = {}): StorageLike {
  const data = new Map(Object.entries(entries));
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

const isCall = (message: ClientMessage): message is CallClientMessage => message.type.startsWith("call");

/** Only interactive previews supply a local response. No messages leave the browser. */
function previewConnection({ view, previousView, respond }: Extract<PreviewData, { kind: "table" }>): typeof connectTable {
  return (input) => {
    input.onStatus("open");
    if (previousView) input.onView(previousView);
    input.onView(view);
    return { send(message) { if (respond && !isCall(message)) input.onView(respond(message)); }, close() {} };
  };
}

/** The solo App opened on an in-memory copy of its saved hand and settings. */
function SoloPreviewScreen({ data }: { data: Extract<PreviewData, { kind: "solo" }> }) {
  const preview = useMemo(() => {
    const storage = memoryStorage({ "contractplay.scoring": data.scoring,
      ...(data.partnerResults ? { "contractplay.partnerResults": JSON.stringify(data.partnerResults) } : {}),
      ...(data.ownCharacters ? { "contractplay.ownCharacters": JSON.stringify(data.ownCharacters) } : {}),
      ...(data.soloSetup ? { "contractplay.soloSetup": storedSetup(data.soloSetup) } : {}) });
    saveSoloData(storage, data.data);
    return { storage, ...data.table };
  }, [data]);
  return <App preview={preview} />;
}

/** A preview's solo setup as `saveSoloSetup` stores it (Expert bots under `expertPlay`). */
function storedSetup({ botEngine, ...rest }: Partial<SoloSetup>): string {
  return JSON.stringify({ ...rest, ...(botEngine ? { expertPlay: botEngine } : {}) });
}

function PreviewScreen({ data, onIndex }: { data: PreviewData; onIndex: PreviewsProps["onIndex"] }) {
  if (data.kind === "expert") return <ExpertReplay game={data.game} bottomSeat="north" previewStage={data.stage}
    onBack={() => onIndex(previewScreens.findIndex(screen => screen.id === "solo-result"))} />;
  if (data.kind === "calls-admin") return <CallsAdminScreen initial={data.status} />;
  if (data.kind === "solo") return <SoloPreviewScreen data={data} />;
  if (data.kind === "auth") return <EmailGate identity={undefined} initialEmail="alex@example.com" initialSent={data.sent}
    requestLink={async () => {}} />;
  return <OnlineScreen data={data} />;
}

/** The Calls tab on made-up figures; changes stay in this preview. */
function CallsAdminScreen({ initial }: { initial: CallsStatus }) {
  const [status, setStatus] = useState(initial);
  const request: Parameters<typeof CallsAdmin>[0]["request"] = async (change = {}) => setStatus((now) => {
    const standingLimitGb = change.limitGb ?? now.standingLimitGb, raisedGb = change.raisedGb === undefined ? now.raisedGb : change.raisedGb;
    const paused = change.paused ?? now.paused, limitGb = raisedGb ?? standingLimitGb, percent = now.usedBytes / (limitGb * 1e7);
    const level = ([98, 95, 90, 70] as const).find((each) => percent >= each) ?? 0;
    return { ...now, standingLimitGb, raisedGb, limitGb, paused, level, ...(paused || level === 98 ? { calls: 0, people: 0 } : {}) };
  });
  // The banner's link to this tab would leave the previews.
  return <div style={{ display: "contents" }} onClick={(event) => { if ((event.target as Element).closest("a[href='#calls']")) event.preventDefault(); }}>
    <AdminFrame calls={status} tab="calls" waiting={0} onChoose={() => {}}>
      <section className="lobby-panel admin-panel"><CallsAdmin status={status} error={undefined} busy={false} request={request} /></section>
    </AdminFrame>
  </div>;
}

function OnlineScreen({ data }: { data: Exclude<PreviewData, { kind: "solo" | "auth" | "expert" | "calls-admin" }> }) {
  const storage = useMemo(() => {
    const store = memoryStorage({
      ...(data.kind === "table" && data.hints ? { "contractplay.hints": "on" } : {}),
      ...(data.kind === "table" && data.ownCharacters ? { "contractplay.ownCharacters": JSON.stringify(data.ownCharacters) } : {}),
      ...(data.kind === "lobby" && data.soloSetup ? { "contractplay.soloSetup": storedSetup(data.soloSetup) } : {})
    });
    saveIdentity(store, data.viewerName);
    return store;
  }, [data]);
  const connect = useMemo(() => data.kind === "table" ? previewConnection(data) : undefined, [data]);
  const previewCall = useMemo(() => data.kind === "table" && !data.observer ? { call: new PreviewCall(data.view, data.voice), menuOpen: data.callMenuOpen ?? false } : undefined, [data]);
  const lobbyApi = useMemo(() => {
    if (data.kind !== "lobby") return undefined;
    // A rename changes only this preview's list.
    let tables = data.tables;
    return { listTables: () => Promise.resolve(tables), createTable: () => Promise.resolve({ error: "preview" }), createSession: () => Promise.resolve({ error: "preview" }),
      renameTable: (_baseUrl: string, id: string, name: string) => {
        tables = tables.map((table) => table.id === id ? { ...table, name } : table);
        return Promise.resolve({ name });
      },
      ...(data.leaderboard ? { listLeaderboard: () => Promise.resolve(data.leaderboard!) } : {}),
      listPlayerLeaderboard: () => Promise.resolve(data.humanLeaderboard ?? []),
      benchmarkAdmin: previewBenchmarkAdmin, benAvailable: offered };
  }, [data]);
  if (data.kind === "lobby") return <Lobby baseUrl="preview" storage={storage} api={lobbyApi!} auth={data.asAdmin ? previewAdminAuth : previewAuth} onOpenTable={() => {}} onPlaySolo={() => {}} onRecentHands={() => {}} expandedPanels={data.expanded ?? false} />;
  return <OnlineTable account={null} baseUrl="preview" tableId={data.view.id} storage={storage} onLeave={() => {}} connect={connect!} checkBen={offered} {...(previewCall ? { previewCall } : {})} initialSettingsOpen={data.settingsOpen ?? false} menuOpen={data.menuOpen ?? false} rubberOpen={data.rubberOpen ?? false} {...(data.previousView ? { initialReviewAt: data.view.handNumber } : {})} {...(data.initialQueued ? { initialQueued: data.initialQueued } : {})} {...(data.selectedCall ? { initialSelectedCall: data.selectedCall } : {})} {...(data.observer ? { observer: true as const, benchmarkAdmin: previewBenchmarkAdmin } : {})} />;
}

/** The previews show the live site, which offers BEN; nothing is ever asked of it here. */
const offered = () => Promise.resolve(true);

/** The benchmark watch preview is seen as a benchmark admin, so it shows Stop; stopping does nothing here. */
const previewBenchmarkAdmin: BenchmarkAdminApi = {
  isAdmin: () => Promise.resolve(true),
  job: (tableId) => Promise.resolve({ jobId: tableId, status: "running" }),
  stop: (tableId) => Promise.resolve({ jobId: tableId, status: "cancelled" })
};

export type PreviewsProps = { index: number; onIndex(next: number): void };

/** UI preview mode (`#/mocks`): one realistic screen at a time, full window, with Previous/Next and a grouped picker. */
export function Previews({ index, onIndex }: PreviewsProps) {
  const last = previewScreens.length - 1;
  const current = Math.min(Math.max(index, 0), last);
  const next = current === last ? 0 : current + 1;
  const screen = previewScreens[current]!;
  const data = useMemo(() => screen.build(), [screen]);
  const [hidden, setHidden] = useState(false);

  // A screen whose form focuses a field by itself (the email sign-in) would otherwise take Space and the arrows as typing,
  // so the reviewer could not step on; a field the reviewer clicks into still takes their typing.
  useEffect(() => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest("input, select, textarea") && !focused.closest(".preview-bar")) focused.blur();
  }, [current]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.altKey || event.ctrlKey || event.metaKey || target?.closest("input, select, textarea")) return;
      if (event.key === "Home" && !event.shiftKey) {
        event.preventDefault();
        if (current !== 0) onIndex(0);
        return;
      }
      const space = event.key === " ";
      const forward = event.key === "ArrowRight" || event.key === ">" || (space && !event.shiftKey);
      const back = event.key === "ArrowLeft" || event.key === "<" || (space && event.shiftKey);
      if (!forward && !back) return;
      event.preventDefault();
      // Space would otherwise also press whatever button has focus (such as › after a click) when the key comes up.
      if (space && target instanceof HTMLElement && target !== document.body) target.blur();
      if (forward) onIndex(next);
      else if (back && current > 0) onIndex(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, next, onIndex]);

  return <>
    <ReleasePreview.Provider key={screen.id} value={data.kind === "lobby" ? data.release ?? "read" : "read"}>
      <PreviewScreen data={data} onIndex={onIndex} />
    </ReleasePreview.Provider>
    {hidden
      ? <button className="preview-reveal" type="button" aria-label="Show preview controls" title="Show preview controls" onClick={() => setHidden(false)}>{current + 1}/{previewScreens.length}</button>
      : <nav className="preview-bar" aria-label="UI previews">
        <button className="preview-step" type="button" aria-label="First screen" title="First screen (Home)" disabled={current === 0} onClick={() => onIndex(0)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3v10M12 3 7 8l5 5" />
          </svg>
        </button>
        <button className="preview-step" type="button" aria-label="Previous screen" title="Previous (← or Shift+Space)" disabled={current === 0} onClick={() => onIndex(current - 1)}>‹</button>
        <span className="preview-count">{current + 1} / {previewScreens.length}</span>
        <select className="preview-jump" aria-label="Jump to a screen" title="Jump to a screen" value={current}
          onChange={(event) => { onIndex(Number(event.target.value)); event.target.blur(); }}>
          {previewCategories.map((category) => <optgroup key={category.name} label={category.name}>
            {category.ids.map((id) => {
              const at = previewScreens.findIndex((s) => s.id === id);
              return <option key={id} value={at}>{at + 1}. {previewScreens[at]!.title}</option>;
            })}
          </optgroup>)}
        </select>
        <span className="preview-title" title={screen.detail}><strong>{screen.title}</strong><span className="preview-detail">{screen.detail}</span></span>
        <button className="preview-step" type="button" aria-label="Next screen" title="Next (→ or Space)" onClick={() => onIndex(next)}>›</button>
        <button className="preview-step" type="button" aria-label="Hide preview controls" title="Hide these controls" onClick={() => setHidden(true)}>×</button>
        <a className="preview-exit" href="#/">Exit</a>
      </nav>}
  </>;
}
