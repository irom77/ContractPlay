import { RubberLimit } from "../RubberLimit.js";
import { ContractPlayBrand } from "../ContractPlayBrand.js";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadSoloData, type OwnCharacter, type StorageLike } from "@contractplay/persistence";
import type { Aggression } from "@contractplay/core";
import { MAX_PLAYER_NAME, MAX_TABLE_NAME, type LobbyTable, type SeatInfo, type TableMode, type TableScoring, type TableStyle } from "@contractplay/protocol";
import { aggressionNames, aggressionOptions, botEngineOptions, botName, seatNames, seats } from "../table/labels.js";
import { boardSetFromPbn } from "../boardSet.js";
import { benAvailable, CustomEngineField } from "../benBots.js";
import { castHasCustom, loadSoloSetup, saveSoloSetup, type SoloSetup } from "../soloSetup.js";
import { BotCastFields } from "../table/BotCastFields.js";
import { loadPartnerResults, opponentStats, partnerStats } from "../partnerResults.js";
import { benchmarkAdminApi, type BenchmarkAdminApi } from "./benchmarkStop.js";
import { StopRunButton } from "./StopRunButton.js";
import { createSession as defaultCreateSession, createTable as defaultCreateTable, listLeaderboard as defaultListLeaderboard, listPlayerLeaderboard as defaultListPlayerLeaderboard, listTables as defaultListTables, renameTable as defaultRenameTable } from "./connection.js";
import type { LeaderboardRating, PlayerLeaderboardRating, SessionBoardInput } from "./connection.js";
import { benchmarkBotName } from "@contractplay/benchmark";
import { loadIdentity, saveIdentity, type Identity } from "./identity.js";
import { SignInTour } from "./SignInTour.js";
import { currentAccount, requestMagicLink, signOut, updateDisplayName, type AccountSession } from "./auth.js";
import { ReloadButton } from "../table/ReloadButton.js";
import { LeaderboardRatingInfo, LobbyInfo } from "./LeaderboardRatingInfo.js";

import { syncOnlineHands } from "./handHistory.js";
import { syncBotResults } from "./botResultsSync.js";
import { syncCharacters, uploadCharacters } from "./charactersSync.js";
import { applyCharacters, changedCharacters, charactersFor, loadOwnCharacters, saveOwnCharacters } from "../ownCharacters.js";

const REFRESH_MS = 5000;
/** How the lobby names a table's scoring; lobby entries from before rubber tables have none and keep running totals. */
const scoringNames: Record<TableScoring, string> = { rubber: "Rubber bridge", duplicate: "Running totals" };

function fileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("File read failed"));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("File is not text"));
    reader.readAsText(file);
  });
}

export type LobbyApi = {
  listTables(baseUrl: string): Promise<LobbyTable[]>;
  /** The host renames a table they host; without it the lobby offers no Rename. */
  renameTable?(baseUrl: string, id: string, name: string): Promise<{ name: string } | { error: string }>;
  createTable: typeof defaultCreateTable;
  createSession: typeof defaultCreateSession;
  /** Whether this player can have BEN play their custom bots; without it the lobby does not offer it. */
  benAvailable?(): Promise<boolean>;
  /** The bot leaderboard panel's ratings; without it the panel shows that no bots are rated yet. */
  listLeaderboard?(baseUrl: string): Promise<LeaderboardRating[]>;
  /** Human ratings shown above the bot leaderboard in the lobby. */
  listPlayerLeaderboard?(baseUrl: string): Promise<PlayerLeaderboardRating[]>;
  /** Lets a benchmark admin stop a bot benchmark run from its table's row; without it no Stop is offered. */
  benchmarkAdmin?: BenchmarkAdminApi;
};

export type LobbyProps = {
  baseUrl: string;
  storage: StorageLike;
  onOpenTable(id: string, observer?: true): void;
  /** Opens solo play and deals at once, with the setup the Play panel just saved. */
  onPlaySolo(): void;
  /** Opens the device's recent hands, solo and online alike. */
  onRecentHands(): void;
  api?: LobbyApi;
  auth?: { currentAccount: typeof currentAccount; requestMagicLink: typeof requestMagicLink; signOut: typeof signOut; updateDisplayName?: typeof updateDisplayName; syncHistory?: typeof syncOnlineHands; syncResults?: typeof syncBotResults; syncCharacters?: typeof syncCharacters };
  /** Opens Open tables, Play and New duplicate session from the start; they are collapsed to their headers otherwise. */
  expandedPanels?: boolean;
};

const defaultApi: LobbyApi = { listTables: defaultListTables, createTable: defaultCreateTable, createSession: defaultCreateSession, listLeaderboard: defaultListLeaderboard, listPlayerLeaderboard: defaultListPlayerLeaderboard, renameTable: defaultRenameTable, benchmarkAdmin: benchmarkAdminApi, benAvailable: () => benAvailable() };

function createErrorText(error: string): string {
  if (error === "too-many-tables") return "There are too many open tables right now. Try again later.";
  if (error === "too-many-requests") return "Limit: 10 tables per public IP in a rolling hour. Removing tables doesn't reset it; try again later.";
  return "Couldn't create the table. Try again.";
}

