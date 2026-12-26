// What POBT Pro adds to the app, where it adds it: the build editor's groups of pages (Analysis, Trade, Compare), the
// Tools menu's tools, the launcher's entries, the build editor's header, the Items page's market search, another build
// shown inside the build's pages, Pro's demo
// (POBT Pro's screen offers it), the command palette's entries, and what runs as the build service starts or the accounts change. The free app
// registers its own pages here too; a group with no page is not shown. Pro registers its parts in `registerPro` (src/pro/index.tsx, a no-op in the free app).
import { type JSX, signal } from "nsh";
import type { Listing } from "../pricecheck/core/listing";
import type { PriceFilters } from "../pricecheck/core/price";
import type { Checked } from "../pricecheck/store";
import type { IconName } from "../ui/icon";

/** The build editor's groups of pages, each a tab. */
export type GroupKey = "analysis" | "trade" | "compare";

/** A page of a group: its key (the group's page signal holds it), its name in the segmented strip, its place (lower
 * first) and what it shows. `ownSelection`: it marks its own selectable parts (it has sliders). `locked`: whether the
 * account does not open it now (its name then carries a crown; a group all of whose pages are locked, its tab too). */
export type GroupPage = {
  key: string;
  label: () => string;
  order: number;
  render: () => JSX.Element;
  ownSelection?: boolean;
  locked?: () => boolean;
};

/** A tool, shown as a main tab after the app's own (the market's, the Atlas tree's): its group (kept for its
 * place among the others), its name, its place, and its screen (`openEditor` leaves it for the build editor). `devEnv`: a POBT_ switch
 * that opens it at once (development). */
export type Tool = {
  id: string;
  group: "build" | "trade" | "plan";
  label: () => string;
  order: number;
  render: (app: { openEditor: () => void }) => JSX.Element;
  devEnv?: string;
};

/** An entry of the launcher's footer, beside POBT's own links. */
export type LauncherItem = { id: string; label: () => string; onPress: () => void };

/** The Items page's market search of a slot: the dialog it opens, `slot` null while closed. */
export type ItemSearch = (props: { slot: { name: string; label: string } | null; onClose: () => void }) => JSX.Element;

/** Another build shown inside the build editor's pages beside the open one (POBT Pro's comparison): each part, when
 * given, adds to its page; none given, the pages are the free app's. Each part is reactive.
 * - `tree`: the colour of nodes (`#rrggbb` by node id) and the nodes drawn allocated besides the build's (not while the
 *   page's own heat map or tree comparison shows), and a panel beside the tree.
 * - `itemSlot`: after a slot's row (Items, by POB's slot name); `itemDetail`: under the slot chosen's item.
 * - `calcsCell`: after a value of the Calcs page (by its `targetKey`, the same in every build: POB's sections are one
 *   list).
 * - `sidebarLine`: after a line of the sidebar's stats; `skillsGroup`: under the socket group shown (1-based);
 *   `configOption`: after an option of the Configuration page (by its `var`). */
export type BuildOverlay = {
  tree?: { tint: () => Map<number, string> | null; lit: () => Set<number> | null; panel?: () => JSX.Element | null };
  itemSlot?: (slot: string) => JSX.Element | null;
  itemDetail?: (slot: string) => JSX.Element | null;
  calcsCell?: (key: string) => JSX.Element | null;
  sidebarLine?: (line: { left?: string; right?: string }, index: number) => JSX.Element | null;
  skillsGroup?: (group: number) => JSX.Element | null;
  configOption?: (key: string) => JSX.Element | null;
};

/** Pro's demo, to try without an account: whether there is one for the game chosen, and opening it (in the build
 * editor, on one of Pro's pages). */
export type ProDemo = { available: () => boolean; open: () => void };

/** What the app lends to Pro's parts: its screens that they lead to (POBT Pro's own, to sign in). */
export type AppActions = { openCharacters: () => void; openEditor: () => void; openPro: () => void };

/** A panel beside every page of a group, kept as its pages change (Pro's try-it panel beside Analysis): `shown`
 * whether it shows beside the page `page` now (not while the account does not open it, say); `label` its name, on the
 * button that opens it again once closed. */
export type GroupSide = { label: () => string; icon: IconName; render: (close: () => void) => JSX.Element; shown?: (page: string) => boolean };

/** What the market's Stash page shows of the player's own stash (POBT Pro's): `quantity`, how many of an item it holds,
 * by the names the item goes by (null: no stash is read); `render`, a part above the tabs. Both reactive. */
export type StashPart = { quantity: (names: (string | undefined)[]) => number | null; render: () => JSX.Element };

const groups = signal<Record<GroupKey, GroupPage[]>>({ analysis: [], trade: [], compare: [] });
const sides = signal<Partial<Record<GroupKey, GroupSide>>>({});
/** What shows at the end of a group's strip, for every page of it (Pro's skill and its DPS beside Analysis's pages):
 * `shown` whether it shows beside the page `page` now. */
export type GroupBar = { render: () => JSX.Element; shown?: (page: string) => boolean };
const bars = signal<Partial<Record<GroupKey, GroupBar>>>({});
const toolList = signal<Tool[]>([]);
const launcher = signal<LauncherItem[]>([]);
const header = signal<{ id: string; part: (game: "poe1" | "poe2") => JSX.Element }[]>([]);
const itemSearch = signal<{ dialog: ItemSearch } | null>(null);
const demo = signal<ProDemo | null>(null);
const overlay = signal<BuildOverlay | null>(null);
const stash = signal<StashPart | null>(null);
const serviceReady: (() => void)[] = [];
const accountsChanged: (() => void)[] = [];
let app: AppActions | null = null;

