// The build's items as a stash: every item with its picture, found by its name, base or kind, by where it is used, or
// by the slot it is wanted for. Dragged onto a slot it is equipped; its menu has the rest.
import { type InputRef, List, signal, View } from "nsh";
import { confirm, Empty, Input, Select, Text } from "../../../ui";
import { tr } from "../../i18n";
import { build } from "../../session";
import { deleteUnused, equipItem, type ItemInfo, type ItemsData, itemTitle, moveItem, sortItems } from "./data";
import { ItemRow } from "./ItemRow";
import { slotTakes } from "./moves";
import { SectionTitle, Tool } from "./ornament";
import { s } from "./strings";

type Show = "all" | "worn" | "unused" | "unique" | "rare" | "magic" | "normal";

export function Stash(props: {
  data: ItemsData;
  selected?: number;
  /** Only what this slot takes. */
  slot?: string;
  dragging: boolean;
  /** Ctrl is held: what is picked up is a copy. */
  copying: boolean;
  searchRef?: (r: InputRef) => void;
  onSelect: (id: number) => void;
  onMenu: (it: ItemInfo, at: { x: number; y: number }) => void;
}) {
  const query = signal("");
  const show = signal<Show>("all");
  const slotOf = (id: number) => props.data.slots.find((x) => x.itemId === id);
  const wanted = () => props.data.slots.find((x) => x.name === props.slot);
  const list = () => {
    const q = query().trim().toLowerCase();
    const slot = wanted();
    return props.data.items.filter((it) => {
      if (slot && !slotTakes(slot, it.id)) return false;
      const by = show();
      if (by === "worn" && !slotOf(it.id)) return false;
      if (by === "unused" && it.used) return false;
      if (by !== "all" && by !== "worn" && by !== "unused" && it.rarity.toLowerCase().replace("relic", "unique") !== by) return false;
      return !q || [it.name, it.base, it.type, itemTitle(it), tr(it.base ?? ""), tr(it.type ?? "")].some((x) => x?.toLowerCase().includes(q));
    });
  };
  const unused = () => props.data.items.filter((it) => !it.used).length;
  const clear = async () => {
    if (await confirm({ title: s("removeUnusedTitle", unused()), description: s("removeUnusedBody"), action: s("remove"), destructive: true })) await deleteUnused();
  };
  const note = (it: ItemInfo) => (slotOf(it.id) ? "" : it.used ? (it.usedIn ? tr(it.usedIn) : s("usedElse")) : "");
  /** The slot an item is compared with: the one wanted, its own, the one POB would equip it in. */
  const compared = (it: ItemInfo) => wanted() ?? slotOf(it.id) ?? props.data.slots.find((x) => x.name === it.equipSlot);
  return (
    <View class="flex-1" testID="stash">
      <View class="border-b border-border px-3 pb-2">
        <SectionTitle
          class="h-10"
          title={s("stash")}
          count={list().length === props.data.items.length ? String(list().length) : `${list().length} / ${props.data.items.length}`}
          actions={
            <>
              <Tool icon="filter" label={s("sortBySlot")} disabled={build.busy()} onPress={() => void sortItems()} />
              <Tool icon="trash" label={s("removeUnused")} disabled={!unused() || build.busy()} onPress={() => void clear()} testID="delete-unused" />
            </>
          }
        />
        <View class="flex-row items-center gap-2">
          <Input class="flex-1" icon="search" value={query()} onChange={(v) => query.set(v)} placeholder={s("searchStash")} ref={props.searchRef} testID="stash-search" />
          <Select
            class="w-28"
            label={s("filters")}
            value={show()}
            onChange={(v) => show.set(v as Show)}
            options={[
              { value: "all", title: s("all") },
              { value: "worn", title: s("equipped") },
              { value: "unused", title: s("unused") },
              ...(["Unique", "Rare", "Magic", "Normal"] as const).map((r) => ({ value: r.toLowerCase(), title: tr(r) })),
            ]}
          />
        </View>
      </View>
      <List
        each={list()}
        keyExtractor={(it) => String(it.id)}
        estimatedItemSize={52}
        class="flex-1"
        contentClass="px-2 py-1"
        empty={<Empty title={props.data.items.length ? s("noMatch") : s("noItems")} description={props.data.items.length ? undefined : s("startHint")} />}
      >
        {(it) => (
          <ItemRow
            item={it()}
            slot={compared(it())?.name}
            against={compared(it())?.itemId || undefined}
            selected={props.selected === it().id}
            worn={!!slotOf(it().id)}
            note={note(it())}
            still={props.dragging}
            drag={{ kind: "item", id: it().id, from: slotOf(it().id)?.name, copy: props.copying }}
            onPress={() => props.onSelect(it().id)}
            onOpen={() => {
              const slot = wanted();
              if (slot) void moveItem(it().id, slot.name);
              else if (!slotOf(it().id)) void equipItem(it().id);
            }}
            onMenu={(at) => props.onMenu(it(), at)}
            testID={`item-${it().id}`}
          />
        )}
      </List>
      <Text variant="caption" tone="muted" class="border-t border-border px-3 py-1.5">
        {s("dragHint")}
      </Text>
    </View>
  );
}