function seatLabel(seat: SeatInfo): string {
  return seat.kind === "human" ? seat.name : seat.kind === "bot" ? botName(seat) : "Open";
}

const defaultAuth = { currentAccount, requestMagicLink, signOut, updateDisplayName, syncHistory: syncOnlineHands, syncResults: syncBotResults, syncCharacters };

export function Lobby({ baseUrl, storage, onOpenTable, onPlaySolo, onRecentHands, api = defaultApi, auth = defaultAuth, expandedPanels = false }: LobbyProps) {
  const [identity] = useState<Identity | undefined>(() => loadIdentity(storage));
  const [account, setAccount] = useState<AccountSession | null>(null);
  const [accountResolved, setAccountResolved] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [resultsSynced, setResultsSynced] = useState(0);
  const [signOutError, setSignOutError] = useState(false);

  useEffect(() => {
    let active = true;
    void auth.currentAccount().then((session) => {
      if (!active) return;
      setAccount(session);
      setAccountResolved(true);
      if (session && auth.syncHistory) void auth.syncHistory(storage, session).catch(() => { if (active) setHistoryError(true); });
      // Results with named bots from the account; the lobby's records refresh once they are in.
      if (session && auth.syncResults) void auth.syncResults(storage, session).then(() => { if (active) setResultsSynced((count) => count + 1); }).catch(() => {});
      // And the player's own characters, likewise.
      if (session && auth.syncCharacters) void auth.syncCharacters(storage, session).then(() => { if (active) setResultsSynced((count) => count + 1); }).catch(() => {});
    }).catch(() => { if (active) setAccountResolved(true); });
    return () => { active = false; };
  }, [storage, auth]);

  if (!accountResolved) return <main className="app-shell"><section className="empty-table lobby" aria-label="Loading account"><ContractPlayBrand /></section></main>;
  if (!account) return <EmailGate identity={identity} requestLink={auth.requestMagicLink} />;
  return <>
    {historyError ? <p className="error-message" role="status">Online history could not sync. Your local hands are still available; reopen Recent hands to retry.</p> : null}
    {signOutError ? <p className="error-message" role="alert">Couldn't sign out. Try again.</p> : null}
    <LobbyTables resultsSynced={resultsSynced} expandedPanels={expandedPanels} identity={{ name: account.displayName }} baseUrl={baseUrl} api={api} storage={storage} onOpenTable={onOpenTable} onPlaySolo={onPlaySolo} onRecentHands={onRecentHands}
      account={account} onRename={async (name) => { const renamed = await (auth.updateDisplayName ?? updateDisplayName)(name); setAccount((current) => ({ ...renamed, ...(current?.admin ? { admin: true } : {}) })); }} onSignOut={() => {
        void auth.signOut().then(() => { setAccount(null); setSignOutError(false); }).catch(() => setSignOutError(true));
      }} />
  </>;
}

export function EmailGate({ identity, onBack, initialEmail = "", initialSent = false, requestLink = requestMagicLink }: {
  identity: Identity | undefined; onBack?(): void; initialEmail?: string; initialSent?: boolean;
  requestLink?: typeof requestMagicLink;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(initialSent);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function submit() {
    setPending(true); setError(false);
    try { await requestLink(email.trim(), identity?.secret, identity?.name); setSent(true); }
    catch { setError(true); }
    finally { setPending(false); }
  }
  return <main className="app-shell"><section className="empty-table lobby" aria-label="Email sign-in">
    <div className="start-bar"><ContractPlayBrand /></div>
    <form className="lobby-panel" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      {sent ? <div className="sign-in-sent" role="status">
        <p>Check your email for a sign-in link. It can take a few minutes, so look in your spam folder too.</p>
        <p className="quiet-copy">New to ContractPlay? Your link comes once an admin approves you.</p>
      </div> : <>
        <label>Email<input type="email" aria-label="Email" value={email} required autoFocus onChange={(event) => setEmail(event.target.value)} /></label>
        <button className="primary-button" type="submit" disabled={pending || !email.trim()}>Send sign-in link</button>
        <p className="quiet-copy">No password needed. Played before? Use the same email address to get back to your account.</p>
        {error ? <p className="error-message" role="alert">Couldn't request a link. Try again.</p> : null}
      </>}
      {onBack ? <button className="secondary-button" type="button" onClick={onBack}>Back</button> : null}
    </form>
    <MissionPanel />
  </section></main>;
}

/** What ContractPlay is for, under the sign-in form: following a player's bridge over time, not only dealing the next hand. */
function MissionPanel() {
  return <section className="lobby-panel mission-panel" aria-label="Why ContractPlay">
    <h2>Bridge that remembers every hand</h2>
    <p className="mission-lead">ContractPlay is built to follow your game over time: every deal you play becomes something to measure yourself against.</p>
    <ul className="mission-points">
      <li><span className="mission-suit" aria-hidden="true">♠</span><span><strong>Replay real deals</strong> Every other hand can be a deal someone has played before. When it ends, see how your result compares in IMPs.</span></li>
      <li><span className="mission-suit red" aria-hidden="true">♥</span><span><strong>Autopilot when you need it</strong> Hand dull or you're tired? Switch on Auto play at any point in the bidding or the play and a bot finishes the hand for you.</span></li>
      <li><span className="mission-suit red" aria-hidden="true">♦</span><span><strong>Every hand on record</strong> Finished hands are saved to your account on any device, ready to review call by call and card by card.</span></li>
      <li><span className="mission-suit" aria-hidden="true">♣</span><span><strong>Practise with bots that explain</strong> Four skill levels, SAYC or 2/1, and hints that tell you what any call means.</span></li>
    </ul>
    <SignInTour />
  </section>;
}

/** A lobby panel's header: its title as a button that opens or closes the panel, with a chevron and a badge beside it. */
function PanelToggle({ title, open, controls, badge, onToggle }: { title: string; open: boolean; controls: string; badge?: ReactNode; onToggle(): void }) {
  return <h2 className="panel-toggle-heading">
    <button type="button" className="panel-toggle" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <svg className="panel-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      <span>{title}</span>{badge}
    </button>
  </h2>;
}

const LEADERBOARD_ROWS = 5;

/** The top individual human ratings, shown before the bot leaderboard in the lobby. */
function HumanLeaderboardPanel({ baseUrl, api }: { baseUrl: string; api: LobbyApi }) {
  const [open, setOpen] = useState(true);
  const [ratings, setRatings] = useState<PlayerLeaderboardRating[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (!api.listPlayerLeaderboard) { setRatings([]); return; }
    api.listPlayerLeaderboard(baseUrl).then((list) => { if (active) setRatings(list); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [api, baseUrl]);
  const ranked = [...(ratings ?? [])].sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.rating - a.rating).slice(0, LEADERBOARD_ROWS);
  return <section className={`lobby-panel collapsible-panel${open ? " open" : ""}`} aria-label="Human leaderboard">
    <div className="section-heading">
      <PanelToggle title="Human leaderboard" open={open} controls="lobby-player-leaderboard" onToggle={() => setOpen((value) => !value)} />
      <LeaderboardRatingInfo />
    </div>
    {open ? <div id="lobby-player-leaderboard" className="collapsible-body">
      {failed ? <p className="quiet-copy">Couldn't load the human leaderboard right now.</p>
        : ratings === undefined ? <p className="quiet-copy">Loading ratings…</p>
          : ranked.length === 0 ? <p className="quiet-copy">No players are rated yet. Ratings start with completed online sessions.</p>
            : <ol className="lobby-leaderboard">{ranked.map((rating, index) => <li key={`${rating.displayName}:${index}`}>
              <span className="lobby-leaderboard-rank" aria-hidden="true">{index + 1}</span>
              <span className="lobby-leaderboard-name" title={rating.displayName}>{rating.displayName}</span>
              <span className="lobby-leaderboard-rating">{Math.round(rating.rating)}</span>
              <span className="quiet-copy lobby-leaderboard-stats">{rating.sessionsPlayed} sessions{rating.eligible ? "" : " · provisional"}</span>
            </li>)}</ol>}
      <button className="secondary-button" type="button" onClick={() => { window.location.hash = "#/players"; }}>Full leaderboard</button>
    </div> : null}
  </section>;
}

/** The top of the bot benchmark leaderboard: open from the start, ranked bots first, with a link to the full page. */
function BotLeaderboardPanel({ baseUrl, api }: { baseUrl: string; api: LobbyApi }) {
  const [open, setOpen] = useState(true);
  const [ratings, setRatings] = useState<LeaderboardRating[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (!api.listLeaderboard) { setRatings([]); return; }
    api.listLeaderboard(baseUrl).then((list) => { if (active) setRatings(list); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [api, baseUrl]);
  const ranked = [...(ratings ?? [])].sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.rating - a.rating).slice(0, LEADERBOARD_ROWS);
  const nameOf = (competitorId: string) => {
    try { const [id, version] = JSON.parse(competitorId) as [string, string]; return `${benchmarkBotName(id)} · ${version}`; }
    catch { return competitorId; }
  };
  return <section className={`lobby-panel collapsible-panel${open ? " open" : ""}`} aria-label="Bot leaderboard">
    <div className="section-heading">
      <PanelToggle title="Bot leaderboard" open={open} controls="lobby-leaderboard" onToggle={() => setOpen((value) => !value)} />
      <LobbyInfo label="bot leaderboard">Bot ratings come from duplicate benchmark rounds run on the server. Each bidding style is rated in its own group, and ratings appear after a round is complete.</LobbyInfo>
    </div>
    {open ? <div id="lobby-leaderboard" className="collapsible-body">
      {failed ? <p className="quiet-copy">Couldn't load the bot leaderboard right now.</p>
        : ratings === undefined ? <p className="quiet-copy">Loading ratings…</p>
          : ranked.length === 0 ? <p className="quiet-copy">No bots are rated yet. Bots play duplicate benchmark rounds on the server; ratings appear here once a round is complete.</p>
            : <ol className="lobby-leaderboard">{ranked.map((rating, index) => <li key={rating.competitorId}>
              <span className="lobby-leaderboard-rank" aria-hidden="true">{index + 1}</span>
              <span className="lobby-leaderboard-name" title={nameOf(rating.competitorId)}>{nameOf(rating.competitorId)}</span>
              <span className="lobby-leaderboard-rating">{Math.round(rating.rating)}</span>
              <span className="quiet-copy lobby-leaderboard-stats">{[...(rating.biddingStyle ? [rating.biddingStyle] : []), `${rating.sampleBoards} boards`, `${rating.handsPlayed} hands`, ...(rating.eligible ? [] : ["provisional"])]
                .map((fact, index) => <span key={fact}>{index ? " · " : ""}<span className="lobby-leaderboard-fact">{fact}</span></span>)}</span>
            </li>)}</ol>}
      <button className="secondary-button" type="button" onClick={() => { window.location.hash = "#/leaderboard"; }}>Full leaderboard</button>
    </div> : null}
  </section>;
}

/** The online name form: saves the display name (keeping the device secret) and hands back the identity. */
export function NameGate({ storage, initialName = "", onSaved, secondary, onSignIn }: {
  storage: StorageLike; initialName?: string; onSaved(identity: Identity): void; secondary: { label: string; onClick(): void }; onSignIn?(): void;
}) {
  const [nameDraft, setNameDraft] = useState(initialName);
  const submit = () => {
    const name = nameDraft.trim();
    if (name !== "") onSaved(saveIdentity(storage, name));
  };
  return (
    <main className="app-shell">
      <section className="empty-table lobby" aria-label="Choose a name">
        <div className="start-bar"><ContractPlayBrand /></div>
        <form className="lobby-panel" onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <label>Your name<input aria-label="Your name" value={nameDraft} maxLength={20} autoFocus onChange={(event) => setNameDraft(event.target.value)} /></label>
          <button className="primary-button" type="submit" disabled={nameDraft.trim() === ""}>Continue</button>
          {onSignIn ? <button className="secondary-button" type="button" onClick={onSignIn}>Sign in or register</button> : null}
          <button className="secondary-button" type="button" onClick={secondary.onClick}>{secondary.label}</button>
        </form>
      </section>
    </main>
  );
}

/** The lobby's account name: shown with a Change name button that opens an inline rename form. */
function AccountName({ name, onRename }: { name: string; onRename(name: string): Promise<void> }) {
  const [draft, setDraft] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const close = () => { setDraft(undefined); setError(false); };
  async function save() {
    const next = draft?.trim() ?? "";
    if (next === "" || saving) return;
    setSaving(true); setError(false);
    try { await onRename(next); close(); }
    catch { setError(true); }
    finally { setSaving(false); }
  }
  if (draft === undefined) {
    return <><span>Signed in as {name}</span><button className="secondary-button" type="button" onClick={() => setDraft(name)}>Change name</button></>;
  }
  return <form className="table-tools-row" aria-label="Change name" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <input aria-label="New name" value={draft} maxLength={MAX_PLAYER_NAME} autoFocus onChange={(event) => setDraft(event.target.value)} />
    <button className="primary-button" type="submit" disabled={saving || draft.trim() === ""}>Save name</button>
    <button className="secondary-button" type="button" onClick={close}>Cancel</button>
    {error ? <span className="error-message" role="alert">Couldn't change your name. Try again.</span> : null}
  </form>;
}

function renameErrorText(error: string): string {
  if (error === "not-allowed") return "Only the table's host can rename it.";
  if (error === "not-found") return "This table has closed.";
  if (error === "unauthenticated") return "Sign in again to rename this table.";
  return "Couldn't rename the table. Try again.";
}

/** The host's Rename beside Join: opens an inline form, and the list is refreshed once the table has its new name. */
function TableRename({ table, rename, onRenamed }: { table: LobbyTable; rename(name: string): Promise<{ name: string } | { error: string }>; onRenamed(): void }) {
  const [draft, setDraft] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const close = () => { setDraft(undefined); setError(undefined); };
  async function save() {
    const next = draft?.trim() ?? "";
    if (next === "" || saving) return;
    setSaving(true); setError(undefined);
    const result = await rename(next).catch(() => ({ error: "network" }));
    setSaving(false);
    if ("name" in result) { close(); onRenamed(); }
    else setError(renameErrorText(result.error));
  }
  if (draft === undefined) {
    return <button className="secondary-button" type="button" aria-label={`Rename ${table.name}`} title="Change this table's name for everyone, here and at the table" onClick={() => setDraft(table.name)}>Rename</button>;
  }
  return <form className="table-tools-row table-rename" aria-label={`Rename ${table.name}`} onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <input aria-label="New table name" value={draft} maxLength={MAX_TABLE_NAME} autoFocus onChange={(event) => setDraft(event.target.value)} />
    <button className="primary-button" type="submit" disabled={saving || draft.trim() === ""}>Save</button>
    <button className="secondary-button" type="button" onClick={close}>Cancel</button>
    {error ? <span className="error-message" role="alert">{error}</span> : null}
  </form>;
}

function LobbyTables({ resultsSynced, expandedPanels, identity, baseUrl, storage, api, onOpenTable, onPlaySolo, onRecentHands, account, onRename, onSignOut }: {
  resultsSynced: number; expandedPanels: boolean; identity: { name: string }; baseUrl: string; storage: StorageLike; api: LobbyApi; onOpenTable(id: string, observer?: true): void; onPlaySolo(): void; onRecentHands(): void;
  account: AccountSession; onRename(name: string): Promise<void>; onSignOut(): void;
}) {
  const [tables, setTables] = useState<LobbyTable[] | undefined>();
  const [listError, setListError] = useState(false);
  const [createError, setCreateError] = useState<string | undefined>();
  const [tableName, setTableName] = useState<string | undefined>();
  const [style, setStyle] = useState<TableStyle>("SAYC");
  const [tableMode, setTableMode] = useState<TableMode>("auction");
  const [maxHands, setMaxHands] = useState<number>();
  const [scoring, setScoring] = useState<TableScoring>("rubber");
  const [aggression, setAggression] = useState<Aggression>("normal");
  const [listed, setListed] = useState(true);
  const [mode, setMode] = useState<"bots" | "people">("bots");
  // The Play panel always starts solo against bots, whatever solo was last left at.
  const [soloSetup, setSoloSetup] = useState<SoloSetup>(() => ({ ...loadSoloSetup(storage), opponents: "bots" }));
  // The player's own characters; reloaded when an account sync may have brought changes.
  // Only the signed-in account's, and ones not yet synced to any account, on a shared device.
  const [ownCharacters, setOwnCharacters] = useState<readonly OwnCharacter[]>(() => charactersFor(loadOwnCharacters(storage), account.playerId));
  useEffect(() => { setOwnCharacters(charactersFor(loadOwnCharacters(storage), account.playerId)); }, [storage, resultsSynced, account.playerId]);
  // Your record with each named partner and against each named opponent, shown beside the bots you pick.
  const castRecords = useMemo(() => { const results = loadPartnerResults(storage); return { partners: partnerStats(results), opponents: opponentStats(results), results }; }, [storage, resultsSynced]);
  // An unfinished solo hand resumes as it was set up; the panel's choices then wait for the next deal.
  // Open tables, Play and New duplicate session start collapsed to their headers; a click on a header opens its list or form.
  const [tablesOpen, setTablesOpen] = useState(expandedPanels);
  const [playOpen, setPlayOpen] = useState(expandedPanels);
  const [sessionOpen, setSessionOpen] = useState(expandedPanels);
  const [unfinishedSoloMode] = useState(() => {
    const game = loadSoloData(storage).currentGame;
    return game && (game.phase === "auction" || game.phase === "contract-choice" || game.phase === "play") ? game.mode : undefined;
  });
  // A same-mode hand resumes; choosing a different mode starts a fresh hand, so persist its full setup first.
  const soloResumes = unfinishedSoloMode === soloSetup.gameMode;
  const [sessionStyle, setSessionStyle] = useState<TableStyle>("SAYC");
  const [sessionTables, setSessionTables] = useState(2);
  const [sessionBoards, setSessionBoards] = useState(8);
  const [sessionScoring, setSessionScoring] = useState<"matchpoints" | "imps">("matchpoints");
  const [importedBoards, setImportedBoards] = useState<{ fileName: string; boards: SessionBoardInput[]; skipped: number }>();
  const [creating, setCreating] = useState(false);
  const inFlight = useRef(false);
  const creatingNow = useRef(false);
  const mounted = useRef(true);
  const apiRef = useRef(api);
  apiRef.current = api;

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const result = await apiRef.current.listTables(baseUrl);
      if (mounted.current) { setTables(result); setListError(false); }
    } catch {
      if (mounted.current) { setListError(true); setCreateError(undefined); }
    } finally {
      inFlight.current = false;
    }
  }, [baseUrl]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = setInterval(() => { void refresh(); }, REFRESH_MS);
    return () => { mounted.current = false; clearInterval(timer); };
  }, [refresh]);

  // Stop on benchmark rows is for benchmark admins: ask once, when the list first shows a benchmark table.
  const [canStopRuns, setCanStopRuns] = useState(false);
  const listsBenchmark = !!tables?.some((table) => table.benchmark);
  useEffect(() => {
    const admin = apiRef.current.benchmarkAdmin;
    if (!listsBenchmark || !admin) return;
    let current = true;
    void admin.isAdmin().then((yes) => { if (current) setCanStopRuns(yes); });
    return () => { current = false; };
  }, [listsBenchmark]);

  const effectiveName = tableName ?? `${identity.name}'s table`;

  async function create() {
    const name = effectiveName.trim();
    if (name === "" || creatingNow.current) return;
    creatingNow.current = true;
    setCreating(true);
    setCreateError(undefined);
    let result: { id: string } | { error: string };
    try {
      result = await api.createTable(baseUrl, { name, style, mode: tableMode, scoring, ...(scoring === "rubber" && maxHands ? { maxHands } : {}), aggression, listed });
    } catch {
      result = { error: "failed" };
    }
    creatingNow.current = false;
    if (!mounted.current) return;
    setCreating(false);
    if ("id" in result) onOpenTable(result.id);
    else { setListError(false); setCreateError(createErrorText(result.error)); }
  }

  function chooseSolo(change: Partial<SoloSetup>) {
    setSoloSetup((current) => ({ ...current, ...change }));
  }

  // Me and bots never reaches the table server: solo deals on this device with the setup saved here.
  function play() {
    if (mode === "people") { void create(); return; }
    if (creatingNow.current) return;
    if (!soloResumes) saveSoloSetup(storage, soloSetup);
    onPlaySolo();
  }

  async function createDuplicateSession() {
    const name = `${identity.name}'s duplicate`.slice(0, 40);
    if (creatingNow.current) return;
    creatingNow.current = true;
    setCreating(true);
    setCreateError(undefined);
    let result: Awaited<ReturnType<typeof defaultCreateSession>>;
    try { result = await api.createSession(baseUrl, { name, style: sessionStyle, tableCount: sessionTables, boardCount: importedBoards?.boards.length ?? sessionBoards,
      scoring: sessionScoring, listed: true, ...(importedBoards ? { boards: importedBoards.boards } : {}) }); }
    catch { result = { error: "failed" }; }
    creatingNow.current = false;
    if (!mounted.current) return;
    setCreating(false);
    if (!("error" in result) && result.tableIds.length > 0) {
      void refresh();
      onOpenTable(result.tableIds[0]!);
    } else {
      setListError(false);
      setCreateError(createErrorText("error" in result ? result.error : "failed"));
    }
  }

  async function loadSessionPbn(file: File | undefined) {
    setCreateError(undefined);
    if (!file) { setImportedBoards(undefined); return; }
    let parsed: ReturnType<typeof boardSetFromPbn>;
    try { parsed = boardSetFromPbn(await fileText(file)); }
    catch { setImportedBoards(undefined); setCreateError("Couldn't read that PBN file."); return; }
    if (!parsed.set) {
      setImportedBoards(undefined);
      setCreateError("No readable boards were found in that PBN file.");
      return;
    }
    if (parsed.set.records.length > 32) {
      setImportedBoards(undefined);
      setCreateError("An online session can import at most 32 boards.");
      return;
    }
    const boards = parsed.set.records.map((record, index) => {
      const labelNumber = Number(record.board);
      return { number: Number.isSafeInteger(labelNumber) && labelNumber > 0 ? labelNumber : index + 1,
        deal: record.deal, dealer: record.dealer, vulnerability: record.vulnerability };
    });
    setImportedBoards({ fileName: file.name, boards, skipped: parsed.skipped });
  }

  // Whichever failed most recently wins: each failure clears the other.
  const alert = createError ?? (listError ? "Can't reach the tables right now." : undefined);

  return (
    <main className="app-shell">
      <section className="empty-table lobby" aria-label="Online tables">
        <div className="start-bar">
          <ContractPlayBrand />
          <span className="table-tools-row">
            <AccountName name={account.displayName} onRename={onRename} /><button className="secondary-button" type="button" onClick={onSignOut}>Sign out</button>
            <button className="secondary-button" type="button" onClick={onRecentHands}>Recent hands</button>
            {account.admin ? <a className="secondary-button admin-link" href="/admin">Admin</a> : null}
            <ReloadButton />
          </span>
        </div>
        <div className="lobby-columns">
        <div className="lobby-activity-column" aria-label="Play and open tables">
        <section className={`lobby-panel collapsible-panel${tablesOpen ? " open" : ""}`} aria-label="Open tables">
          <div className="section-heading">
            <PanelToggle title="Open tables" open={tablesOpen} controls="lobby-open-tables" onToggle={() => setTablesOpen((open) => !open)}
              badge={tables ? <span className="panel-count" aria-label={`${tables.length} open`}>{tables.length}</span> : null} />
            <LobbyInfo label="open tables">Browse tables other players have made visible in the lobby. Check the seats and game status, then join an available table. Bot benchmark tables can be watched.</LobbyInfo>
            {tablesOpen ? <button className="secondary-button" type="button" onClick={() => { void refresh(); }}>Refresh</button> : null}
          </div>
          {tablesOpen ? <div id="lobby-open-tables" className="collapsible-body">
          {tables?.length === 0 ? <p className="quiet-copy">No open tables yet. Create one to start.</p> : null}
          <ul className="lobby-tables">
            {(tables ?? []).map((table) => (
              <li key={table.id} className="lobby-table">
                <div className="lobby-table-head">
                  <strong>{table.name}</strong>
                  {table.benchmark ? <span className="benchmark-badge">Bot benchmark</span> : null}
                  <span className="quiet-copy">{table.mode === "minibridge" ? "MiniBridge" : table.style} · {scoringNames[table.scoring ?? "duplicate"]}{table.maxHands ? ` · Max ${table.maxHands} hands` : ""}{table.aggression && table.aggression !== "normal" ? ` · ${aggressionNames[table.aggression]} bots` : ""}</span>
                  {table.handInProgress ? <span className="lobby-playing">Playing</span> : null}
                </div>
                <ul className="lobby-seats">
                  {seats.map((seat) => (
                    <li key={seat}><span className="quiet-copy">{seatNames[seat]}</span> <span>{seatLabel(table.seats[seat])}</span></li>
                  ))}
                </ul>
                <div className="lobby-table-actions">
                  {table.benchmark
                    ? <button className="secondary-button" type="button" aria-label={`Watch ${table.name}`} onClick={() => onOpenTable(table.id, true)}>Watch</button>
                    : <button className="secondary-button" type="button" aria-label={`Join ${table.name}`} onClick={() => onOpenTable(table.id)}>Join</button>}
                  {table.benchmark && canStopRuns && api.benchmarkAdmin
                    ? <StopRunButton ariaLabel={`Stop ${table.name}`} stop={() => api.benchmarkAdmin!.stop(table.id)} onStopped={() => { void refresh(); }} />
                    : null}
                  {table.youHost && !table.benchmark && api.renameTable
                    ? <TableRename table={table} rename={(name) => api.renameTable!(baseUrl, table.id, name)} onRenamed={() => { void refresh(); }} />
                    : null}
                </div>
              </li>
            ))}
          </ul>
          </div> : null}
        </section>
        <form className={`lobby-panel collapsible-panel${playOpen ? " open" : ""}`} aria-label="Play" onSubmit={(event) => { event.preventDefault(); play(); }}>
          <div className="section-heading">
            <PanelToggle title="Play" open={playOpen} controls="lobby-play" onToggle={() => setPlayOpen((open) => !open)}
              badge={<span className="panel-hint">{mode === "bots" ? "Me and bots" : "With other people"}</span>} />
            {mode === "bots" ? <button className="secondary-button quick-play-button" type="button" onClick={play}>Play with last settings</button> : null}
            <LobbyInfo label="play">Choose Me and bots to play a solo hand on this device, or With other people to create an online table that other players can join.</LobbyInfo>
          </div>
          {playOpen ? <div id="lobby-play" className="collapsible-body">
          <div className="lobby-choice" role="radiogroup" aria-label="Who's playing">
            <label className="lobby-check"><input type="radio" name="play-mode" checked={mode === "bots"} onChange={() => { setCreateError(undefined); setMode("bots"); }} />Me and bots</label>
            <label className="lobby-check"><input type="radio" name="play-mode" checked={mode === "people"} onChange={() => { setCreateError(undefined); setMode("people"); }} />With other people</label>
          </div>
          {mode === "bots" ? <>
            <label>Your seat<select aria-label="Your seat" value={soloSetup.seat} onChange={(event) => chooseSolo({ seat: event.target.value as SoloSetup["seat"] })}>{seats.map((seat) => <option key={seat} value={seat}>{seatNames[seat]}</option>)}</select></label>
            <label>Game mode<select aria-label="Game mode" value={soloSetup.gameMode} onChange={(event) => chooseSolo({ gameMode: event.target.value as SoloSetup["gameMode"] })}><option value="auction">Auction</option><option value="minibridge">MiniBridge</option></select></label>
            <BotCastFields cast={soloSetup.cast} onChange={(cast) => chooseSolo({ cast })} records={castRecords} own={ownCharacters} onOwnChange={(next) => {
              const changed = changedCharacters(ownCharacters, next);
              const mine = (list: readonly OwnCharacter[]) => setOwnCharacters(charactersFor(list, account.playerId));
              mine(saveOwnCharacters(storage, applyCharacters(loadOwnCharacters(storage), changed)));
              void uploadCharacters(storage, account, changed).then(mine).catch(() => {});
            }} />
            {castHasCustom(soloSetup.cast, ownCharacters) ? <>
              <label>Bot skill<select aria-label="Bot skill" value={soloSetup.botSkill} onChange={(event) => chooseSolo({ botSkill: event.target.value as SoloSetup["botSkill"] })}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="expert">Expert</option></select></label>
              <label>Bot aggressiveness<select aria-label="Bot aggressiveness" value={soloSetup.botAggression} onChange={(event) => chooseSolo({ botAggression: event.target.value as Aggression })}>{aggressionOptions}</select></label>
              {soloSetup.gameMode === "minibridge" || !api.benAvailable ? null : <CustomEngineField value={soloSetup.customEngine} onChange={(customEngine) => chooseSolo({ customEngine })} check={api.benAvailable} />}
            </> : null}
            <label>Bidding style<select aria-label="Bidding style" value={soloSetup.biddingStyle} onChange={(event) => chooseSolo({ biddingStyle: event.target.value as SoloSetup["biddingStyle"] })}><option value="SAYC">SAYC</option><option value="2/1">2/1</option></select></label>
            <label>Expert bots<select aria-label="Expert bots" value={soloSetup.botEngine} onChange={(event) => chooseSolo({ botEngine: event.target.value as SoloSetup["botEngine"] })}>{botEngineOptions}</select></label>
            {soloResumes ? <p className="quiet-copy">Your unfinished solo hand will resume; these settings apply from the next deal.</p> : null}
            <label>Scoring<select aria-label="Scoring" value={soloSetup.scoring} onChange={(event) => chooseSolo({ scoring: event.target.value as SoloSetup["scoring"] })}><option value="rubber">Rubber bridge</option><option value="single">Single deals</option></select></label>
            {soloSetup.scoring === "rubber" && <RubberLimit value={soloSetup.maxHands} onChange={maxHands => chooseSolo({ maxHands })} />}
          </> : <>
            <label>Table name<input aria-label="Table name" value={effectiveName} maxLength={40} onChange={(event) => { setCreateError(undefined); setTableName(event.target.value); }} /></label>
            <label>Bidding style<select aria-label="Bidding style" value={style} onChange={(event) => { setCreateError(undefined); setStyle(event.target.value as TableStyle); }}><option value="SAYC">SAYC</option><option value="2/1">2/1</option></select></label>
            <label>Game mode<select aria-label="Game mode" value={tableMode} onChange={(event) => { setCreateError(undefined); setTableMode(event.target.value as TableMode); }}><option value="auction">Auction</option><option value="minibridge">MiniBridge</option></select></label>
            <label>Bot aggressiveness<select aria-label="Bot aggressiveness" value={aggression} onChange={(event) => { setCreateError(undefined); setAggression(event.target.value as Aggression); }}>{aggressionOptions}</select></label>
            <label>Scoring<select aria-label="Scoring" value={scoring} onChange={(event) => { setCreateError(undefined); setScoring(event.target.value as TableScoring); }}><option value="rubber">{scoringNames.rubber}</option><option value="duplicate">{scoringNames.duplicate}</option></select></label>
            {scoring === "rubber" && <RubberLimit value={maxHands} onChange={setMaxHands} />}
            <label className="lobby-check"><input type="checkbox" aria-label="Show in lobby" checked={listed} onChange={(event) => { setCreateError(undefined); setListed(event.target.checked); }} />Show in lobby</label>
          </>}
          <button className="primary-button" type="submit" disabled={creating || (mode === "people" && effectiveName.trim() === "")}>Play</button>
          </div> : null}
        </form>

        <form className={`lobby-panel collapsible-panel${sessionOpen ? " open" : ""}`} aria-label="New duplicate session" onSubmit={(event) => { event.preventDefault(); void createDuplicateSession(); }}>
          <div className="section-heading">
            <PanelToggle title="New duplicate session" open={sessionOpen} controls="lobby-session" onToggle={() => setSessionOpen((open) => !open)}
              badge={<span className="experimental-badge" role="img" aria-label="Experimental" title="Experimental: duplicate sessions haven't been tried in a real game yet">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.4-2.6L14 9.5V3" /><path d="M7.2 15h9.6" /></svg>
              </span>} />
            <LobbyInfo label="new duplicate session">Create a multi-table event where tables play the same boards. Results are compared by matchpoints or cross-IMPs. This feature is experimental.</LobbyInfo>
          </div>
          {sessionOpen ? <div id="lobby-session" className="collapsible-body">
          <label>Tables<select aria-label="Session tables" value={sessionTables} onChange={(event) => setSessionTables(Number(event.target.value))}>{[2, 3, 4, 6, 8].map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
          <label>Boards<select aria-label="Session boards" disabled={!!importedBoards} value={sessionBoards} onChange={(event) => setSessionBoards(Number(event.target.value))}>{[4, 8, 12, 16, 24, 32].map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
          <label>Scoring method<select aria-label="Session scoring" value={sessionScoring} onChange={(event) => setSessionScoring(event.target.value as "matchpoints" | "imps")}><option value="matchpoints">Matchpoints</option><option value="imps">Cross-IMPs</option></select></label>
          <label>Session bidding style<select aria-label="Session bidding style" value={sessionStyle} onChange={(event) => setSessionStyle(event.target.value as TableStyle)}><option value="SAYC">SAYC</option><option value="2/1">2/1</option></select></label>
          <label>PBN board set<input aria-label="PBN board set" type="file" accept=".pbn,text/plain" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void loadSessionPbn(file); }} /></label>
          {importedBoards ? <p className="quiet-copy">Loaded {importedBoards.boards.length} board{importedBoards.boards.length === 1 ? "" : "s"} from {importedBoards.fileName}{importedBoards.skipped ? ` · skipped ${importedBoards.skipped} unreadable` : ""}. Only deal and board details are sent. <button className="secondary-button" type="button" onClick={() => setImportedBoards(undefined)}>Remove PBN set</button></p> : null}
          <p className="quiet-copy">Session tables appear in the open lobby so players can join different tables.</p>
          <button className="primary-button" type="submit" disabled={creating}>Create session</button>
          </div> : null}
        </form>
        </div>
        <div className="lobby-leaderboard-column" aria-label="Leaderboards">
        <HumanLeaderboardPanel baseUrl={baseUrl} api={api} />
        <BotLeaderboardPanel baseUrl={baseUrl} api={api} />
        </div>
        </div>
        {alert ? <p className="error-message" role="alert">{alert}</p> : null}
      </section>
    </main>
  );
}
