// What is chosen on the Items page, a slot or an item: the item as the game draws it and what it gives the build, what
// can be done with it, and, for a slot, the build's items it takes, a press away.
import { resource, Scroll, signal, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Button, Empty, Text } from "../../../ui";
import { DropdownMenu, type Item } from "../../../ui/context-menu";
import { buildOverlay, itemSearchDialog } from "../../../pro/registry";
import { copyName, marketKind, marketName } from "../../copy";
import { t, tr } from "../../i18n";
import { build } from "../../session";
import { duplicateItem, equipItem, type ItemInfo, type ItemsData, moveItem, setFlask, type SlotInfo, tooltipOf, unequip } from "./data";
import { ItemRow } from "./ItemRow";
import { artOfItem, ItemCard, StatCompare } from "./ItemTip";
import { attempt, remove, slotLabel } from "./moves";
import { Lozenge, SectionTitle, Tool } from "./ornament";
import { s } from "./strings";

/** What is chosen and what can be done with it, for the pane's head: the few things done most, the rest in a menu. */
export function ItemActions(props: {
  data: ItemsData;
  item?: ItemInfo;
  slot?: SlotInfo;
  onSelect: (at: { item: number }) => void;
  onEdit: (id: number) => void;
  onFind: (slot: SlotInfo) => void;
  onMarket: (slot: SlotInfo) => void;
}) {
  const worn = () => props.data.slots.filter((x) => x.itemId === props.item?.id);
  const where = () =>
    props.slot
      ? slotLabel(props.slot)
      : worn().length
        ? worn().map(slotLabel).join(", ")
        : props.item?.usedIn
          ? `${s("usedElse")}: ${tr(props.item.usedIn)}`
          : props.item
            ? s("notEquipped")
            : "";
  const more = (): Item[] => {
    const it = props.item;
    const slot = props.slot;
    return [
      slot && { label: s("findFor"), onSelect: () => props.onFind(slot) },
      slot && itemSearchDialog() && { label: s("market"), onSelect: () => props.onMarket(slot) },
      { type: "separator" },
      it && { label: t("copyName"), onSelect: () => void copyName(marketName(it), marketKind(it)) },
      it && { label: s("duplicate"), disabled: build.busy(), onSelect: () => void attempt(duplicateItem(it.id)).then((id) => id && props.onSelect({ item: id })) },
      { type: "separator" },
      it && { label: s("remove"), disabled: build.busy(), onSelect: () => void remove(it) },
    ];
  };
  return (
    <View class="min-w-0 flex-1 flex-row items-center justify-end gap-1.5">
      <Text variant="caption" tone="muted" class="mr-1 min-w-0 shrink truncate">
        {where()}
      </Text>
      <If when={props.item}>
        {(it) => (
          <>
            <Button label={s("edit")} onPress={() => props.onEdit(it().id)} testID="item-edit" />
            <If when={!worn().length && it().equipSlot}>
              <Button label={s("equip")} disabled={build.busy()} onPress={() => void equipItem(it().id)} testID="item-equip" />
            </If>
            <If when={props.slot}>{(slot) => <Button label={s("takeOff")} disabled={build.busy()} onPress={() => void unequip(slot().name)} />}</If>
          </>
        )}
      </If>
      <If when={props.item || props.slot}>
        <DropdownMenu trigger={<Tool icon="ellipsis" label={s("more")} testID="item-more" />} items={more} />
      </If>
    </View>
  );
}

