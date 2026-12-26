// The price check (poenavi's ぽえとれ, Awakened PoE Trade's way): an item copied in the game priced by the live listings
// of the trade site of the realm chosen in the title bar (the official site, Kakao's, Garena's, Tencent's, as the
// Market tab's realm), in the league chosen beside it (the current one, or one locked to). A hotkey (Ctrl+D by default, wherever the keyboard is) copies the item under the pointer for
// the player (`Pob.priceCopy`: the game's own advanced copy, Ctrl+Alt+C) and prices what the clipboard then holds; or,
// the clipboard watched, every item the player copies is. An item is searched with filters made from it (its name,
// base or category, its rarity and states, its numbers, its mods as the site's stats and their pseudo totals, ticked
// as the player chose), which the player sets before Search (an item with mods) or changes and searches again (one
// priced by its name, searched as it opens); a currency or a card is priced by the site's bulk exchange. An item of the
// official client's Traditional Chinese is searched on the official site by its names in English (the dictionary's)
// and its mods' stats, and shown as it was copied. What the site
// answers is kept as it came (its listings, its offers), shown as Awakened PoE Trade shows them. Tencent's site has no
// bulk exchange: a currency is searched there as an item. Kept for the next runs: the choices (the currency prices
// are asked in, the listings' status, the mods ticked, the rolls' spread among them); for this run: the item checked
// last.
import { Clipboard, signal, Storage } from "nsh";
import { GlobalShortcut } from "nsh/desktop";
import { Pob } from "pobt/native";
import { appGame } from "../app-settings";
import { t } from "../market/data/i18n";
import { isTencent, leagueList, loadLeague, loadMarketRealm, type Realm } from "../editor/market-realm";
import { build, type Game, pob, service } from "../editor/session";
import { type Clip, copiedSince } from "./core/clipboard";
import { type CopiedItem, parseItem, SITE_WORDS, searchedNames, siteNamed } from "./core/item";
import type { Listing, Offer } from "./core/listing";
import { bulkCurrencies, defaultFilters, hasBulkExchange, isBulk, openAffixes, type PriceFilters, priceOptions, type PseudoMod, type StartOptions, type Status, searchOf, startMods, staticIdOf, tellsApart } from "./core/price";
import { totalsOf } from "./core/pseudo";
import { type ModFilter, type SiteStat, StatIndex } from "./core/stats";
import { plainCopy, pobText, wearable, wordsAsked, wordsOf } from "./core/worn";

export interface PriceCheckSettings {
  /** The hotkey copies the item under the pointer and prices it. */
  hotkey: boolean;
  /** The hotkey, as a menu item's shortcut is written ("ctrl+d"). */
  shortcut: string;
  /** An item is searched as it opens, by its first filters; else once Search is pressed. */
  auto: boolean;
  /** Every item copied is priced. */
  watch: boolean;
  /** The currency a search asks prices in, for each game: its site's price option ("chaos", "exalted", "divine"…); ""
   * any. Each game's site has its own options: Path of Exile 2's knows no chaos_divine. */
  currency: Partial<Record<Game, string>>;
  /** The currency the bulk exchange's offers show first ("chaos", "divine"…); "" the most offered. */
  bulkHave: string;
  /** The listings a search asks for: instant buyout, of sellers online, any. */
  status: Status;
  /** The mods ticked as an item opens: "auto" (its weighty ones), "none". */
  tick: "auto" | "none";
  /** How far under a roll its least starts, in percent (0: the roll as it is). */
  spread: number;
}

/** An item checked: what it is, the search it was priced by, what the site answered, where to see the search. */
export interface Checked {
  /** When it was copied: the item's key. */
  at: number;
  item: CopiedItem;
  /** Its search's filters; null for one priced by the bulk exchange. */
  filters: PriceFilters | null;
  /** Asked now. */
  busy: boolean;
  /** Its search was sent: an item whose mods are to be chosen first (a rare, a magic item, a gem) is not searched
   * before the player presses Search. */
  asked: boolean;
  /** The search's listings, cheapest first (twenty at most). */
  listings: Listing[];
  /** The bulk exchange's offers. */
  offers: Offer[];
  /** The bulk exchange asked of sellers online only (a search's own filters say it for a search). */
  bulkOnline: boolean;
  /** How many listings or offers the site found. */
  total: number;
  /** The search on the realm's trade site. */
  tradeUrl: string | null;
  realm: string;
  league: string | null;
  error?: string;
}

const KEY = "pricecheck.settings";
const DEFAULTS: PriceCheckSettings = { hotkey: false, shortcut: "ctrl+d", auto: true, watch: false, currency: {}, bulkHave: "", status: "securable", tick: "auto", spread: 10 };

