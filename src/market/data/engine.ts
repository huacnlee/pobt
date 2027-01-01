// The market, made on this device: poe.ninja's pages fetched while the app is in use, at most once an hour, and
// everything the app shows computed from them with the code in core/ (ninja.ts parses, market.ts
// makes the rows, opportunities and cycles, views.ts the overview). What it computed is kept
// in the app's data folder (store.ts), so a start shows the last market at once and only fetches when it is older
// than an hour; each day's prices go to the local history (history.ts). poe.ninja's answers are kept too, as they came
// (cache.ts): an update asks for each page conditionally, and when none changed it computes nothing; offline, what
// was kept stays on screen with its age.
//
// An update: the league (1 request), the 20 overview pages one after another, then the details pages of the exchange
// items worth a closer look (`wantTrades`, about 25), the days of trades the opportunities are made from. The work
// between pages is split into chunks with a turn of the event loop between them, so the window stays responsive; the
// progress (`progress()`) says how far it is.
//
// The markets (source.ts): that of the game and realm chosen, each kept in its own folders. The update above is Path
// of Exile 1's on poe.ninja. Path of Exile 2's on poe.ninja is its league and its pages (`fetchOther`); Tencent's,
// poecurrency.top's prices (its season and its summary), with what they lack taken from the official realm's
// poe.ninja (`borrow`). Neither has days of trades: no opportunities.
import { effect, lifecycle, signal, Storage } from "nsh";
import { later } from "../../ui/later";
import {
  type History,
  type MarketView,
  type Opportunity,
  type Row,
  cycleOpportunity,
  cycles,
  dips,
  forecast,
  priceId,
  sparkPrices,
  toRow,
  wantTrades,
  zones,
} from "../core/market";
import { fetchTrades, parsePage, type Source, sources, toSnapshot } from "../core/ninja";
import { borrow, type CurrencySummary, POE2_EXCHANGE, POE2_UNIQUES, type Poe2Exchange, type Poe2Stash, poe2Divine, poe2Prices, tencentPrices } from "../core/sources";
import type { Kind, Price, Snapshot, TradeDay, Trades } from "../core/types";
import { KINDS, type RowsFile, type Summary, rowsFor, summarize } from "../core/views";
import { historyBefore, leagues, pointsOf, recordDay, setHistoryRoot } from "./history";
import { currentSource, loadSource, type MarketSource, sourceOf } from "./source";
import { setUnit } from "../ui/format";
import { clearArt } from "./art";
import { CACHE, FRESH_MINUTES, getPage, type Page } from "./cache";
import { errorText, isOffline, NinjaError } from "./ninja";
import { dataFolder, pathOf, readJson, removeAll, sizeOf, writeJson } from "./store";
import type { ItemDetail, OpportunitiesFile } from "./types";

/** The market is fetched at most once in this many minutes, and only while the app runs. */
export const REFRESH_MINUTES = 60;
/** After a failed update, the next may start this soon (doubling with each failure, up to the hour). */
const RETRY_MINUTES = 2;
/** When the last fetch started: in Storage, not with the data, so clearing the data does not reset the limit. */
const LAST_FETCH = "market.lastFetch";

const INDEX = "https://poe.ninja/poe1/api/data/index-state";
const POE2_INDEX = "https://poe.ninja/poe2/api/data/index-state";
const POECURRENCY = "https://poecurrency.top/api";

/** The market shown, and where its files are. */
let src: MarketSource = sourceOf("poe1", false);
const file = (name: string) => `${src.folder}/${name}`;
/** Each market has its own hour: switching does not fetch a market fetched within it. */
const lastFetchKey = () => (src.key === "poe1" ? LAST_FETCH : `${LAST_FETCH}.${src.key}`);

export interface Meta {
  league: string;
  /** When the prices were taken (ISO). */
  at: string;
  divine: number;
  /** When poe.ninja was last asked and answered (ISO): the prices may be older when nothing changed since. */
  checkedAt?: string;
  /** The details pages the market was made from, asked again to tell whether anything changed. */
  details?: string[];
  /** How the market was made (`MADE`): one made otherwise is made again, though its pages did not change. */
  made?: number;
}

