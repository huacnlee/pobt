// What is done to an item from anywhere on the Items page: its menu, what a drag of it carries, and the questions
// asked before it goes.
import type { MenuItem } from "nsh/desktop";
import { ContextMenu } from "../../../ui/context-menu";
import { confirm, toast } from "../../../ui";
import { copyName, marketKind, marketName } from "../../copy";
import { t, tr } from "../../i18n";
import { type DbItem, dbAdd, deleteItem, duplicateItem, equipItem, type ItemInfo, moveItem, type SlotInfo, unequip } from "./data";
import { s } from "./strings";

/** What is dragged: an item of the build (`from` its slot, when it is dragged out of one), or one of POB's databases,
 * with the slots that take it. `copy`: Ctrl was held as it was picked up. */
export type Dragged = { kind: "item"; id: number; from?: string; copy?: boolean } | { kind: "db"; id: number; fits: string[] };

/** A slot's name as POB labels it; an abyssal socket under the item that has it. */
export const slotLabel = (x: SlotInfo) => (x.parent ? `${tr(x.parent)} ${tr(x.label)}` : tr(x.label));

/** Whether POB's drop-down of `slot` offers item `id`. */
export const slotTakes = (slot: SlotInfo | undefined, id: number) => !!slot?.ids?.includes(id);

export const dragFits = (d: Dragged, slot: SlotInfo | undefined) =>
  !!slot && (d.kind === "db" ? d.fits.includes(slot.name) : slotTakes(slot, d.id) && (slot.itemId !== d.id || !!d.copy));

const failed = (e: unknown) => toast(String((e as Error).message ?? e), "error");
/** Runs a change that throws what POB says, saying it in a toast. */
export const attempt = <T>(work: Promise<T>) => work.catch((e): undefined => (failed(e), undefined));

export function dropOn(d: Dragged, slot: string): Promise<unknown> {
  return d.kind === "db" ? attempt(dbAdd(d.id, { slot })) : moveItem(d.id, slot, d.from, d.copy);
}

/** Deletes an item; one in use only after asking. */
export async function remove(it: ItemInfo): Promise<boolean> {
  if (it.used && !(await confirm({ title: s("removeTitle"), description: `${tr(it.name)}\n${s("removeBody")}`, action: s("remove"), destructive: true }))) return false;
  await deleteItem(it.id);
  return true;
}

type At = { x: number; y: number };
const RULE = { type: "separator" as const };

/** The menu of an item of the build; `slot`: the slot it was opened on. */
export function itemMenu(at: At, it: ItemInfo, slots: SlotInfo[], on: { edit: (id: number) => void; select: (id: number) => void; find: (slot: SlotInfo) => void; market?: (slot: SlotInfo) => void }, slot?: SlotInfo) {
  const places = slots.filter((x) => x.itemId !== it.id && slotTakes(x, it.id));
  const home = slot ?? slots.find((x) => x.name === it.equipSlot);
  const items: (MenuItem | null)[] = [
    { label: s("edit"), onSelect: () => on.edit(it.id) },
    it.equipSlot && !slots.some((x) => x.itemId === it.id) ? { label: s("equip"), onSelect: () => void equipItem(it.id) } : null,
    places.length ? { label: s("equipIn"), submenu: places.map((x) => ({ label: slotLabel(x), onSelect: () => void moveItem(it.id, x.name, slot?.name ?? slots.find((y) => y.itemId === it.id)?.name) })) } : null,
    slot ? { label: s("takeOff"), onSelect: () => void unequip(slot.name) } : null,
    { label: s("duplicate"), onSelect: () => void attempt(duplicateItem(it.id)).then((id) => id && on.select(id)) },
    RULE,
    home ? { label: s("findFor"), onSelect: () => on.find(home) } : null,
    home && on.market ? { label: s("market"), onSelect: () => on.market!(home) } : null,
    { label: t("copyName"), onSelect: () => void copyName(marketName(it), marketKind(it)) },
    RULE,
    { label: s("remove"), onSelect: () => void remove(it) },
  ];
  void ContextMenu.popup(items, at);
}

/** The menu of an item of POB's databases. */
export function dbMenu(at: At, it: DbItem, slots: SlotInfo[], on: { edit: (it: DbItem) => void; added: (id: number) => void }) {
  const add = (options: { slot?: string; equip?: boolean }) => void attempt(dbAdd(it.id, options)).then((id) => id && on.added(id));
  const places = slots.filter((x) => it.fits.includes(x.name));
  void ContextMenu.popup(
    [
      { label: s("addEquip"), onSelect: () => add({ equip: true }) },
      places.length ? { label: s("equipIn"), submenu: places.map((x) => ({ label: slotLabel(x), onSelect: () => add({ slot: x.name }) })) } : null,
      { label: s("add"), onSelect: () => add({}) },
      { label: s("customize"), onSelect: () => on.edit(it) },
      RULE,
      { label: t("copyName"), onSelect: () => void copyName(marketName(it), marketKind(it)) },
    ],
    at,
  );
}