export const priceSettings = signal<PriceCheckSettings>(DEFAULTS);
/** The item checked last, for the page (it stays once the window is closed). */
export const latest = signal<Checked | null>(null);
/** The hotkey is held by the system for POBT (false: another app has it). */
export const hotkeyTaken = signal<boolean | null>(null);
/** The hotkey's copy could not reach the game the last time: it runs as administrator and POBT does not (Tencent's
 * client does), and Windows keeps a program's keys from a program above it. */
export const copyBlocked = signal(false);

/** What an item checked would do for the build open in the editor, worn in the slot it gains the most in
 * (service/pricetry.lua): the changes in percent, and how many of its mods are not counted. */
export interface Worn {
  /** The item's key (`Checked.at`). */
  at: number;
  slot: string;
  label: string;
  dps?: number;
  ehp?: number;
  unread: number;
}
/** That of the item checked last; null while it is not known, or when there is no build of its game it fits. */
export const worn = signal<Worn | null>(null);

let registered: string | null = null;
let watching: ReturnType<typeof setInterval> | null = null;
let lastClip: Clip = { sequence: 0, text: "" };
let copying = false;
let newest = 0;

async function readClip(previous?: Clip): Promise<Clip> {
  const sequence = await Pob.priceClipboardSequence();
  if (sequence && sequence === previous?.sequence) return previous;
  const text = await Clipboard.readText().catch(() => "");
  // Ignore a read straddling two writes. The next poll will see the new copy.
  return { sequence, text: sequence === (await Pob.priceClipboardSequence()) ? text : "" };
}

/** The language a realm's site names items and stats in, as a copied item's `language` says it. */
function siteLanguage(realm: Realm): CopiedItem["language"] {
  if (isTencent(realm)) return "zh-CN";
  if (realm.host.includes("pathofexile.tw")) return "zh-TW";
  if (realm.host.includes("kakaogames")) return "ko";
  return "en";
}

/** The leagues of each realm's site (their ids), once asked: the search's league is one of them. */
export const siteLeagues = signal<Record<string, string[]>>({});

/** The league the title bar chose on a realm's site (the current one, or the one locked to; its leagues asked once a
 * run). A league locked to that has ended is said, not swapped for another. */
async function leagueOf(realm: Realm): Promise<string | null> {
  const list = await leagueList(realm).catch(() => []);
  if (list.length) siteLeagues.update((all) => ({ ...all, [realm.id]: list.map((l) => l.id) }));
  const chosen = await loadLeague(realm);
  if (chosen.missing) throw new Error(chosen.character ? t("price.untradable", { name: chosen.character, league: chosen.missing }) : t("price.leagueGone", { league: chosen.missing }));
  return chosen.league;
}

const indexes = new Map<string, Promise<StatIndex>>();

/** The site's stats of `game` in the words of `language`, read once a run (from the Path of Building install). */
function statsOf(game: "poe1" | "poe2", language: string): Promise<StatIndex> {
  const key = `${game}:${language}`;
  let index = indexes.get(key);
  if (!index) {
    index = Pob.tradeSiteStats(game).then((json) => new StatIndex(JSON.parse(json || "[]") as SiteStat[], language));
    index.catch(() => indexes.delete(key));
    indexes.set(key, index);
  }
  return index;
}

/** A call to the site given up after a while (offline, its site down, a long wait for its limits). */
function inTime<T>(p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<never>((_, fail) => setTimeout(() => fail(new Error(t("price.slow"))), 25_000))]);
}

/** A failure of the site in the player's words. */
function failure(error: string, realm: Realm): string {
  if (error === "needs-login") return t("price.needsLogin");
  if (error === "unsupported") return t("price.unsupported");
  if (error.startsWith("rate-limited")) return t("price.rateLimited", { seconds: error.split(":")[1] || "60" });
  if (/unknown item name/i.test(error) || error === "unknown-name") return t("price.unknownName", { site: realm.host });
  return error.replace(/^network: /, "");
}

/** What `json` from the native side is, or its `error` thrown. */
function answer<T>(json: string): T {
  const v = JSON.parse(json || "{}") as T & { error?: string };
  if (v.error) throw new Error(v.error);
  return v;
}


