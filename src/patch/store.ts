// The price patch's games: the folders the player patches (found in the usual places the first time, or added), with
// the language of each one's names when the player chose another than its settings say; and the calls to the native
// side (`ext/pobt-native/src/patch`), which reads and writes the game's files off the UI thread; the prices are
// each client's own market's. With them, the mod patch's settings: each game's styles, and whether a game's patch
// writes them.
import { signal, Storage } from "nsh";
import { Pob } from "pobt/native";
import { defaultConfig, fromRows, type Game, type ModConfig, type ModUnit, type Priced } from "./core";
import { MOD_DEFAULTS } from "./mod-defaults";
import { marketPricesOf } from "../market/data/engine";
import { sourceOf } from "../market/data/source";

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
  patch: { at: number; items: number; uniques: number; mods: number; language: string; source: string; pricesAt: string } | null;
  /** POBT patched it and the game's index changed since: an update or a repair put its names back. */
  undone: boolean;
}

export interface Outcome {
  items: number;
  uniques: number;
  /** How many mods' texts the mod patch changed. */
  mods: number;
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
  /** Whether the mod patch is written with the prices. */
  mods?: boolean;
}

const KEY = "patch.games";
export const kept = signal<Kept[] | null>(null);

function save(list: Kept[]) {
  kept.set(list);
  void Storage.setItem(KEY, JSON.stringify(list)).catch(() => {});
}

function answer<T>(json: string): T {
  const value = JSON.parse(json || '{"error":"no answer"}');
  if (typeof value === "object" && value !== null && "error" in value && value.error) throw new Error(String(value.error));
  return value as T;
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

export function chooseMods(root: string, mods: boolean) {
  save((kept() ?? []).map((g) => (g.root === root ? { ...g, mods } : g)));
}

// ---- the prices: each client's own market's

export interface ClientPrices {
  items: Priced[];
  uniques: Priced[];
  /** poe.ninja, or poecurrency.top (Tencent's). */
  source: "ninja" | "poecurrency";
  league: string;
  /** When they were taken (ISO). */
  at: string;
}

/** The prices of a client's own market, made labels: the official realm's from poe.ninja, Tencent's from
 * poecurrency.top (with what it lacks from the official realm's, `~`), whichever market the market shows. */
export async function clientPrices(game: Game, tencent: boolean): Promise<ClientPrices> {
  const { league, prices, at } = await marketPricesOf(sourceOf(game, tencent));
  const rows = prices.map((p) => ({ name: p.name, local: p.local, kind: p.kind, chaos: p.chaos, depth: p.listings, borrowed: p.borrowed }));
  return { ...fromRows(game, rows), source: tencent ? "poecurrency" : "ninja", league, at };
}

export const apply = async (req: { root: string; language: string; items: Priced[]; uniques: Priced[]; source: string; pricesAt: string; mods?: ModConfig }) =>
  answer<Outcome>(await Pob.pricePatchApply(JSON.stringify(req)));

export const restore = async (root: string) => answer<{ restored: boolean }>(await Pob.pricePatchRestore(root)).restored;

// ---- the mod patch's settings: one set of styles a game (Path of Exile, Path of Exile 2), its defaults until the
// player changes them

const modsKey = (game: Game) => `patch.mods.${game}`;
export const modConfigs = signal<Partial<Record<Game, ModConfig>>>({});

/** A game's mod patch: as the player left it, else the defaults. */
export async function loadModConfig(game: Game): Promise<ModConfig> {
  const have = modConfigs()[game];
  if (have) return have;
  const stored = await Storage.getItem(modsKey(game)).catch(() => null);
  const config = stored ? (JSON.parse(stored) as ModConfig) : defaultConfig(game, MOD_DEFAULTS);
  modConfigs.update((all) => ({ ...all, [game]: config }));
  return config;
}

export function saveModConfig(game: Game, config: ModConfig) {
  modConfigs.update((all) => ({ ...all, [game]: config }));
  void Storage.setItem(modsKey(game), JSON.stringify(config)).catch(() => {});
}

/** A game's mod patch back to the defaults. */
export function resetModConfig(game: Game) {
  saveModConfig(game, defaultConfig(game, MOD_DEFAULTS));
}

/** The mods of the game in `root` the player may style, in the client's language. */
export const listMods = async (root: string, language: string) => answer<{ game: Game; units: ModUnit[] }>(await Pob.pricePatchMods(root, language)).units;