export function ItemDetail(props: {
  data: ItemsData;
  item?: ItemInfo;
  slot?: SlotInfo;
  dragging: boolean;
  onSelect: (at: { slot: string } | { item: number }) => void;
  onFind: (slot: SlotInfo) => void;
  onMenu: (it: ItemInfo, at: { x: number; y: number }) => void;
}) {
  // POB's tooltip of it, again after each recalculation (its stat comparisons change with the build)
  const tip = resource(
    () => (props.item && build.revision() >= 0 ? { id: props.item.id, slot: props.slot?.name, rev: build.revision() } : null),
    (src) => tooltipOf(src.id, src.slot),
  );
  const itemOf = (id: number) => props.data.items.find((i) => i.id === id);
  const choices = (slot: SlotInfo) => (slot.ids ?? []).filter((id) => id > 0 && id !== slot.itemId).flatMap((id) => itemOf(id) ?? []);
  /** The slot of the build an item is in now. */
  const place = (id: number) => props.data.slots.find((x) => x.itemId === id);
  /** How many of a slot's choices go side by side. */
  const across = signal(1);
  return (
    <Scroll class="flex-1" contentClass="gap-4 p-3" testID="item-detail">
      <If when={!props.item}>
        <Empty title={s("emptySlot")} action={<If when={props.slot}>{(slot) => <Button label={s("findFor")} onPress={() => props.onFind(slot())} />}</If>} />
      </If>
      <If when={props.slot?.flask && props.slot.itemId > 0 ? props.slot : undefined}>
        {(slot) => (
          <BaseButton
            role="switch"
            disabled={build.busy()}
            onPress={() => void setFlask(slot().name, !slot().active)}
            accessibilityLabel={`${s("flaskActive")}: ${slot().active ? "✓" : "✗"}`}
            class="h-8 flex-row items-center gap-3 self-start rounded-sm px-2 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Lozenge lit={slot().active} size={10} />
            <Text class="text-sm">{s("flaskActive")}</Text>
          </BaseButton>
        )}
      </If>
      <If when={props.item}>
        {(it) => (
          <If when={tip()} else={<Text tone="muted">{s("reading")}</Text>}>
            {(x) => (
              <View class="flex-row flex-wrap items-start gap-3">
                <ItemCard class="w-[400px] max-w-full" augments={x().augments} lines={x().lines} header={x().header} art={artOfItem(it())} />
                <If when={x().compares?.length}>
                  <StatCompare bare class="w-[320px] max-w-full" compares={x().compares ?? []} />
                </If>
              </View>
            )}
          </If>
        )}
      </If>
      {/* the other build shown beside this one (src/pro/registry.ts): its item of the slot */}
      <If when={props.slot && buildOverlay()?.itemDetail}>{(part) => part()(props.slot!.name)}</If>
      <If when={props.slot && choices(props.slot).length ? props.slot : undefined}>
        {(slot) => (
          <View class="gap-2" onLayout={(e) => across.set(Math.max(1, Math.min(4, Math.floor(e.bounds.size.width / 290))))}>
            <SectionTitle title={s("candidates")} count={String(choices(slot()).length)} />
            <View class="-mx-3 flex-row flex-wrap">
            <Each of={choices(slot())} key={(it) => it.id}>
              {(it) => (
                <View style={{ width: `${100 / across()}%` }}>
                <ItemRow
                  item={it()}
                  slot={slot().name}
                  against={slot().itemId || undefined}
                  note={place(it().id) ? slotLabel(place(it().id)!) : ""}
                  still={props.dragging}
                  drag={{ kind: "item", id: it().id }}
                  onPress={() => void moveItem(it().id, slot().name)}
                  onMenu={(at) => props.onMenu(it(), at)}
                />
                </View>
              )}
            </Each>
            </View>
          </View>
        )}
      </If>
      <If when={buildOverlay()?.itemSlot}>
        {(part) => (
          <View class="gap-1">
            <SectionTitle title={s("compareBuild")} />
            <Each of={props.data.slots.filter((x) => !x.jewel || x.itemId > 0)} key={(x) => x.name}>
              {(x) => (
                <View class="min-h-8 flex-row items-center gap-2">
                  <Lozenge size={5} lit={x().name === props.slot?.name} />
                  <View class="w-28" role="button" onPress={() => props.onSelect({ slot: x().name })} accessibilityLabel={slotLabel(x())}>
                    <Text variant="caption" tone="muted" class="truncate">
                      {slotLabel(x())}
                    </Text>
                  </View>
                  {part()(x().name)}
                </View>
              )}
            </Each>
          </View>
        )}
      </If>
    </Scroll>
  );
}