/** Prices `c` (its filters as they are): its listings, or the bulk exchange's rates. */
async function price(c: Checked): Promise<Checked> {
  const game = appGame();
  const realm = await loadMarketRealm(game);
  const base: Checked = { ...c, realm: realm.id, busy: false, listings: [], offers: [], total: 0, tradeUrl: null, error: undefined };
  // the site names items in its realm's language: an item copied in another is not found by its name, unless it is
  // named in the site's words (`site`, as it was checked), and all its names were
  if ((c.item.site?.language ?? c.item.language) !== siteLanguage(realm)) return { ...base, error: t("price.language") };
  if (c.item.site?.missing.length) return { ...base, error: t("price.untranslated", { names: c.item.site.missing.join(", ") }) };
  try {
    // the realm changed since: the league was another site's
    const league = (realm.id === c.realm ? c.league : null) ?? (await inTime(leagueOf(realm)));
    if (!league) throw new Error(t("price.noLeague"));
    base.league = league;
    if (!c.filters && hasBulkExchange(realm.host)) {
      const statics = answer<{ id: string; text: string }[]>(await inTime(Pob.tradeStatics(realm.id)));
      const want = staticIdOf(c.item.site?.name ?? c.item.name, statics);
      if (want) {
        const status = c.bulkOnline ? "online" : "any";
        const r = answer<{ total: number; offers: Offer[]; url: string }>(
          await inTime(Pob.tradeBulk(JSON.stringify({ realm: realm.id, league, have: bulkCurrencies(game).filter((h) => h !== want), want, status }))),
        );
        return { ...base, offers: r.offers ?? [], total: r.total ?? 0, tradeUrl: r.url };
      }
    }
    // what the exchange does not trade (or a site without one) is searched as an item
    if (!base.filters) base.filters = defaultFilters(c.item, [], startOptions(game));
    const r = answer<{ total: number; listings: Listing[]; url: string }>(
      await inTime(Pob.tradeSearch(JSON.stringify({ realm: realm.id, league, search: searchOf(c.item, base.filters!, game), limit: 20 }))),
    );
    return { ...base, listings: r.listings ?? [], total: r.total ?? 0, tradeUrl: r.url };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    // the site's own answer, for a failure the player's words do not tell apart
    console.error("price check", realm.id, base.league, error, base.filters ? JSON.stringify(searchOf(c.item, base.filters, game)) : "");
    return { ...base, error: failure(error, realm) };
  }
}

/** Puts `c` in place of the check of the same item on the page and in the price window when it shows that item
 * (`open`: opens it with it). */
function show(c: Checked, open = false) {
  if (open || latest()?.at === c.at) latest.set(c);
  if (open || lastShown()?.at === c.at) lastShown.set(c);
}

/** Whether an item is searched as soon as it is checked: what is priced by its name alone (a currency, a card, a
 * unique or an unidentified item without mods to choose). */
const searchedAtOnce = (item: CopiedItem, mods: number) => isBulk(item) || item.rarity === "card" || (!mods && (item.rarity === "unique" || item.unidentified));

/** How the filters of `game`'s items start, as the player chose. */
const startOptions = (game: Game): StartOptions => {
  const s = priceSettings();
  return { currency: s.currency[game] ?? "", status: s.status, tick: s.tick, spread: s.spread, game };
};

/** The mods of an item with their pseudo totals, ticked as the player chose. */
export function modsOf(item: CopiedItem, index: StatIndex, game: Game = appGame()) {
  const mods = index.mods(item.body);
  const totals: PseudoMod[] = totalsOf(mods, item.rarity === "unique").flatMap((t) => {
    const stat = index.statOf(t.pseudo, "pseudo");
    return stat ? [{ id: stat.id, key: t.key, stat: t.pseudo, value: t.value, from: t.from }] : [];
  });
  const open = openAffixes(item);
  const free = open
    ? (["prefix", "suffix"] as const).flatMap((affix): ModFilter[] => {
        const stat = open[affix] ? index.statBy(`pseudo.pseudo_number_of_empty_${affix}_mods`) : undefined;
        const n = open[affix];
        return stat ? [{ id: stat.id, text: stat.text.replace("#", String(n)), type: "pseudo", stat: stat.text, key: affix === "prefix" ? "openPrefix" : "openSuffix", value: n, min: n, max: null, on: false }] : [];
      })
    : [];
  return [...startMods(item, mods, totals, startOptions(game)), ...free];
}

/** `item` with its names in the words of a site in `language` when its client's are not those and the dictionary
 * puts them in them (`SITE_WORDS`: the official client's Traditional Chinese on the official site); else as it is. */
async function namedFor(item: CopiedItem, language: CopiedItem["language"]): Promise<CopiedItem> {
  const words = SITE_WORDS[item.language];
  if (item.language === language || words?.site !== language) return item;
  const names = searchedNames(item);
  const found = names.length ? await Pob.tradeEnglishNames(words.trs, JSON.stringify(names)).catch(() => "[]") : "[]";
  return siteNamed(item, language, JSON.parse(found || "[]") as (string | null)[]);
}