/** How the market is made: raised when what it is made of changes (its pictures, its names, its numbers), so a market
 * kept is made again at the next update though its pages did not change. 1: pictures from poe.ninja's own host and,
 * for Tencent's, the official realm's. */
const MADE = 1;

/** When the market shown was last known to be current: the last check, else when its prices were taken. */
export const checkedAt = (m: Meta) => m.checkedAt ?? m.at;

export type Phase = "fetching" | "computing";
export interface Progress {
  phase: Phase;
  done: number;
  total: number;
}

const meta = signal<Meta | null>(null);
const updating = signal(false);
const progress = signal<Progress | null>(null);
const failure = signal<string | null>(null);
/** Whether the last update failed for want of a network (the market kept is shown as offline). */
const offline = signal(false);
/** Moves each time new data is in: what pages read to show it. */
const version = signal(1);
const lastFetch = signal<number | null>(null);

let failures = 0;
let lastFailure = 0;
let lastError: Error | null = null;
let running: Promise<void> | null = null;
let started: Promise<void> | null = null;
const listeners = new Set<(meta: Meta) => void>();

// What was read or computed, kept while the app runs.
let memory: {
  summary?: Summary;
  opportunities?: OpportunitiesFile;
  rows: Map<Kind, RowsFile>;
  trades?: Record<string, TradeDay[]>;
} = { rows: new Map() };

export const engine = {
  meta: () => meta(),
  updating: () => updating(),
  progress: () => progress(),
  /** The last update's error, while there is one. */
  failure: () => failure(),
  offline: () => offline(),
  version: () => version(),
  lastFetch: () => lastFetch(),
};

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** Rows made or lines read between two turns of the event loop. */
const CHUNK = 2000;

/**
 * When the next update may fetch, in ms since the epoch. An hour after the last fetch; sooner after a failure (that
 * hour's market never came), and at once when there is no market at all (the first start, or after clearing it) or the
 * market kept was made otherwise (`MADE`: it is made again, mostly from the pages kept). After a failure, those wait
 * as a missing market does.
 */
export function nextUpdateAt(): number {
  const last = lastFetch();
  // a market made by an older POBT is due at once; none at all (cleared) waits for the hour as usual
  const current = !meta() || meta()!.made === MADE;
  const byLimit = last === null || !current ? 0 : last + REFRESH_MINUTES * 60_000;
  if (!failures) return byLimit;
  const backoff = lastFailure + Math.min(REFRESH_MINUTES, RETRY_MINUTES * 2 ** (failures - 1)) * 60_000;
  return current ? Math.min(byLimit, backoff) : backoff;
}

export const mayUpdate = () => Date.now() >= nextUpdateAt();

