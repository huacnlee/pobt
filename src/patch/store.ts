// The price patch's games: the folders the player patches (found in the usual places the first time, or added), with
// the language of each one's names when the player chose another than its settings say; and the calls to the native
// side (`ext/pobt-native/src/patch`), which reads and writes the game's files off the UI thread.
import { signal, Storage } from "nsh";
import { Pob } from "pobt/native";
import type { Game, Priced, PriceSet } from "./core";
import { pricesFor } from "./prices";

/** What the native side says of a game's folder. */
export interface Install {
  root: string;
  game: Game;
  tencent: boolean;
  ggpk: boolean;
  /** The languages it has names in (`en`, `fr`, `zh-TW`, `zh-CN`…). */
  languages: string[];
  /** Its language as its settings say. */
  language: string | null;
  /** POBT's patch installed now; null when there is none (or the game was updated since). */
  patch: { at: number; items: number; uniques: number; language: string; source: string; pricesAt: string } | null;
}

export interface Outcome {
  items: number;
  uniques: number;
  unmatched: string[];
  at: number;
}

/** What a patch labels: items and uniques, or only one of them (the other shown as the game ships it). */
export type Scope = "all" | "items" | "uniques";

/** A game kept: its folder, the language chosen for it (none: its settings'), and what its patch labels. */
export interface Kept {
  root: string;
  language?: string;
  scope?: Scope;
}

const KEY = "patch.games";
export const kept = signal<Kept[] | null>(null);

function save(list: Kept[]) {
  kept.set(list);
  void Storage.setItem(KEY, JSON.stringify(list)).catch(() => {});
}

function answer<T>(json: string): T {
  const value = JSON.parse(json || '{"error":"no answer"}') as T & { error?: string };
  if (value.error) throw new Error(value.error);
  return value;
}

/** The games kept; the first time, those found where games are often installed. */
export async function loadGames(): Promise<Kept[]> {
  const stored = await Storage.getItem(KEY).catch(() => null);
  if (stored) {
    const list = JSON.parse(stored) as Kept[];
    kept.set(list);
    return list;
  }
  const found = answer<string[]>(await Pob.pricePatchFind()).map((root) => ({ root }));
  save(found);
  return found;
}

export const inspect = async (root: string) => answer<Install>(await Pob.pricePatchInspect(root));

/** What each game kept is, by its folder, once read: the native side reads its index (a few seconds in a
 * Content.ggpk), so each is read once, and again after a patch. */
export const installs = signal<Record<string, Install | { error: string }>>({});

export async function refresh(root: string) {
  try {
    const i = await inspect(root);
    installs.update((all) => ({ ...all, [root]: i }));
  } catch (e) {
    installs.update((all) => ({ ...all, [root]: { error: e instanceof Error ? e.message : String(e) } }));
  }
}

/** Adds a game's folder (the same folder once). */
export function addGame(root: string) {
  const list = kept() ?? [];
  if (!list.some((g) => g.root.toLowerCase() === root.toLowerCase())) save([...list, { root }]);
}

export function removeGame(root: string) {
  save((kept() ?? []).filter((g) => g.root !== root));
}

export function chooseLanguage(root: string, language: string) {
  save((kept() ?? []).map((g) => (g.root === root ? { ...g, language } : g)));
}

export function chooseScope(root: string, scope: Scope) {
  save((kept() ?? []).map((g) => (g.root === root ? { ...g, scope } : g)));
}

// ---- the prices, by game and realm

export type PriceState = { set?: PriceSet; error?: string; loading: boolean };
export const prices = signal<Record<string, PriceState>>({});
const priceKey = (game: Game, tencent: boolean) => `${game}:${tencent ? "tencent" : "ninja"}`;

export const priceState = (game: Game, tencent: boolean): PriceState | undefined => prices()[priceKey(game, tencent)];

/** The prices of a game's realm: those fetched in this run unless `again` (poe.ninja's pages are kept 50 minutes
 * anyway). */
export async function loadPrices(game: Game, tencent: boolean, again = false): Promise<PriceSet> {
  const key = priceKey(game, tencent);
  const now = prices()[key];
  if (now?.set && !again) return now.set;
  prices.update((all) => ({ ...all, [key]: { ...all[key], loading: true, error: undefined } }));
  try {
    const set = await pricesFor(game, tencent);
    prices.update((all) => ({ ...all, [key]: { set, loading: false } }));
    return set;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    prices.update((all) => ({ ...all, [key]: { ...all[key], loading: false, error } }));
    throw e;
  }
}

export const apply = async (req: { root: string; language: string; items: Priced[]; uniques: Priced[]; source: string; pricesAt: string }) =>
  answer<Outcome>(await Pob.pricePatchApply(JSON.stringify(req)));

export const restore = async (root: string) => answer<{ restored: boolean }>(await Pob.pricePatchRestore(root)).restored;