/** Tries item `at` (`text`, `item`) on the build open, when it is of `game`: beside its price, which does not wait for
 * it; nothing is said when it cannot be told. */
async function tryOn(at: number, text: string, item: CopiedItem, game: Game): Promise<void> {
  worn.set(null);
  const open = () => build.open() && build.loading() === null && service.game() === game && service.state() === "ready";
  const language = wordsOf(item, game);
  if (!open() || !wearable(item) || language === null) return;
  try {
    let copy: { text: string; unread: number } | null = { text: plainCopy(text), unread: 0 };
    if (language) {
      const asked = wordsAsked(text, item);
      const said = JSON.parse(await Pob.itemEnglish(game, language, JSON.stringify(asked))) as (string | null)[];
      const words = new Map(asked.map((w, i) => [w, said[i]]));
      copy = pobText(text, item, (w) => words.get(w));
    }
    if (!copy || at !== newest || !open()) return;
    const r = await pob<Omit<Worn, "at"> | { slot?: undefined }>("pricetry.worn", { text: copy.text });
    if (r.slot && at === newest && (r.dps !== undefined || r.ehp !== undefined)) worn.set({ ...r, at, unread: r.unread + copy.unread });
  } catch (e) {
    console.warn(`price check: not tried on the build: ${String((e as Error).message ?? e)}`);
  }
}

/** Prices `text` when it is an item copied; null when it is not one. */
export async function check(text: string): Promise<Checked | null> {
  const copied = parseItem(text);
  if (!copied) return null;
  const at = Math.max(Date.now(), newest + 1);
  newest = at;
  const game = appGame();
  void tryOn(at, text, copied, game);
  const realm = await loadMarketRealm(game);
  const item = await namedFor(copied, siteLanguage(realm));
  const c: Checked = { at, item, filters: null, busy: true, asked: true, listings: [], offers: [], bulkOnline: true, total: 0, tradeUrl: null, realm: realm.id, league: null };
  if (!isBulk(item)) {
    const index = await statsOf(game, item.language).catch(() => new StatIndex([], item.language));
    c.filters = defaultFilters(item, modsOf(item, index, game), startOptions(game));
  }
  if (at !== newest) return c;
  notice.set(null);
  // the first search: at once for what is priced by its name; an item with mods to choose waits for Search
  const auto = priceSettings().auto && !!c.filters && tellsApart(c.filters);
  if (!auto && !searchedAtOnce(item, c.filters?.mods.length ?? 0)) {
    // Let the player see the item while the league list loads.
    show({ ...c, asked: false }, true);
    // its league, to choose another before Search
    const league = await inTime(leagueOf(realm)).catch(() => null);
    const waiting = { ...c, league, busy: false, asked: false };
    show(waiting);
    return waiting;
  }
  show(c, true);
  const done = await ask(c);
  return done;
}

/** The searches asked of the item checked last: only the last one's answer is shown. */
let asks = 0;

/** Prices `c` and shows the answer, unless the player searched again meanwhile. */
async function ask(c: Checked): Promise<Checked> {
  const mine = ++asks;
  const done = await price(c);
  if (mine === asks) show(done);
  return done;
}

/** Item `at` as it was checked last. */
const checkOf = (at: number) => (latest()?.at === at ? latest() : lastShown()?.at === at ? lastShown() : null);

/** Searches item `at` with the filters the player set, in `league` (its own when not given); the currency asked in
 * and the listings' status are kept for the next items. */
export async function searchAgain(at: number, filters: PriceFilters, league?: string | null): Promise<void> {
  const c = checkOf(at);
  if (!c) return;
  const s = priceSettings();
  const game = appGame();
  if (filters.currency !== (s.currency[game] ?? "") || filters.status !== s.status) changePriceSettings({ currency: { ...s.currency, [game]: filters.currency }, status: filters.status });
  const asked: Checked = { ...c, filters, league: league ?? c.league, busy: true, asked: true };
  show(asked);
  await ask(asked);
}

/** Asks the bulk exchange again for item `at`: of sellers online only, or of any (`online`); as it was, after a
 * failure. */
export async function exchangeAgain(at: number, online: boolean, league?: string | null): Promise<void> {
  const c = checkOf(at);
  if (!c) return;
  const asked: Checked = { ...c, bulkOnline: online, league: league ?? c.league, busy: true };
  show(asked);
  await ask(asked);
}