/** Calls `fn` after each update that computed new data. */
export function onComputed(fn: (meta: Meta) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Loads what was kept, then updates when it is due; again whenever the app comes back to the front. */
export function startEngine(): Promise<void> {
  if (started) return started;
  started = (async () => {
    // What the app kept when it signed in to a server: no longer used.
    for (const key of ["market.token", "market.server"]) await Storage.removeItem(key).catch(() => {});
    await use(await loadSource());
  })();
  started.then(() => {
    // Coming back to the front is using the app: an update is due if the hour has passed. Made once, outside any
    // component, so it lives as long as the app; it follows only `lifecycle`.
    effect(() => {
      if (lifecycle() === "active") later(() => ensureFresh());
    });
    // The market shown follows the game and the realm chosen.
    effect(() => {
      const next = currentSource();
      later(() => switchMarket(next));
    });
  });
  return started;
}

/** Makes `next` the market shown: its files, its days, its unit, what it kept. */
async function use(next: MarketSource): Promise<void> {
  src = next;
  setHistoryRoot(next.history);
  setUnit(next.unit);
  memory = { rows: new Map() };
  failures = 0;
  lastError = null;
  failure.set(null);
  offline.set(false);
  const stored = await Storage.getItem(lastFetchKey()).catch(() => null);
  lastFetch.set(stored ? Number(stored) : null);
  meta.set(await readJson<Meta>(file("meta.json")));
  version.update((v) => v + 1);
}

let switching: Promise<void> = Promise.resolve();

/** Shows market `next` once the update running ends: the one it kept at once, a new one when it is due. */
export function switchMarket(next: MarketSource): Promise<void> {
  switching = switching.then(async () => {
    if (next.key === src.key) return;
    await running?.catch(() => {});
    await use(next);
    void ensureFresh();
  });
  return switching;
}

/** The market shown. */
export const marketSource = () => src;

/** Starts an update when one is due (none running, the hour passed); resolves when it ends. */
export function ensureFresh(): Promise<void> {
  if (running) return running;
  if (!mayUpdate()) return Promise.resolve();
  return update();
}

/**
 * The Refresh button. Within the hour it fetches nothing ("fresh": the market is as new as poe.ninja's hourly pages
 * would make it); after a failure it tries again at once, since the hour's market never came.
 */
export async function updateNow(): Promise<"updated" | "fresh" | "failed"> {
  await started;
  if (!running) {
    if (!failures && !mayUpdate()) return "fresh";
    update();
  }
  await running;
  return failure() ? "failed" : "updated";
}

/** Resolves once there is a market to show: the one kept, or the first update's; throws when that failed. */
export async function ready(): Promise<Meta> {
  await started;
  if (!meta()) await (running ?? ensureFresh());
  const m = meta();
  if (!m) throw lastError ?? new Error("No market yet");
  return m;
}

function update(): Promise<void> {
  running = run().finally(() => {
    running = null;
    updating.set(false);
    progress.set(null);
  });
  return running;
}

async function run(): Promise<void> {
  updating.set(true);
  failure.set(null);
  offline.set(false);
  const now = Date.now();
  lastFetch.set(now);
  await Storage.setItem(lastFetchKey(), String(now)).catch(() => {});
  try {
    await fetchAndCompute(false);
    failures = 0;
    lastError = null;
  } catch (e) {
    // Offline with no market made yet: make it from the pages kept, if they are all here.
    if (isOffline(e) && !meta()) await fetchAndCompute(true).catch(() => {});
    failures++;
    lastFailure = Date.now();
    lastError = e as Error;
    offline.set(isOffline(e));
    failure.set(errorText(e));
    console.error("update", (e as Error).message);
  }
}

/** Each page's prices, kept while the app runs by when its text last changed: an unchanged page is not read again. */
const parsedPages = new Map<string, { changedAt: number; prices: ReturnType<typeof parsePage> }>();

async function pricesOf(source: Source, page: Page): Promise<ReturnType<typeof parsePage>> {
  const hit = parsedPages.get(page.url);
  if (hit && hit.changedAt === page.head.changedAt) return hit.prices;
  const body = await page.json();
  await tick();
  let prices: ReturnType<typeof parsePage> = [];
  // A trade-site page is thousands of lines (the bases', 18 000): read a chunk of them at a time.
  const lines = source.market === "stash" ? ((body as { lines?: unknown[] }).lines ?? []) : null;
  if (!lines) prices = parsePage(source, body);
  else
    for (let i = 0; i < lines.length; i += CHUNK) {
      prices.push(...parsePage(source, { lines: lines.slice(i, i + CHUNK) }));
      await tick();
    }
  parsedPages.set(page.url, { changedAt: page.head.changedAt, prices });
  return prices;
}

/**
 * One update: every page from the cache or poe.ninja (`offline`: from the cache only), then, unless none changed since
 * the market kept was made, the market computed again and kept.
 */
async function fetchAndCompute(offlineOnly: boolean): Promise<void> {
  if (src.key !== "poe1") return fetchOther(offlineOnly);
  const started = Date.now();
  let asked = 0;
  // The details pages are counted as the most `wantTrades` picks, and the total made exact once known.
  progress.set({ phase: "fetching", done: 0, total: 1 + sources("").length + 25 });
  const get = async (url: string) => {
    const page = await getPage(url, { freshMs: FRESH_MINUTES * 60_000, offline: offlineOnly });
    if (page.asked) asked++;
    progress.update((p) => p && { ...p, done: p.done + 1 });
    return page;
  };
  const index = await get(INDEX);
  const league = leagueOf(await index.json());
  const pages: [Source, Page][] = [];
  for (const source of sources(league)) pages.push([source, await get(source.url)]);
  const before = meta();
  if (!offlineOnly && before?.league === league && before.made === MADE && before.details && !index.changed && !pages.some(([, p]) => p.changed)) {
    progress.update((p) => p && { ...p, total: p.done + before.details!.length });
    let changed = false;
    for (const url of before.details) if ((await get(url)).changed) changed = true;
    if (!changed) {
      const next: Meta = { ...before, checkedAt: new Date().toISOString() };
      await writeJson(file("meta.json"), next);
      meta.set(next);
      console.info(`update: nothing changed (${asked} pages asked) in ${Date.now() - started} ms`);
      return;
    }
  }
  const prices = [];
  for (const [source, page] of pages) prices.push(...(await pricesOf(source, page)));
  // Offline, the prices are as old as the oldest page kept.
  const at = offlineOnly ? Math.min(...pages.map(([, p]) => p.head.fetchedAt)) : Date.now();
  const snapshot = toSnapshot(league, new Date(at).toISOString(), prices);
  const wanted = wantTrades(snapshot);
  progress.update((p) => p && { ...p, total: p.done + (wanted.length ? wanted.length + 1 : 0) });
  const details: string[] = [];
  const trades = await fetchTrades(league, wanted, async (url) => {
    details.push(url);
    return (await get(url)).json();
  });
  await compute(snapshot, trades, details, started, asked);
}

/** The market of a snapshot (and the days of trades of its exchange items, when there are), kept and shown. */
async function compute(snapshot: Snapshot, trades: Map<string, Trades>, details: string[], started: number, asked: number): Promise<void> {
  const fetched = Date.now();
  progress.set({ phase: "computing", done: 0, total: 1 });
  await tick();
  const history = await historyBefore(snapshot.league, snapshot.at.slice(0, 10));
  const previous = await swapHour(snapshot);
  const view = await buildView(snapshot, history, previous, trades);
  const next: Meta = { league: snapshot.league, at: snapshot.at, divine: snapshot.divine, checkedAt: snapshot.at, details, made: MADE };
  await save(view, snapshot, trades, next);
  await recordDay(snapshot).catch((e) => console.error("history", (e as Error).message));
  meta.set(next);
  version.update((v) => v + 1);
  for (const fn of listeners) fn(next);
  console.info(
    `update ${src.key}: ${snapshot.prices.length} prices, ${trades.size} with days of trades, ${asked} pages asked; fetched in ${fetched - started} ms, computed in ${Date.now() - fetched} ms`,
  );
}

/** The pages of a source, as an update asks for them (with its progress, from the cache only offline) or as anything
 * else does (`pricesOf`). */
type Getter = (url: string) => Promise<Page>;

/**
 * The prices of a market other than Path of Exile 1's on poe.ninja with its trades, through `get`: Path of Exile 1's
 * on poe.ninja without its bases, Path of Exile 2's, or Tencent's of either game on poecurrency.top with what they lack
 * from the official realm's poe.ninja. `at`: when Tencent's were read; for poe.ninja's, none (now).
 */
async function collect(source: MarketSource, get: Getter): Promise<{ league: string; prices: Price[]; at?: string }> {
  const poe2 = source.game === "poe2";
  // A page poe.ninja has not (a kind of item gone from the league) is left out.
  const maybe = (url: string) =>
    get(url).catch((e) => {
      if (e instanceof NinjaError && e.status === 404) return null;
      throw e;
    });
  // The official realm's poe.ninja of this game: its league, prices and divine.
  const ninja = async (): Promise<{ league: string; prices: Price[]; divine: number }> => {
    if (!poe2) {
      const league = leagueOf(await (await get(INDEX)).json());
      const prices: Price[] = [];
      for (const s of sources(league).filter((x) => x.kind !== "base")) prices.push(...(await pricesOf(s, await get(s.url))));
      return { league, prices, divine: prices.find((p) => p.name === "Divine Orb")?.chaos ?? 0 };
    }
    const league = leagueOf(await (await get(POE2_INDEX)).json());
    const q = (type: string) => `league=${encodeURIComponent(league)}&type=${type}`;
    const exchange: { type: string; page: Poe2Exchange }[] = [];
    for (const type of POE2_EXCHANGE) {
      const page = await maybe(`https://poe.ninja/poe2/api/economy/exchange/current/overview?${q(type)}`);
      if (page) exchange.push({ type, page: (await page.json()) as Poe2Exchange });
    }
    const stash: { type: string; page: Poe2Stash }[] = [];
    for (const type of POE2_UNIQUES) {
      const page = await maybe(`https://poe.ninja/poe2/api/economy/stash/current/item/overview?${q(type)}`);
      if (page) stash.push({ type, page: (await page.json()) as Poe2Stash });
    }
    return { league, prices: poe2Prices(exchange, stash), divine: poe2Divine(exchange.map((e) => e.page)) };
  };
  if (!source.tencent) return ninja();
  const seasons = (await (await get(`${POECURRENCY}/season_list`)).json()) as Record<string, string[]>;
  const league = (seasons[source.game]?.[0] ?? "").replace(/_/g, " ") || "—";
  const own = tencentPrices(source.game, (await (await get(`${POECURRENCY}/summary?version=${poe2 ? 2 : 1}`)).json()) as CurrencySummary);
  const ownDivine = own.prices.find((p) => p.name === "Divine Orb")?.chaos ?? 0;
  // What Tencent's market lacks (its uniques, most of all), from the official realm's: a market of prices only
  const other = await ninja().catch((e) => (console.error("borrow", (e as Error).message), null));
  return { league, prices: other ? borrow(own.prices, ownDivine, other.prices, other.divine) : own.prices, at: own.at };
}

/** The prices of any market, whichever the market shows (the price patch's of a client): its pages from the cache
 * while they are fresh, else asked for. */
export async function marketPricesOf(source: MarketSource): Promise<{ league: string; prices: Price[]; at: string }> {
  const r = await collect(source, (url) => getPage(url, { freshMs: FRESH_MINUTES * 60_000 }));
  return { ...r, at: r.at ?? new Date().toISOString() };
}

/**
 * An update of a market other than Path of Exile 1's on poe.ninja (`offline`: from the cache only): its prices
 * (`collect`), and nothing computed when no page changed since the market kept.
 */
async function fetchOther(offlineOnly: boolean): Promise<void> {
  const started = Date.now();
  let asked = 0;
  const poe2 = src.game === "poe2";
  const ninjaPages = 1 + (poe2 ? POE2_EXCHANGE.length + POE2_UNIQUES.length : sources("").filter((s) => s.kind !== "base").length);
  progress.set({ phase: "fetching", done: 0, total: ninjaPages + (src.tencent ? 2 : 0) });
  const pages: Page[] = [];
  const get = async (url: string) => {
    const page = await getPage(url, { freshMs: FRESH_MINUTES * 60_000, offline: offlineOnly });
    if (page.asked) asked++;
    progress.update((p) => p && { ...p, done: p.done + 1 });
    pages.push(page);
    return page;
  };
  const { league, prices, at: read } = await collect(src, get);
  const at = read ?? new Date(offlineOnly ? Math.min(...pages.map((p) => p.head.fetchedAt)) : Date.now()).toISOString();
  const before = meta();
  // A failed refresh may already have cached new prices. Those pages come
  // back with changed=false on retry, but are newer than the saved market.
  const lastCheck = before ? Date.parse(checkedAt(before)) : 0;
  if (!offlineOnly && before?.league === league && before.made === MADE && !pages.some((p) => p.changed || p.head.changedAt > lastCheck)) {
    const next: Meta = { ...before, checkedAt: new Date().toISOString() };
    await writeJson(file("meta.json"), next);
    meta.set(next);
    console.info(`update ${src.key}: nothing changed (${asked} pages asked) in ${Date.now() - started} ms`);
    return;
  }
  await compute(toSnapshot(league, at, prices), new Map(), [], started, asked);
}

/** The challenge league: the first that is neither Standard nor Hardcore, nor a hardcore one (core/ninja.ts). */
function leagueOf(state: unknown): string {
  const leagues = (state as { economyLeagues: { name: string }[] }).economyLeagues;
  return leagues.find((l) => !/^(Standard|Hardcore)$|Hardcore|^HC /i.test(l.name))?.name ?? "Standard";
}

/**
 * core/market.ts `buildView`, a chunk of rows at a time: the same rows, opportunities and cycles, with a turn of
 * the event loop every 2000 rows (the 18 000 bases are most of them).
 */
async function buildView(
  snapshot: Snapshot,
  history: Map<string, History>,
  previous: Map<string, number>,
  trades: Map<string, Trades>,
): Promise<MarketView> {
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const price of snapshot.prices) {
    const id = priceId(price);
    if (seen.has(id)) continue;
    seen.add(id);
    rows.push(toRow(price, snapshot.divine, history.get(id), previous.get(id)));
    if (rows.length % CHUNK === 0) await tick();
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const found = cycles(rows, trades, snapshot.divine);
  const opportunities: Opportunity[] = [...found.slice(0, 20).map((c) => cycleOpportunity(c, byId, snapshot.divine)), ...dips(rows, trades, snapshot.divine)]
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 100);
  return { league: snapshot.league, at: snapshot.at, divine: snapshot.divine, rows, opportunities, cycles: found.slice(0, 50) };
}

