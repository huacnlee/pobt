// The build open in POBT's build editor, held by the official Path of Building running with no window
// (ext/pobt-native/src/host/service.rs). Every number and list comes from POB itself, and every change goes through
// POB's own controls, so the editor follows each POB update with nothing here to change.
import { linkMoved, linkSaved } from "../characters/links";
import { codeOfWeGameShare, isWeGameShare } from "./wegame-share";
import { batch, signal } from "nsh";
import { Pob } from "pobt/native";
import { type Dropped, nameOf, pathOf } from "../dropped";
import type { AiProgress } from "../analysis";
import { appGame } from "../app-settings";
import { ON_WEB } from "../on-web";
import { t } from "./i18n";
import { serviceStarted } from "../pro/registry";
import { noteOpen } from "./recent/opened";
import { byPath, close, EMPTY, type Kept, moved, neighbour, type OpenBuild, type OpenState, refresh, settle, type Who } from "./open/core";

export type Game = "poe1" | "poe2";

export class PobError extends Error {}

/** Runs operation `op` of POB's service (service.lua, service/<page>.lua) and returns its answer. */
export async function pob<T = unknown>(op: string, args: unknown = {}): Promise<T> {
  const answer = JSON.parse(await Pob.serviceRequest(op, JSON.stringify(args))) as { ok?: T; err?: string };
  if (answer.err !== undefined) {
    // What the user reads is POB's message; where it came from (the Lua traceback) goes to the log.
    console.error(`POB ${op}: ${answer.err}`);
    const first = answer.err.split("\n")[0].replace(/^(Error: )?[\w/.-]+\.lua:\d+: /, "");
    throw new PobError(first);
  }
  return answer.ok as T;
}

/** A POB control as service.lua reads it. */
export type Control = {
  shown: boolean;
  enabled: boolean;
  label?: string;
  kind: "list" | "edit" | "check" | "other";
  sel?: number;
  items?: string[];
  text?: string;
  placeholder?: string;
  checked?: boolean;
};

export type Summary = {
  name: string;
  /** The file it is saved to, null for one never saved. */
  path: string | null;
  className: string;
  ascendClassName: string;
  level: number;
  pointsUsed: number;
  /** POB's points line as it draws it, in its colour codes ("^7118 / 123   ^78 / 8"), and its explanation. */
  points: string;
  pointsReq: string;
  ascUsed: number;
  unsaved: boolean;
  revision: number;
};

/** A build or a folder in POB's builds folder, as its build list shows it. */
export type BuildEntry = {
  folder?: string;
  name?: string;
  subPath: string;
  path: string;
  modified?: number;
  level?: number;
  className?: string;
  ascendClassName?: string;
};

export type BuildFolder = { buildPath: string; subPath: string; sort: string; list: BuildEntry[] };

export type SortMode = "NAME" | "CLASS" | "EDITED" | "LEVEL";

/** POB's builds folder `subPath` ("" for the top), or the builds matching `filter` in every folder. */
export function listBuilds(subPath: string, filter: string, sort?: SortMode): Promise<BuildFolder> {
  return pob<BuildFolder>("builds", { subPath, filter, sort });
}

/** A new folder `name` in POB's builds folder `subPath`; its own sub path ("Act/New/"). */
export async function newFolder(subPath: string, name: string): Promise<string> {
  return (await pob<{ subPath: string }>("newFolder", { subPath, name })).subPath;
}

/** Renames a build or a folder of POB's builds folder, or copies it (`copy`) under the new name; its new path. */
export async function renameEntry(entry: BuildEntry, name: string, copy = false): Promise<string> {
  const args = { path: entry.path, subPath: entry.subPath, folder: !!entry.folder, name, copy };
  const path = (await pob<{ path: string }>("renameEntry", args)).path;
  if (!copy) followMove(entry, path);
  return path;
}

/** Moves a build or a folder into the folder `to` ("" the top) of POB's builds folder; its new path. */
export async function moveEntry(entry: BuildEntry, to: string): Promise<string> {
  const path = (await pob<{ path: string }>("moveEntry", { path: entry.path, folder: !!entry.folder, to })).path;
  followMove(entry, path);
  return path;
}

/** The open builds kept of a file or folder moved to `to` (null: deleted) follow it. */
function followMove(entry: BuildEntry, to: string | null) {
  const slash = (p: string) => (entry.folder ? `${p}/` : p);
  openBuilds.set(moved(openBuilds(), slash(entry.path), to === null ? null : slash(to)));
  linkMoved(slash(entry.path), to === null ? null : slash(to));
}

