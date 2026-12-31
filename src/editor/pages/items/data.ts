// What the Items page reads from Path of Building's Items tab (ext/pobt-native/src/service/items.lua), and the changes
// it makes there: through POB's own slot drop-downs, flask check boxes and item set drop-down, so POB's handlers run.
import type { GameTipHeader } from "../../../ui";
import { tr } from "../../i18n";
import type { TipLine } from "../../PobTip";
import { act, build, type Control, change, pob, reload } from "../../session";

export type Rarity = "normal" | "magic" | "rare" | "unique";

/** An item of the build's list, as POB names it. */
export type ItemInfo = {
  id: number;
  name: string;
  title?: string;
  base?: string;
  rarity: string;
  type?: string;
  equipSlot?: string;
  /** The level it needs. */
  level?: number;
  corrupted?: boolean;
  /** In use by an item set or a tree of the build; `usedIn`: the other item set's name when it is not this one. */
  used?: boolean;
  usedIn?: string;
};

/** A socket of an item worn. PoE1: its colour (R, G, B, W; A an abyssal one), linked with the one before it or not, and
 * the gem in it (its group's and its own 1-based places). PoE2: the rune in it. */
export type ItemSocket = {
  index: number;
  color?: "R" | "G" | "B" | "W" | "A";
  linked?: boolean;
  gem?: { name: string; art?: string; group: number; index: number; off?: boolean };
  rune?: string;
};

/** A slot POB shows for the active set (ItemSlotControl): its drop-down's names and the ids behind them, "None" first. */
export type SlotInfo = {
  name: string;
  label: string;
  itemId: number;
  flask: boolean;
  active: boolean;
  jewel: boolean;
  sockets?: ItemSocket[];
  parent?: string;
  choices?: string[];
  ids?: number[];
  sel?: number;
  enabled: boolean;
};

/** A weapon set: PoE2's Path of Building has a third with "Gain an additional Weapon Set". */
export type WeaponSet = 1 | 2 | 3;

/** The Items tab: its item sets, the weapon set in use and how many the build can use, its slots and items. */
export type ItemsData = { sets: Control; weaponSet: WeaponSet; weaponSets?: number; slots: SlotInfo[]; items: ItemInfo[] };

/** A line of POB's tooltip: its text (colour codes kept) and POB's font size, or a rule. */
export type { TipLine } from "../../PobTip";

export type Parsed = { error?: string; item?: ItemInfo; fits?: { name: string; label: string }[]; lines?: TipLine[] };

export const rarityOf = (r: string | undefined): Rarity => {
  const v = (r ?? "").toLowerCase();
  return v === "magic" || v === "rare" || v === "unique" ? v : v === "relic" ? "unique" : "normal";
};

/** An item's name as the Items page shows it: a rare's or unique's own name (its base apart), else POB's name of it, in the
 * language in use; reactive. */
export const itemTitle = (it: { name: string; title?: string | null }) => tr(it.title ?? it.name);

export const readItems = () => pob<ItemsData>("items.read");

/** A row of POB's stat comparison (CompareStatList): the signed difference as POB formats it, the stat's label, the
 * change in percent where POB gives one, whether it is better; or a heading within the block (a minion's, the
 * player's). */
export type CompareRow = { value?: string; label?: string; pc?: string; good?: boolean; group?: string };

/** One of POB's stat comparisons of an item: what it compares ("Equipping this item in … will give you:", "(replacing
 * …)") and its rows. */
export type Compare = { header: string[]; rows: CompareRow[] };

/** An item's tooltip: POB's lines of the item, its stat comparisons apart, the header art of its rarity, and the item. */
export type ItemTooltip = { lines: TipLine[]; compares?: Compare[]; header?: GameTipHeader; item?: ItemInfo; augments?: Augment[] };
/** PoE2: a rune, soul core or idol in an item's socket, what it gives there, and what it gives only when bonded. */
export type Augment = { name: string; lines: string[]; bonded: string[] };

/** POB's tooltip of an item; with `slot`, compared against that slot. */
export const tooltipOf = (id: number, slot?: string) => pob<ItemTooltip>("items.tooltip", { id, slot });

/** Equips item `id` (0 for none) in `slot` by choosing it in POB's drop-down of that slot. */
export function equip(slot: SlotInfo, id: number) {
  const index = (slot.ids ?? []).indexOf(id);
  if (index < 0) return Promise.resolve();
  return act(["itemsTab", "slots", slot.name], index + 1);
}