interface HourFile {
  at: string;
  prices: Record<string, number>;
}

/** The exchange's prices of the last update, when it was at most two hours ago (the hour's change), and keeps these. */
async function swapHour(snapshot: Snapshot): Promise<Map<string, number>> {
  const stored = await readJson<HourFile>(file("hour.json"));
  const prices: Record<string, number> = {};
  for (const p of snapshot.prices) if (p.kind === "currency" || p.kind === "card") prices[priceId(p)] = p.chaos;
  await writeJson(file("hour.json"), { at: snapshot.at, prices } satisfies HourFile);
  const fresh = stored && Date.parse(snapshot.at) - Date.parse(stored.at) <= 2 * 3_600_000;
  return new Map(fresh ? Object.entries(stored.prices) : []);
}

async function save(view: MarketView, snapshot: Snapshot, trades: Map<string, Trades>, meta: Meta) {
  const head = { league: view.league, at: view.at, divine: view.divine };
  const next: typeof memory = {
    summary: summarize(view),
    opportunities: { ...head, opportunities: view.opportunities, cycles: view.cycles },
    rows: new Map(KINDS.map((kind): [Kind, RowsFile] => [kind, { ...head, kind, rows: rowsFor(view, kind) }])),
    trades: Object.fromEntries([...trades].map(([id, t]) => [id, t.days])),
  };
  await writeJson(file("summary.json"), next.summary);
  await writeJson(file("opportunities.json"), next.opportunities);
  for (const [kind, rowsFile] of next.rows) await writeJson(file(`rows-${kind}.json`), rowsFile);
  await writeJson(file("trades.json"), next.trades);
  await writeJson(file("meta.json"), meta);
  memory = next;
}