/** Every folder of POB's builds folder, by its sub path ("Act/", "Act/Sub/"): where an entry can be moved to. */
export async function listFolders(): Promise<string[]> {
  return (await pob<{ folders: string[] }>("folders")).folders;
}

/** Deletes a build, or a folder with all it holds, from POB's builds folder. */
export async function deleteEntry(entry: BuildEntry): Promise<void> {
  await pob("deleteEntry", { path: entry.path, folder: !!entry.folder });
  followMove(entry, null);
}

/** Opens a build file of POB's builds folder beside the builds open; saving writes it back. One already open shows as it
 * is, with its unsaved changes. */
export async function openFile(entry: BuildEntry): Promise<void> {
  const open = byPath(openBuilds(), entry.path);
  if (open) await switchTo(open.id);
  else await run(() => pob("openFile", { path: entry.path, name: entry.name }), entry.name);
  noteOpen(entry.path);
}

/** A new, empty build beside the builds open, as POB's New makes it. */
export async function newBuild(): Promise<void> {
  await run(() => pob("new"));
}

export type SaveResult = { path?: string; exists?: string; needsName?: boolean };

/** Saves the open build to its file, or (`name` given) as `name` in the builds folder `subPath`. */
export async function saveBuild(as?: { name: string; subPath?: string; overwrite?: boolean }): Promise<SaveResult> {
  const before = build.sidebar()?.summary.path ?? null;
  const r = await pob<SaveResult>("save", as ?? {});
  if (r.path) {
    noteOpen(r.path);
    linkSaved(openBuilds().active, before, r.path);
  }
  // The AI's report goes beside the file (ai.rs: `<name>.ai.json`): one made before the build had a file, or (Save
  // as) the one kept beside its file before
  const report = build.aiReport() ?? (before && r.path && r.path !== before ? Pob.aiSaved(before) : "");
  if (r.path && report && Pob.aiSave(r.path, typeof report === "string" ? report : JSON.stringify(report))) build.aiReport.set(null);
  await reload();
  return r;
}

/** Opens a build in POB beside the builds open. `target`: an open build opened again (a switch), which keeps the
 * build's pages on screen while POB reads it. */
async function run(open: () => Promise<unknown>, name?: string, target?: number): Promise<void> {
  const leaving = openBuilds().active;
  if (leaving !== null) aiReports.set(leaving, build.aiReport());
  batch(() => {
    build.busy.set(true);
    build.loading.set(name ?? "");
    if (target === undefined) build.open.set(false);
    build.error.set("");
    build.aiReport.set(null);
  });
  try {
    await open();
  } finally {
    const now = await keepOpen(target);
    batch(() => {
      if (now !== null) build.aiReport.set(aiReports.get(now) ?? null);
      build.open.set(now !== null);
      build.busy.set(false);
      build.loading.set(null);
    });
  }
  await reload();
}

/** The builds open in the editor: the one POB holds (`active`), and the others as they were left. */
export const openBuilds = signal<OpenState>(EMPTY);
/** The AI's report of each open build with no file, while another is shown. */
const aiReports = new Map<number, AiProgress | null>();

/** Keeps the builds POB closed since (service.lua `closed`) open beside the one it holds now; that one's id (null:
 * none open). `target`: the open build POB opened again. */
async function keepOpen(target?: number): Promise<number | null> {
  try {
    const r = await pob<{ builds: Kept[]; now: Who | null }>("closed");
    const s = settle(openBuilds(), r.builds, r.now, target);
    for (const id of aiReports.keys()) if (!s.list.some((b) => b.id === id)) aiReports.delete(id);
    openBuilds.set(s);
    return s.active;
  } catch (e) {
    console.warn(`open builds: ${String((e as Error).message ?? e)}`);
    return openBuilds().active;
  }
}

/** What must reach POB before another build replaces the open one (an edit box's change waiting on its timer). */
const pending = new Set<() => Promise<void> | void>();
/** Registers a write waiting to reach POB (`flush` sends it now) until the returned function is called. */
export function beforeSwitch(flush: () => Promise<void> | void): () => void {
  pending.add(flush);
  return () => void pending.delete(flush);
}

/** Shows open build `id` in place of the one shown, as it was left: its unsaved changes, its file. */
export async function switchTo(id: number): Promise<void> {
  const b = openBuilds().list.find((o) => o.id === id);
  if (!b || id === openBuilds().active || build.loading() !== null) return;
  for (const flush of [...pending]) await flush();
  const { name, path, unsaved } = b.summary;
  await run(() => pob("open", { xml: b.xml, path, name, unsaved }), name, id);
}

