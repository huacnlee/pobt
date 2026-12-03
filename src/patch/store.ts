// The price patch's games: the folders the player patches (found in the usual places the first time, or added), with
// the language of each one's names when the player chose another than its settings say; and the calls to the native
// side (`ext/pobt-native/src/patch`), which reads and writes the game's files off the UI thread.
import { signal, Storage } from "nsh";
import { Pob } from "pobt/native";
import type { Game, Priced } from "./core";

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
  patch: { at: number; items: number; uniques: number; language: string } | null;
}

export interface Outcome {
  items: number;
  uniques: number;
  unmatched: string[];
  at: number;
}

/** A game kept: its folder, and the language chosen for it (none: its settings'). */
export interface Kept {
  root: string;
  language?: string;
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

export const apply = async (req: { root: string; language: string; items: Priced[]; uniques: Priced[] }) =>
  answer<Outcome>(await Pob.pricePatchApply(JSON.stringify(req)));

export const restore = async (root: string) => answer<{ restored: boolean }>(await Pob.pricePatchRestore(root)).restored;
