// The price check (poenavi's ぽえとれ, Awakened PoE Trade's way): an item copied in the game priced at once. A hotkey
// (Ctrl+D by default, wherever the keyboard is) copies the item under the pointer for the player (`Pob.priceCopy`:
// the game's own Ctrl+C) and prices what the clipboard then holds; or, the clipboard watched, every item the player
// copies is. A price is the market's of the realm chosen in the title bar (poe.ninja's, Tencent's poecurrency.top's,
// as the Market tab shows), for the game chosen; an item the market does not price by name (a rare) has its search
// on the realm's trade site. Kept for the next runs: the choices; for this run: the last items checked.
import { Clipboard, signal, Storage } from "nsh";
import { GlobalShortcut } from "nsh/desktop";
import { Pob } from "pobt/native";
import { appGame } from "../app-settings";
import { t } from "../market/data/i18n";
import { currentLeague } from "../editor/leagues";
import { leaguesOf, loadMarketRealm, marketLanguage, realmsOf, siteQuery, siteUrl, isTencent } from "../editor/market-realm";
import { marketPricesOf } from "../market/data/engine";
import { sourceOf } from "../market/data/source";
import type { Price } from "../market/core/types";
import { type CopiedItem, parseItem } from "./core/item";
import { type Priced, priceOf, tradeQuery } from "./core/price";

export interface PriceCheckSettings {
  /** The hotkey copies the item under the pointer and prices it. */
  hotkey: boolean;
  /** The hotkey, as a menu item's shortcut is written ("ctrl+d"). */
  shortcut: string;
  /** Every item copied is priced. */
  watch: boolean;
}

/** An item checked: what it is, its price (none: the market has it not by name), where to search it. */
export interface Checked {
  at: number;
  item: CopiedItem;
  priced: Priced | null;
  /** The price of a divine orb in the market's base unit, to show a big price in divines. */
  divine: number;
  /** The market's base unit: "c" (chaos), or Path of Exile 2's "ex". */
  unit: string;
  /** The search on the realm's trade site. */
  tradeUrl: string | null;
  realm: string;
  error?: string;
}

const KEY = "pricecheck.settings";
const DEFAULTS: PriceCheckSettings = { hotkey: false, shortcut: "ctrl+d", watch: false };

export const priceSettings = signal<PriceCheckSettings>(DEFAULTS);
/** The last items checked, newest first. */
export const checked = signal<Checked[]>([]);
/** The hotkey is held by the system for POBT (false: another app has it). */
export const hotkeyTaken = signal<boolean | null>(null);

let registered: string | null = null;
let watching: ReturnType<typeof setInterval> | null = null;
let lastClip = "";

/** The market's prices of the game's realm, kept a while: the item checked next is priced at once. */
let cache: { key: string; at: number; prices: Price[]; divine: number; named: Map<string, string> } | null = null;

async function marketOf(game: "poe1" | "poe2") {
  const realm = await loadMarketRealm(game);
  const lang = marketLanguage(realm);
  const key = `${game}:${realm.id}:${lang}`;
  if (cache && cache.key === key && Date.now() - cache.at < 30 * 60_000) return { realm, ...cache };
  const { prices } = await marketPricesOf(sourceOf(game, isTencent(realm)));
  const divine = prices.find((p) => p.name === "Divine Orb")?.chaos ?? 0;
  // the market's English in the client's words (Tencent's market names its own: `local`)
  const named = new Map<string, string>();
  if (lang && !isTencent(realm)) {
    const local = JSON.parse(Pob.gameNames(game, lang, JSON.stringify(prices.map((p) => p.name)))) as string[];
    prices.forEach((p, i) => local[i] && local[i] !== p.name && named.set(p.name, local[i]));
  }
  cache = { key, at: Date.now(), prices, divine, named };
  return { realm, ...cache };
}

const leagues = new Map<string, string>();

/** The search for `item` on the realm's trade site, in its current league. */
async function searchOf(game: "poe1" | "poe2", item: CopiedItem): Promise<string | null> {
  const realm = await loadMarketRealm(game);
  let league = leagues.get(realm.id);
  if (!league) {
    league = currentLeague(await leaguesOf(realm, realmsOf(game)).catch(() => [])) ?? undefined;
    if (league) leagues.set(realm.id, league);
  }
  if (!league) return null;
  return `${siteUrl(realm)}/search/${encodeURIComponent(league)}?q=${encodeURIComponent(siteQuery(realm, tradeQuery(item)))}`;
}

/** Prices `text` when it is an item copied; null when it is not one. */
export async function check(text: string): Promise<Checked | null> {
  const item = parseItem(text);
  if (!item) return null;
  const game = appGame();
  const unit = game === "poe2" ? "ex" : "c";
  let result: Checked;
  try {
    // the market of a realm, asked for when not kept: given up after a while (offline, its site down)
    const market = await Promise.race([
      marketOf(game),
      new Promise<never>((_, fail) => setTimeout(() => fail(new Error(t("price.slow"))), 12_000)),
    ]);
    const priced = priceOf(item, market.prices, market.named);
    result = { at: Date.now(), item, priced, divine: market.divine, unit, tradeUrl: await searchOf(game, item), realm: market.realm.id };
  } catch (e) {
    result = { at: Date.now(), item, priced: null, divine: 0, unit, tradeUrl: null, realm: "", error: e instanceof Error ? e.message : String(e) };
  }
  checked.update((list) => [result, ...list].slice(0, 30));
  lastShown.set(result);
  return result;
}

/** The item checked last, for the price window; null once it is closed. */
export const lastShown = signal<Checked | null>(null);

/** The hotkey's press: the game's copy of the item under the pointer, then its price. */
async function onHotkey() {
  const before = await Clipboard.readText().catch(() => "");
  if (!Pob.priceCopy()) return;
  // the game answers in a frame or two
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 40));
    const now = await Clipboard.readText().catch(() => "");
    if (now && now !== before) {
      lastClip = now;
      await check(now);
      return;
    }
  }
  // copied the same item again: the clipboard did not change
  if (before) await check(before);
}

/** Applies the choices: the hotkey registered or not, the clipboard watched or not. */
async function apply() {
  const s = priceSettings();
  if (registered && (!s.hotkey || registered !== s.shortcut)) {
    GlobalShortcut.unregister(registered);
    registered = null;
  }
  if (s.hotkey && !registered) {
    const ok = await GlobalShortcut.register(s.shortcut, () => void onHotkey()).catch(() => false);
    hotkeyTaken.set(ok);
    if (ok) registered = s.shortcut;
  } else if (!s.hotkey) hotkeyTaken.set(null);
  if (s.watch && !watching) {
    lastClip = await Clipboard.readText().catch(() => "");
    watching = setInterval(async () => {
      const text = await Clipboard.readText().catch(() => "");
      if (!text || text === lastClip) return;
      lastClip = text;
      await check(text);
    }, 500);
  } else if (!s.watch && watching) {
    clearInterval(watching);
    watching = null;
  }
}

let started = false;

/** Reads the choices and applies them, once (the app's start). */
export async function startPriceCheck() {
  if (started) return;
  started = true;
  try {
    const kept = await Storage.getItem(KEY);
    if (kept) priceSettings.set({ ...DEFAULTS, ...(JSON.parse(kept) as Partial<PriceCheckSettings>) });
  } catch {
    // the defaults
  }
  await apply();
}

export function changePriceSettings(change: Partial<PriceCheckSettings>) {
  priceSettings.set({ ...priceSettings(), ...change });
  void Storage.setItem(KEY, JSON.stringify(priceSettings())).catch(() => {});
  void apply();
}
