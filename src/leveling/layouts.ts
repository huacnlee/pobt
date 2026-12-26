// Exile UI's pictures of the areas' layouts (core/layouts.ts), as its own overlay gets them: from its GitHub branch,
// kept on disk (`cache/layouts/<game>/`) and shown from there. Its version file is asked once a run: a new version
// (Exile UI's pictures of a new act, a layout redrawn) brings the new list, and the pictures kept are dropped to be
// fetched again. Through the gh-proxy.org mirror when the launcher's GitHub mirror is on. With no data folder (the
// headless tests) a picture is shown from its URL.
import { signal, untracked } from "nsh";
import { Pob } from "pobt/native";
import { appSettings } from "../app-settings";
import { CACHE } from "../market/data/cache";
import { dataFolder, exists, pathOf, readJson, removeAll, writeBytes, writeJson } from "../market/data/store";
import { type AreaLayouts, type LayoutGame, LAYOUT_SOURCES, layoutTree, layoutUrl, listedFiles } from "./core/layouts";

const folderOf = (game: LayoutGame) => `${CACHE}/layouts/${game}`;
const MIRROR = "https://gh-proxy.org/";
const viaMirror = (url: string) => (appSettings().github_proxy ? MIRROR + url : url);

interface Kept {
  version: number;
  files: string[];
}