/** The item checked last, for the price window; null once it is closed. */
export const lastShown = signal<Checked | null>(null);
/** What the price window says in place of an item: why the hotkey could not copy one. */
export const notice = signal<string | null>(null);

/** The hotkey's press: the game's copy of the item under the pointer, then its price. */
async function onHotkey() {
  if (copying) return;
  copying = true;
  let result: Clip | string | null;
  try {
    result = await copyUnderPointer();
  } finally {
    copying = false;
  }
  if (!result) return;
  if (typeof result === "string") {
    newest++;
    lastShown.set(null);
    notice.set(result);
    return;
  }
  lastClip = result;
  await check(result.text);
}

/** The item copied; else why not, to say; null when the keys could not be sent, which the player can do nothing about. */
async function copyUnderPointer(): Promise<Clip | string | null> {
  // pressed in the price window: the item is in the game's
  if (Pob.priceFront() === "pobt") {
    if (!Pob.priceToGame()) return null;
    await new Promise((r) => setTimeout(r, 60));
  }
  const before = await readClip();
  const why = Pob.priceCopy();
  copyBlocked.set(why === "elevated");
  if (why) return why === "elevated" ? t("price.elevated") : null;
  // the game answers in a frame or two
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 40));
    const now = await readClip(before);
    if (copiedSince(before, now) && parseItem(now.text)) return now;
  }
  return t("price.noItem");
}

/** Follows the window in front while the hotkey is on. */
let following: ReturnType<typeof setInterval> | null = null;
let holding = false;

/** Holds the hotkey while the game is in front (or the price window, clicked in), and gives it back to the other
 * programs when it is not. */
async function holdHotkey() {
  if (holding) return;
  holding = true;
  try {
    const s = priceSettings();
    const front = s.hotkey ? Pob.priceFront() : "";
    const wanted = s.hotkey && (front === "game" || (front === "pobt" && !!lastShown())) ? s.shortcut : null;
    if (registered && registered !== wanted) {
      GlobalShortcut.unregister(registered);
      registered = null;
    }
    if (wanted && !registered && refused !== wanted) {
      const ok = await GlobalShortcut.register(wanted, () => void onHotkey()).catch(() => false);
      hotkeyTaken.set(ok);
      if (ok) registered = wanted;
      // another program has it: tried again once the game comes back to the front
      else refused = wanted;
      if (front === "game") prepare();
    } else if (!wanted) refused = null;
  } finally {
    holding = false;
  }
}
let refused: string | null = null;

/** Reads what the first check needs while the player is still playing: the site's stats and its league. */
let prepared = "";
function prepare() {
  const game = appGame();
  void loadMarketRealm(game).then((realm) => {
    if (prepared === realm.id) return;
    prepared = realm.id;
    void statsOf(game, siteLanguage(realm)).catch(() => {});
    void leagueOf(realm).catch(() => {});
  });
}

/** Applies the choices: the hotkey followed or not, the clipboard watched or not. */
async function apply() {
  const s = priceSettings();
  await holdHotkey();
  if (s.hotkey && !following) following = setInterval(() => void holdHotkey(), 200);
  else if (!s.hotkey && following) {
    clearInterval(following);
    following = null;
    hotkeyTaken.set(null);
  }
  if (s.watch && !watching) {
    const initial = await readClip();
    if (!priceSettings().watch || watching) return;
    lastClip = initial;
    const timer = setInterval(async () => {
      if (copying) return;
      const clip = await readClip(lastClip);
      if (copying || watching !== timer || !copiedSince(lastClip, clip)) return;
      lastClip = clip;
      await check(clip.text);
    }, 250);
    watching = timer;
  } else if (!s.watch && watching) {
    clearInterval(watching);
    watching = null;
  }
}

let started = false;

/** The currencies kept, by game: before there was one for each game, one served both, which is each game's whose
 * site has that option. */
function currencyOf(kept: PriceCheckSettings["currency"] | string | undefined): PriceCheckSettings["currency"] {
  if (typeof kept !== "string") return kept ?? {};
  return Object.fromEntries((["poe1", "poe2"] as const).filter((g) => priceOptions(g).includes(kept)).map((g) => [g, kept]));
}

/** Reads the choices and applies them, once (the app's start). */
export async function startPriceCheck() {
  if (started) return;
  started = true;
  try {
    const kept = await Storage.getItem(KEY);
    if (kept) {
      const read = JSON.parse(kept) as Partial<Omit<PriceCheckSettings, "currency">> & { currency?: PriceCheckSettings["currency"] | string };
      priceSettings.set({ ...DEFAULTS, ...read, currency: currencyOf(read.currency) });
    }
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