/** Opens again the builds kept from the last time (`s`: every one with its XML), the one shown then in front, or behind
 * another about to be opened (`behind`). */
export async function restoreBuilds(s: OpenState, behind = false): Promise<void> {
  const list = s.list.filter((b) => b.xml);
  const shown = list.find((b) => b.id === s.active) ?? list.at(-1);
  if (!shown || openBuilds().list.length) return;
  openBuilds.set({ ...s, list, active: null });
  if (!behind) await switchTo(shown.id);
}

/** Closes open build `id`, its unsaved changes lost (the screens ask first). The one shown gives its place to the next
 * one open; with none left, nothing is shown. */
export async function closeOpen(id: number): Promise<void> {
  const s = openBuilds();
  const next = id === s.active ? neighbour(s, id) : undefined;
  if (next) await switchTo(next.id);
  else if (id === s.active) {
    await pob("close");
    build.open.set(false);
  }
  openBuilds.set(close(openBuilds(), id));
  aiReports.delete(id);
}

export type { OpenBuild };

/** A line of the sidebar's stat list; `detail`: POB breaks it down (calcs.stat). */
export type SidebarLine = { left?: string; right?: string; center?: boolean; detail?: boolean };

export type SidebarData = {
  summary: Summary;
  mainSocketGroup?: Control;
  mainSkill?: Control;
  mainSkillPart?: Control;
  mainSkillStageCount?: Control;
  mainSkillMineCount?: Control;
  mainSkillMinion?: Control;
  mainSkillMinionSkill?: Control;
  lines: SidebarLine[];
  warnings: string[];
};

/** The Path of Building behind the editor: it loads once per run. */
export const service = {
  state: signal<"idle" | "loading" | "ready" | "failed">("idle"),
  error: signal(""),
  version: signal(""),
  /** The game whose Path of Building runs: one per run of POBT (POB works from its own folder). */
  game: signal<Game | null>(null),
};

export type History = { undo: number; redo: number; undoOp: string | null; redoOp: string | null };
const NO_HISTORY: History = { undo: 0, redo: 0, undoOp: null, redoOp: null };

export const build = {
  /** Whether a build is open. */
  open: signal(false),
  /** POB's calculation count: it changes after every recalculation, so what reads it reloads. */
  revision: signal(0),
  sidebar: signal<SidebarData | null>(null),
  busy: signal(false),
  error: signal(""),
  /** The build being opened (its name), from the moment it is asked for until POB has it: the editor shows it at
   * once, loading, instead of waiting on the list. */
  loading: signal<string | null>(null),
  /** The AI's report of a build with no file yet, kept beside it once it is saved. */
  aiReport: signal<AiProgress | null>(null),
  /** The build's history (service.lua): how many steps Undo and Redo have, and the operation each next one was. */
  history: signal<History>(NO_HISTORY),
};


/** Starts the Path of Building of `game` with no window; resolves once it is ready or failed. */
export async function startService(game: Game): Promise<void> {
  // The other game's Path of Building runs: the service stops it (its build closes) and starts this one.
  if (service.game() && service.game() !== game) {
    batch(() => {
      build.open.set(false);
      build.sidebar.set(null);
      build.error.set("");
      openBuilds.set(EMPTY);
      service.state.set("idle");
    });
  }
  if (service.state() === "ready" || service.state() === "loading") return;
  service.game.set(game);
  service.state.set("loading");
  const why = Pob.serviceStart(game);
  if (why) {
    batch(() => {
      service.error.set(why);
      service.state.set("failed");
    });
    return;
  }
  await new Promise<void>((resolve) => {
    const poll = () => {
      const s = JSON.parse(Pob.serviceStatus()) as { state: string; error: string; version: string };
      if (s.state === "loading") return void setTimeout(poll, 100);
      batch(() => {
        service.version.set(s.version);
        service.error.set(s.error);
        service.state.set(s.state === "ready" ? "ready" : "failed");
      });
      watchPobUpdate();
      // what Pro runs beside the service (src/pro/registry.ts)
      if (s.state === "ready") serviceStarted();
      resolve();
    };
    poll();
  });
}

/** Path of Building's own update (service.lua `pobUpdate`), as its window's Check for Update / Update Ready button. */
export type PobUpdate = {
  version: string;
  /** The version downloaded, "" when unknown or none is. */
  next?: string;
  /** "normal" or "basic" once POB has downloaded one, ready to apply; "" otherwise. */
  available: string;
  checking: boolean;
  progress: string;
  error: string;
  /** When a check last finished (Unix seconds), 0 before one has. */
  checked: number;
  /** A POB run from its source (no updates). */
  dev: boolean;
};