/** Each game's areas' pictures, by area id in lower case, once their list is known (kept, or fetched). */
const trees = signal<Partial<Record<LayoutGame, Map<string, AreaLayouts>>>>({});
/** Why a game's list could not be had, while it cannot (no copy kept and none fetched). */
const failures = signal<Partial<Record<LayoutGame, string>>>({});
const loading = new Map<LayoutGame, Promise<void>>();

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(viaMirror(url), { headers: { "cache-control": "no-cache" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** After a failure, how long until the list is asked for again by itself: the pages ask at each read of the game's log,
 * every second. */
const WAIT_MS = 60_000;
const failedAt = new Map<LayoutGame, number>();

async function load(game: LayoutGame) {
  if (Date.now() - (failedAt.get(game) ?? -WAIT_MS) < WAIT_MS) return;
  const s = LAYOUT_SOURCES[game];
  const listFile = `${folderOf(game)}/list.json`;
  const kept = await readJson<Kept>(listFile);
  if (kept?.files.length) trees.set({ ...trees(), [game]: layoutTree(kept.files) });
  try {
    const version = Number((await getJson(layoutUrl(game, s.version)) as { version?: number }).version ?? 0);
    if (kept?.files.length && kept.version === version) return;
    const files = listedFiles(await getJson(layoutUrl(game, s.list)));
    if (!files.length) throw new Error("empty list");
    // a new version: the pictures kept may have been redrawn
    if (kept) await removeAll(folderOf(game)).catch(() => {});
    await writeJson(listFile, { version, files } satisfies Kept);
    known.clear();
    fitKnown.clear();
    trees.set({ ...trees(), [game]: layoutTree(files) });
    failures.set({ ...failures(), [game]: undefined });
  } catch (e) {
    failedAt.set(game, Date.now());
    if (!kept?.files.length) failures.set({ ...failures(), [game]: e instanceof Error ? e.message : String(e) });
  }
}

/** Gets a game's list of pictures, once a run (again after a failure with nothing kept). An effect that calls it does
 * not run again by the failure: it would ask without end. */
export function loadLayouts(game: LayoutGame): void {
  if (loading.has(game) && !untracked(failures)[game]) return;
  const p = load(game);
  loading.set(game, p);
}

/** An area's pictures (its id as the log says it), once the game's list is known; undefined before, null when it has
 * none. Reactive. */
export function areaLayouts(game: LayoutGame, id: string): AreaLayouts | null | undefined {
  const tree = trees()[game];
  if (!tree) return undefined;
  return tree.get(id.toLowerCase()) ?? null;
}

/** Why the game's pictures cannot be had now, if they cannot. Reactive. */
export const layoutsFailure = (game: LayoutGame): string | undefined => failures()[game];

/** The list was asked and is being waited for. Reactive. */
export const layoutsLoading = (game: LayoutGame): boolean => !trees()[game] && !failures()[game];

/** What each picture is shown from, once known: its file, or its URL when it could not be kept. */
const known = new Map<string, Promise<string>>();
let active = 0;
const waiting: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (active >= 4) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await work();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

async function keep(game: LayoutGame, file: string): Promise<string> {
  const url = viaMirror(layoutUrl(game, file, true));
  if (!dataFolder()) return url;
  // no spaces in the file kept
  const name = `${folderOf(game)}/${file.replace(/\s+/g, "-")}`;
  if (await exists(name)) return pathOf(name);
  try {
    const r = await slot(() => fetch(url));
    if (!r.ok) return url;
    await writeBytes(name, new Uint8Array(await r.arrayBuffer()));
    return pathOf(name);
  } catch {
    return url;
  }
}

/** Where to show a picture of the game's from (its file name in Exile UI's list): its file once kept. */
export function layoutPicture(game: LayoutGame, file: string): Promise<string> {
  const key = `${game}/${file}`;
  let hit = known.get(key);
  if (!hit) {
    hit = keep(game, file);
    known.set(key, hit);
  }
  return hit;
}

/** A picture as the page shows it: where from, its size, and whether it is only a rough layout. */
export interface FitPicture {
  src: string;
  width: number;
  height: number;
  rough: boolean;
}
const fitKnown = new Map<string, Promise<FitPicture>>();

/** A picture without its frame, cut to what is drawn (`Pob.levelingFitMap`), kept beside it; as it is (Exile UI's are
 * all 600 across) when it was not kept as a file. */
export function fitLayoutPicture(game: LayoutGame, file: string): Promise<FitPicture> {
  const key = `${game}/${file}`;
  let hit = fitKnown.get(key);
  if (!hit) {
    hit = (async () => {
      const src = await layoutPicture(game, file);
      const whole = { src, width: 600, height: 600, rough: false };
      const kept = pathOf("");
      if (!src.startsWith(kept)) return whole;
      const dst = pathOf(`${src.slice(kept.length).replace(/\.[^./]+$/, "")}.fit.png`);
      const said = JSON.parse((await Pob.levelingFitMap(src, dst).catch(() => "")) || "{}") as { width?: number; height?: number; rough?: boolean };
      return said.width && said.height ? { src: dst, width: said.width, height: said.height, rough: !!said.rough } : whole;
    })();
    fitKnown.set(key, hit);
  }
  return hit;
}

/** What each picture is shown from in the overlay: made clear where it is black (`Pob.levelingClearMap`), for the
 * game to show through; the picture as it is when it was not kept as a file. */
const clearKnown = new Map<string, Promise<string>>();

/** Where to show a picture from with its black made clear (the overlay's): a PNG kept beside it. */
export function clearLayoutPicture(game: LayoutGame, file: string): Promise<string> {
  const key = `${game}/${file}`;
  let hit = clearKnown.get(key);
  if (!hit) {
    hit = (async () => {
      const src = await layoutPicture(game, file);
      // shown from its URL: not kept, nothing to make clear
      const kept = pathOf("");
      if (!src.startsWith(kept)) return src;
      const name = `${src.slice(kept.length).replace(/\.[^./]+$/, "")}.open.png`;
      const dst = pathOf(name);
      if (await exists(name)) return dst;
      const why = await Pob.levelingClearMap(src, dst).catch((e: unknown) => String(e));
      return why ? src : dst;
    })();
    clearKnown.set(key, hit);
  }
  return hit;
}

/** Fetches all of an area's pictures ahead, so each shows at once when the player gets to it. */
export function prefetchArea(game: LayoutGame, area: AreaLayouts) {
  const walk = (nodes: AreaLayouts["starts"]) => {
    for (const n of nodes) {
      void layoutPicture(game, n.file);
      walk(n.children);
    }
  };
  walk(area.starts);
  if (area.notes) void layoutPicture(game, area.notes);
}

/** Forgets a picture that would not show (a file cut short): shown from its URL instead. */
export function dropLayoutPicture(game: LayoutGame, file: string): string {
  const url = viaMirror(layoutUrl(game, file, true));
  fitKnown.set(`${game}/${file}`, Promise.resolve({ src: url, width: 600, height: 600, rough: false }));
  known.set(`${game}/${file}`, Promise.resolve(url));
  return url;
}

/** Asks for a game's list of pictures now, as the player says to after a failure. */
export function retryLayouts(game: LayoutGame): void {
  failedAt.delete(game);
  loadLayouts(game);
}

/** Sets a game's list of pictures by hand (the tests: no network). */
export function setLayoutsForTest(game: LayoutGame, files: string[]) {
  loading.set(game, Promise.resolve());
  trees.set({ ...trees(), [game]: layoutTree(files) });
}
