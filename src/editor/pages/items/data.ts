// What the Items page reads from Path of Building's Items tab (ext/pobt-native/src/service/items.lua), and the changes
// it makes there: through POB's own slot drop-downs, flask check boxes and item set drop-down, so POB's handlers run.
import type { GameTipHeader } from "../../../ui";
import { tr } from "../../i18n";
import type { TipLine } from "../../PobTip";
import { act, build, type Control, change, pob, reload } from "../../session";

export type Rarity = "normal" | "magic" | "rare" | "unique";

/** An item of the build's list, as POB names it. */
export type ItemInfo = { id: number; name: string; title?: string; base?: string; rarity: string; type?: string; equipSlot?: string };

/** A slot POB shows for the active set (ItemSlotControl): its drop-down's names and the ids behind them, "None" first. */
export type SlotInfo = {
  name: string;
  label: string;
  itemId: number;
  flask: boolean;
  active: boolean;
  jewel: boolean;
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

/** An item's tooltip: POB's lines of the item, its stat comparisons apart, and the header art of its rarity. */
export type ItemTooltip = { lines: TipLine[]; compares?: Compare[]; header?: GameTipHeader };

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

/** Adds the item `parsePasted` read, equipped in `slot` or, without one, where POB puts it; its id. */
export async function addPasted(slot?: string): Promise<number> {
  build.busy.set(true);
  try {
    const { id } = await pob<{ id: number }>("items.add", { slot });
    await pob("settle");
    await reload();
    return id;
  } finally {
    build.busy.set(false);
  }
}

/** A control of a window POB has open (the craft and custom-item windows), in POB's layout order. */
export type PopupControl = {
  name: string;
  kind: "list" | "edit" | "check" | "button";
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
};
export type Popup = { title: string; controls: PopupControl[] };

/** The item being made or edited (POB's display item), its tooltip, and the window POB has open for it. */
export type Display = { popup: Popup | null; item?: ItemInfo; inBuild?: boolean; lines?: TipLine[] };

export const readDisplay = () => pob<Display>("items.display");
/** Opens POB's "Craft item..." ("craft"), "Create custom..." ("custom") or "Edit..." ("edit") window. */
export const openWindow = (what: "craft" | "custom" | "edit") => pob<Popup | null>("items.open", { what });
export const popupSet = (name: string, value: number | string | boolean) => pob<Popup | null>("items.popupSet", { name, value });
export const popupPress = (name: string) => pob<{ popup: Popup | null }>("items.popupPress", { name });
export const popupTip = (name: string, index?: number) => pob<{ lines: TipLine[] }>("items.popupTip", { name, index });
export const popupClose = () => pob("items.popupClose").catch(() => {});

/** Puts POB's display item in the build ("Save" / "Add to build"); its id. */
export async function saveDisplay(): Promise<number> {
  build.busy.set(true);
  try {
    const { id } = await pob<{ id: number }>("items.saveDisplay");
    await pob("settle");
    await reload();
    return id;
  } finally {
    build.busy.set(false);
  }
}