export const pobUpdate = {
  state: signal<PobUpdate | null>(null),
  /** "applying" while the update goes in; the error of the last try. */
  applying: signal(false),
  error: signal(""),
};

let pobUpdateTimer: ReturnType<typeof setTimeout> | undefined;
/** Reads POB's update state now, then every few seconds while it checks and every minute otherwise (POB checks at
 * start and every 12 hours in its frames, which only run on the screens' requests: each read runs what it finished). */
function watchPobUpdate(op = "pobUpdate") {
  clearTimeout(pobUpdateTimer);
  if (service.state() !== "ready") return;
  void pob<PobUpdate>(op).then(
    (u) => {
      pobUpdate.state.set(u);
      pobUpdateTimer = setTimeout(watchPobUpdate, u.checking ? 2000 : 60000);
    },
    () => {
      pobUpdateTimer = setTimeout(watchPobUpdate, 60000);
    },
  );
}

/** Checks for an update of Path of Building now. */
export function checkPobUpdate() {
  watchPobUpdate("pobUpdateCheck");
}

/** Checks for an update of the running Path of Building, which downloads it; resolves with where it then stands. */
export async function fetchPobUpdate(progress: (text: string) => void): Promise<PobUpdate> {
  clearTimeout(pobUpdateTimer);
  let u = await pob<PobUpdate>("pobUpdate");
  if (!u.available && !u.checking) u = await pob<PobUpdate>("pobUpdateCheck");
  while (u.checking) {
    pobUpdate.state.set(u);
    progress(u.progress);
    await new Promise((r) => setTimeout(r, 500));
    u = await pob<PobUpdate>("pobUpdate");
  }
  pobUpdate.state.set(u);
  pobUpdateTimer = setTimeout(watchPobUpdate, 60000);
  return u;
}

/** Applies the update Path of Building downloaded: POB stops and starts again on the new version, the open builds then
 * as they were, with their unsaved changes; when POB's runtime changed too, POBT starts again itself, without them. */
export async function applyPobUpdate(): Promise<void> {
  const game = service.game();
  if (!game || pobUpdate.applying()) return;
  clearTimeout(pobUpdateTimer);
  batch(() => {
    pobUpdate.applying.set(true);
    pobUpdate.error.set("");
  });
  const shown = openBuilds().active;
  try {
    if (shown !== null) {
      for (const flush of [...pending]) await flush();
      aiReports.set(shown, build.aiReport());
      await pob("leave");
      await keepOpen();
    }
  } catch (e) {
    // it could not be kept: no update, rather than its changes lost
    pobUpdate.error.set(String((e as Error).message ?? e));
    pobUpdate.applying.set(false);
    return;
  }
  const why = Pob.serviceApplyUpdate();
  if (why === "restart") return; // POBT starts again
  batch(() => {
    build.open.set(false);
    build.sidebar.set(null);
    build.error.set("");
    pobUpdate.state.set(null);
    service.state.set("idle");
  });
  if (why) pobUpdate.error.set(why);
  await startService(game);
  pobUpdate.applying.set(false);
  if (shown !== null && service.state() === "ready") await switchTo(shown).catch((e) => build.error.set(String((e as Error).message ?? e)));
}

/** What the user pasted, as POB opens it: the XML, or a build code (a link is fetched first, by POB's site list; a
 * WeGame share link's character exported). */
async function source(input: string): Promise<{ xml?: string; code?: string }> {
  const text = input.trim();
  if (text.startsWith("<")) return { xml: text };
  // a WeGame share link (Tencent's Path of Exile 2): its character, exported as the Characters page exports it
  if (isWeGameShare(text)) return { code: await codeOfWeGameShare(text) };
  if (/^https?:\/\//i.test(text)) {
    const url = await pob<string | null>("link", { url: text });
    if (!url) throw new PobError("Path of Building does not know this site");
    const res = await fetch(url).catch((e) => {
      // most of these sites let no other page read them
      throw ON_WEB ? new PobError(t("linkOnWeb")) : e;
    });
    if (!res.ok) throw new PobError(`HTTP ${res.status}`);
    const body = (await res.text()).trim();
    return body.startsWith("<") ? { xml: body } : { code: body };
  }
  return { code: text };
}

/** Opens a build's file (dropped on the editor): Path of Building's XML, or a text file holding a build code or a link. */
export async function openBuildFile(file: Dropped): Promise<void> {
  const text = typeof file === "string" ? Pob.readBuildFile(pathOf(file)) : await file.text();
  await openBuild(text, nameOf(file).replace(/\.(xml|txt|build)$/i, ""));
}