const byOrder = <T extends { order: number }>(list: T[]) => [...list].sort((a, b) => a.order - b.order);

/** Puts a panel beside a group's pages (null takes it away). */
export function registerGroupSide(group: GroupKey, side: GroupSide | null) {
  sides.set({ ...sides(), [group]: side ?? undefined });
}

/** Puts a part at the end of a group's strip (null takes it away). */
export function registerGroupBar(group: GroupKey, bar: GroupBar | null) {
  bars.set({ ...bars(), [group]: bar ?? undefined });
}

/** The part at the end of a group's strip, if one was put there. */
export const groupBar = (group: GroupKey): GroupBar | null => bars()[group] ?? null;

/** The panel beside a group's pages, if one was put there. */
export const groupSide = (group: GroupKey): GroupSide | null => sides()[group] ?? null;

/** Adds a page to a group, or replaces the one of the same key. */
export function registerGroupPage(group: GroupKey, page: GroupPage) {
  groups.update((all) => ({ ...all, [group]: byOrder([...all[group].filter((p) => p.key !== page.key), page]) }));
}

/** A group's pages, in their order; reactive. */
export const groupPages = (group: GroupKey): GroupPage[] => groups()[group];

/** Adds a tool to the Tools menu, or replaces the one of the same id. */
export function registerTool(tool: Tool) {
  toolList.update((all) => byOrder([...all.filter((t) => t.id !== tool.id), tool]));
}

/** The tools registered, in their order; reactive. */
export const tools = (): Tool[] => toolList();

/** Adds an entry to the launcher's footer. */
export function registerLauncherItem(item: LauncherItem) {
  launcher.update((all) => [...all.filter((i) => i.id !== item.id), item]);
}

export const launcherItems = (): LauncherItem[] => launcher();

/** Adds something to the build editor's header, before its buttons (given the game POB plays); `id` names it, so
 * registering it again (a reload of the code that adds it) replaces it in its place rather than adding another. */
export function registerEditorHeader(id: string, part: (game: "poe1" | "poe2") => JSX.Element) {
  header.update((all) => (all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? { id, part } : x)) : [...all, { id, part }]));
}

export const editorHeader = () => header().map((x) => x.part);

/** Gives the Items page a market search: each slot gets a search button that opens `dialog` (null: none). */
export function registerItemSearch(dialog: ItemSearch | null) {
  itemSearch.set(dialog ? { dialog } : null);
}

export const itemSearchDialog = (): ItemSearch | null => itemSearch()?.dialog ?? null;

/** Puts the player's own stash in the market's Stash page (null takes it away). */
export function registerStashPart(part: StashPart | null) {
  stash.set(part);
}

export const stashPart = (): StashPart | null => stash();

/** Gives POBT Pro's screen (and its welcome) a way to try Pro on demo data (null: none). */
export function registerProDemo(d: ProDemo | null) {
  demo.set(d);
}

/** Pro's demo, when Pro's code runs and has one for the game chosen; reactive. */
export const proDemo = (): ProDemo | null => {
  const d = demo();
  return d && d.available() ? d : null;
};

/** Shows another build inside the build editor's pages (null: none). */
export function registerBuildOverlay(o: BuildOverlay | null) {
  overlay.set(o);
}

export const buildOverlay = (): BuildOverlay | null => overlay();

/** What Pro adds to the price check: more ways to search an item at once (`first`: its filters as it opened, `now`: as
 * they are; null: nothing to search), a line beside its filters (`opened`), a summary over its listings, and a listing's
 * item on hover. Each may be null. */
export type PriceCheckExtras = {
  /** Under its filters, from the moment it opens: made once, `c` read as the item's search goes on. */
  opened?: (c: () => Checked) => JSX.Element | null;
  presets?: { key: string; label: () => string; make: (first: PriceFilters, now: PriceFilters, c: Checked) => PriceFilters | null }[];
  summary?: (c: Checked) => JSX.Element | null;
  listing?: (l: Listing) => JSX.Element | null;
};
const priceExtras = signal<PriceCheckExtras | null>(null);

/** Adds Pro's parts to the price check (null: none). */
export function registerPriceCheck(extras: PriceCheckExtras | null) {
  priceExtras.set(extras);
}

export const priceCheckExtras = (): PriceCheckExtras | null => priceExtras();

/** Runs `run` each time the build service is ready (`startService`). */
export function onServiceReady(run: () => void) {
  serviceReady.push(run);
}

/** Called by the build service once it is ready. */
export function serviceStarted() {
  for (const run of serviceReady) run();
}

/** Runs `run` when the accounts kept change (a POESESSID entered or forgotten on the Characters page). */
export function onAccountsChanged(run: () => void) {
  accountsChanged.push(run);
}

/** Called by the Characters page when the accounts kept change. */
export function accountsWereChanged() {
  for (const run of accountsChanged) run();
}

/** The app's screens, for Pro's parts to lead to: given once by the app. */
export function provideApp(actions: AppActions) {
  app = actions;
}

/** The app's screens (null before the app is made). */
export const appActions = (): AppActions | null => app;

/** The command palette's entries (src/palette/registry.ts): Pro registers its own commands and places there, as the
 * build editor and the main tabs do; its group pages and tools are found there already, by their names. */
export { type PaletteEntry, type PaletteSource, registerPaletteSource } from "../palette/registry";