/** What the market shown keeps of `name`: in memory, else read from its file. The file is the market's once it is
 * known (after `ready`, never the one shown at the start), and a read the market changed during is done again for the
 * new one: one market's numbers are never kept as another's. */
async function kept<T>(read: () => T | undefined, name: string, keep: (value: T) => void): Promise<T> {
  await ready();
  for (;;) {
    const shown = memory;
    const hit = read();
    if (hit !== undefined) return hit;
    const value = await readJson<T>(file(name));
    if (memory !== shown) continue;
    if (value === null) throw new Error(`${file(name)} is missing: update again`);
    keep(value);
    return value;
  }
}

export const summary = () => kept(() => memory.summary, "summary.json", (v: Summary) => (memory.summary = v));

export const opportunities = () =>
  kept(() => memory.opportunities, "opportunities.json", (v: OpportunitiesFile) => (memory.opportunities = v));

export const rows = (kind: Kind) => kept(() => memory.rows.get(kind), `rows-${kind}.json`, (v: RowsFile) => memory.rows.set(kind, v));

const trades = () => kept(() => memory.trades, "trades.json", (v: Record<string, TradeDay[]>) => (memory.trades = v));

/** The kind a row id is of, from its poe.ninja page. */
const KIND_OF = new Map(sources("").map((s): [string, Kind] => [s.page, s.kind]));