/** Opens a pasted build beside the builds open. */
export async function openBuild(input: string, name?: string): Promise<void> {
  await run(async () => pob("open", { ...(await source(input)), name }), name);
}

/** Another build (pasted: a build code, a link, the XML) brought into the open one (loadouts.lua `import`): as a new
 * version named `name`, or in place of the version in use; its configuration only with `config`. The open build is
 * then opened again with it, on the same file, unsaved. */
export async function importIntoBuild(input: string, o: { mode: "add" | "replace"; name?: string; config: boolean }): Promise<void> {
  const from = await source(input);
  const { xml } = await pob<{ xml: string }>("loadouts.import", { ...from, ...o });
  const sum = build.sidebar()?.summary;
  await run(async () => pob("open", { xml, name: sum?.name, path: sum?.path ?? undefined }), sum?.name);
}

/** The build code of the open build. */
export async function exportCode(): Promise<string> {
  return (await pob<{ code: string }>("export")).code;
}

/** Reads the sidebar again and tells every page POB recalculated. */
export async function reload(): Promise<void> {
  try {
    // the history apart: a Path of Building service older than it (a development one not started again) has none
    const [sidebar, history] = await Promise.all([pob<SidebarData>("sidebar"), pob<History>("history").catch(() => NO_HISTORY)]);
    batch(() => {
      build.history.set(history);
      build.sidebar.set(sidebar);
      build.revision.set(sidebar.summary.revision);
      build.error.set("");
      openBuilds.set(refresh(openBuilds(), sidebar.summary));
    });
  } catch (e) {
    build.error.set(String((e as Error).message ?? e));
  }
}

/** Undoes the last change to the build (`"undo"`) or redoes the last undone (`"redo"`), as one step whatever parts of
 * it the change touched (service.lua's history), then reloads. */
export async function step(op: "undo" | "redo"): Promise<void> {
  if (build.busy() || (op === "undo" ? !build.history().undo : !build.history().redo)) return;
  await change(op);
}

/** Acts on a POB control as the user would (a list's 1-based index, an edit box's text, a check box's state), then
 * reloads. `path` leads from the build to the control: `["controls", "mainSocketGroup"]`. */
export async function act(path: (string | number)[], value: number | string | boolean): Promise<void> {
  build.busy.set(true);
  try {
    await pob("act", { path, value });
    await reload();
  } catch (e) {
    build.error.set(String((e as Error).message ?? e));
  } finally {
    build.busy.set(false);
  }
}

/** Runs a page's operation that changes the build (`"skills.setGemLevel"`), then reloads. */
export async function change(op: string, args: unknown = {}): Promise<void> {
  build.busy.set(true);
  try {
    await pob(op, args);
    await pob("settle");
    await reload();
  } catch (e) {
    build.error.set(String((e as Error).message ?? e));
  } finally {
    build.busy.set(false);
  }
}

/** Follows what an AI agent changes over MCP (ext/pobt-native/src/mcp.rs): the build it opened or changed shows in the
 * editor, as the user's own changes do. The agent may have started Path of Building itself. */
async function followMcp(): Promise<void> {
  let seen = "0";
  for (;;) {
    seen = await Pob.mcpChanged(seen);
    try {
      const s = JSON.parse(Pob.serviceStatus()) as { state: string };
      if (s.state !== "ready") continue;
      if (service.state() !== "ready") await startService(service.game() ?? appGame());
      const summary = await pob<Summary>("summary");
      if (!summary.className) continue;
      build.open.set(true);
      if (summary.path) noteOpen(summary.path);
      // a build the agent opened goes beside those open
      await keepOpen();
      await reload();
    } catch (e) {
      console.warn(`MCP: ${String((e as Error).message ?? e)}`);
    }
  }
}
void followMcp();

/** After the screens are loaded again in a running POBT (a development reload: the native module, and Path of Building
 * in it, live on), the build Path of Building still holds shows again: true when there is one. */
export async function resumeOpenBuild(game: Game): Promise<boolean> {
  try {
    const s = JSON.parse(Pob.serviceStatus()) as { state: string };
    if (s.state !== "ready") return false;
    await startService(game);
    if (service.state() !== "ready") return false;
    const summary = await pob<Summary>("summary");
    if (!summary.className) return false;
    build.open.set(true);
    if (summary.path) noteOpen(summary.path);
    await keepOpen();
    await reload();
    return true;
  } catch {
    return false;
  }
}