/** Ticks a flask slot's check box. */
export const setFlask = (slot: string, on: boolean) => act(["itemsTab", "slots", slot, "controls", "activate"], on);

/** Picks the item set at `index` (1-based) of POB's drop-down. */
export const setActiveSet = (index: number) => change("items.setActiveSet", { index });

/** Uses weapon set 1, 2 or 3 (POB's "Weapon Set: I / II / III" buttons). */
export const setWeaponSet = (set: WeaponSet) => change("items.setWeaponSet", { set });

/** Equips an item where POB's double-click in its item list puts it (ItemsTab:EquipItemInSet). */
export const equipItem = (id: number) => change("items.equipItem", { id });

export const parsePasted = (text: string) => pob<Parsed>("items.parse", { text });
export const cancelPasted = () => pob("items.cancel").catch(() => {});

/** A change that answers the id of the item it made or kept: it throws what POB says of a failure. */
async function changeItem(op: string, args: unknown = {}): Promise<number> {
  build.busy.set(true);
  try {
    const { id } = await pob<{ id: number }>(op, args);
    await pob("settle");
    await reload();
    return id;
  } finally {
    build.busy.set(false);
  }
}

/** Adds POB's display item (what `parsePasted` read, what the editor made), equipped in `slot` or, without one, where
 * POB puts it; `equip` false: only added. Its id. */
export const addPasted = (slot?: string, equip?: boolean) => changeItem("items.add", { slot, equip });

/** A control of a window POB has open (the craft and custom-item windows), in POB's layout order. */
export type PopupControl = {
  name: string;
  kind: "list" | "edit" | "check" | "button" | "slider" | "rows";
  shown: boolean;
  enabled?: boolean;
  caption?: string;
  tip: boolean;
  label?: string;
  items?: string[];
  sel?: number;
  text?: string;
  placeholder?: string;
  checked?: boolean;
  /** A slider's place, from 0 to 1, and its equal parts (tiers). */
  value?: number;
  parts?: number;
  /** A list of rows (the notables of an anoint): how many there are, its search, its orders; `sorting`: how far POB is
   * with making it, in percent. */
  total?: number;
  search?: string;
  sorts?: string[];
  sort?: number;
  sorting?: number;
};
export type Popup = { title: string; controls: PopupControl[] };

/** The item being made or edited (POB's display item), its tooltip, and the window POB has open for it. */
export type Display = { popup: Popup | null; item?: ItemInfo; inBuild?: boolean; lines?: TipLine[] };

export const readDisplay = () => pob<Display>("items.display");
/** Opens POB's "Craft item..." ("craft"), "Create custom..." ("custom") or "Edit..." ("edit") window. */
export const openWindow = (what: "craft" | "custom" | "edit") => pob<Popup | null>("items.open", { what });
/** What a window's control is set to: a value, or for a list of rows its search or its order. */
export type PopupValue = { value: number | string | boolean } | { search: string } | { sort: number };
export const popupSet = (name: string, value: PopupValue) => pob<Popup | null>("items.popupSet", { name, ...value });
export const readPopup = () => pob<Popup | null>("items.popup");
export const popupPress = (name: string) => pob<{ popup: Popup | null }>("items.popupPress", { name });
export const popupTip = (name: string, index?: number) => pob<{ lines: TipLine[] }>("items.popupTip", { name, index });
export const popupClose = () => pob("items.popupClose").catch(() => {});

/** Puts POB's display item in the build ("Save" / "Add to build"); its id. */
export const saveDisplay = () => changeItem("items.saveDisplay");

// Moving items, and keeping the build's list.

/** Puts an item in slot `to`, as dropping it there; out of `from`, which takes what was in `to` when it can (a swap).
 * `copy`: a copy of it goes there instead. */
export const moveItem = (id: number, to: string, from?: string, copy?: boolean) => change("items.move", { id, to, from, copy });
export const unequip = (slot: string) => change("items.unequip", { slot });
export const duplicateItem = (id: number) => changeItem("items.duplicate", { id });
export const deleteItem = (id: number) => change("items.delete", { id });
export const deleteUnused = () => change("items.deleteUnused");
export const sortItems = () => change("items.sortItems");
/** Changes the item sets as POB's "Manage Item Sets" does; `index` is the set's place in the drop-down (1-based). */
export const manageSet = (what: "new" | "copy" | "rename" | "delete", index?: number, title?: string) => change("items.manageSet", { what, index, title });