/**
 * One item: its row, its days (the local history once it holds three; before that, the details page's days for an
 * exchange item that has them), the cheap and dear zones, a forecast and, given `compare`, another league's days
 * kept here, aligned by the day of the league.
 */
export async function itemDetail(id: string, compare?: string): Promise<ItemDetail> {
  const page = KIND_OF.get(id.split(":")[0]);
  let file: RowsFile | undefined;
  let row: Row | undefined;
  for (const kind of page && src.key === "poe1" ? [page] : KINDS) {
    const f = await rows(kind);
    row = f.rows.find((r) => r.id === id);
    if (row) {
      file = f;
      break;
    }
  }
  if (!file || !row) throw new Error(`No such item: ${id}`);
  const today = file.at.slice(0, 10);
  const own = (await pointsOf(file.league, id)).filter((p) => p[0] !== today);
  let points: [string, number, number][] = [...own, [today, row.chaos, row.depth]];
  let source: ItemDetail["source"] = "local";
  if (points.length < 3) {
    const days = (await trades())[id];
    if (days && days.length >= 3) {
      points = days.filter((d) => d.day !== today).map((d) => [d.day, d.chaos, d.volume] as [string, number, number]);
      points.push([today, row.chaos, row.depth]);
      source = "ninja";
    }
  }
  const kept = await leagues();
  const current = kept.find((l) => l.league === file.league);
  const since = current ? Date.parse(current.start) : undefined;
  const dayOf = (day: string, start: number) => Math.round((Date.parse(day) - start) / 86_400_000);
  const other = compare ? kept.find((l) => l.league === compare && l.league !== file.league) : undefined;
  const season = other
    ? { league: other.league, points: (await pointsOf(other.league, id)).map(([day, chaos]) => ({ day: dayOf(day, Date.parse(other.start)), chaos })) }
    : undefined;
  const prices = points.map((p) => p[1]);
  return {
    league: file.league,
    at: file.at,
    divine: file.divine,
    row,
    history: points.map(([day, chaos, depth]) => ({ day, chaos, depth, leagueDay: since === undefined ? undefined : dayOf(day, since) })),
    source,
    zones: zones(prices),
    forecast: forecast(prices.length >= 4 ? prices : (sparkPrices(row.chaos, row.spark) ?? [])) ?? null,
    seasons: kept.filter((l) => l.league !== file.league).map((l) => l.league),
    season,
  };
}

/** Where the data is kept: a folder, or null when it is in the app's storage. */
export const dataLocation = dataFolder;

/** Where the cache is kept: a folder, or null when it is in the app's storage. */
export const cacheLocation = () => (dataFolder() ? pathOf(CACHE) : null);

/** How many bytes the cache takes: poe.ninja's pages and the item pictures. */
export const cacheSize = () => sizeOf(CACHE);

/**
 * Forgets poe.ninja's pages and the item pictures kept. The market made from them stays; the next update asks
 * poe.ninja for every page again (when it is due).
 */
export async function clearCache(): Promise<void> {
  await removeAll(CACHE);
  parsedPages.clear();
  clearArt();
  version.update((v) => v + 1);
}

/** Forgets the market and the history kept here. The hour's limit stays: the next update fetches when it is due. */
export async function clearData(): Promise<void> {
  await removeAll(src.folder);
  await removeAll(src.history);
  memory = { rows: new Map() };
  meta.set(null);
  version.update((v) => v + 1);
}