// POB's item databases: every unique, and the templates of rare items.

export type DbKind = "UNIQUE" | "RARE";
/** What POB's drop-downs of a database offer (a filter is a 1-based place in its list; the first is no filter). */
export type DbFilters = { slot?: string[]; type?: string[]; league?: string[]; requirement?: string[]; obtainable?: string[]; searchMode?: string[]; sort?: { label: string; mode: string }[] };
export type DbQuery = { kind: DbKind; search: string; slot?: number; type?: number; league?: number; requirement?: number; obtainable?: number; sort?: string; fits?: string };
/** An item of a database: the slots of the build that take it, and what it adds to the stat they are sorted by. */
export type DbItem = ItemInfo & { fits: string[]; gain?: number };
export type DbPage = { total: number; rows: DbItem[] };

export const readDbFilters = (kind: DbKind) => pob<DbFilters>("items.dbFilters", { kind });

/** The database's items through `q`. Ordered by a stat, POB calculates the build with each item, a slice a request:
 * `onSorting` hears how far it is, in percent; `aborted` stops asking. */
export async function readDb(q: DbQuery, from: number, count: number, onSorting?: (percent: number) => void, aborted?: () => boolean): Promise<DbPage | undefined> {
  for (;;) {
    const page = await pob<Partial<DbPage> & { sorting?: number }>("items.db", { ...q, from, count });
    if (aborted?.()) return undefined;
    if (page.sorting === undefined) return { total: page.total ?? 0, rows: page.rows ?? [] };
    onSorting?.(page.sorting);
  }
}
export const dbTooltip = (id: number, slot?: string) => pob<ItemTooltip>("items.dbTooltip", { id, slot });
/** Adds a database's item to the build: equipped in `slot`, or where POB's "equip" puts it. */
export const dbAdd = (id: number, options: { slot?: string; equip?: boolean } = {}) => changeItem("items.dbAdd", { id, ...options });

// Editing: POB's display item, a copy of the build's item (or a new one), changed through POB's own controls of its
// Items tab. The build changes only when it is saved, in one step of its history.

/** A slider: its place from 0 to 1, and its equal parts (an affix's tiers). */
export type EditSlider = { name: string; value: number; parts: number };
export type EditAffix = {
  name: string;
  suffix: boolean;
  /** "None", then the modifiers, as POB lists them. */
  items: string[];
  sel: number;
  slider?: EditSlider;
  /** A modifier's other values, each with its own place in its range (Path of Exile 2). */
  rolls: { name: string; value: number }[];
  /** The modifier as it rolls, its tier and range, as POB's hint of the slider says. */
  lines?: TipLine[];
};
export type EditSocket = { name: string; color: string; sel: number; colors: number; link?: string; linked: boolean };
export type Editor = {
  item: ItemInfo;
  /** An item of the build is edited; else a new one. */
  inBuild: boolean;
  /** POB made it from a base: its affixes are chosen one by one. */
  crafted: boolean;
  level?: number;
  corrupted: boolean;
  fields: PopupControl[];
  affixes: EditAffix[];
  sorting?: Control;
  sockets: EditSocket[];
  addSocket?: boolean;
  socketCount?: number;
  jewelSockets?: number;
  runes: { name: string; sel: number }[];
  runeChoices?: { name: string; lines?: string[] }[];
  /** Modifiers with a range that no affix above sets; `change`: a modifier with another version, `changed` into it. */
  ranges: { name?: string; line: string; value: number; change?: string; changed: boolean }[];
  custom: { name: string; line: string }[];
  /** What opens one of POB's windows on it (anoint, corrupt, add a modifier). */
  buttons: { name: string; label?: string }[];
  fits: { name: string; label: string }[];
  lines: TipLine[];
  compares?: Compare[];
  header?: GameTipHeader;
};

export const editItem = (id: number) => pob<Editor | null>("items.edit", { id });
export const editDb = (id: number) => pob<Editor | null>("items.dbEdit", { id });
export const readEditor = () => pob<Editor | null>("items.editor");
export const editSet = (name: string, value: number | string | boolean) => pob<Editor | null>("items.editSet", { name, value });
export const editPress = (name: string) => pob<{ popup: Popup | null; editor: Editor | null }>("items.editPress", { name });
