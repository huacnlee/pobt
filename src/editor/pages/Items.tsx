// The Items page of POBT's build editor: Path of Building's Items tab in POBT's own layout. The item set in use, the
// slots POB shows (equipment, flasks, the tree's jewel sockets) and every item of the build; the chosen one drawn as
// POB's tooltip (stat comparisons included). Equipping, flasks and sets go through POB's own controls.
import { resource, Scroll, signal, View } from "nsh";
import { Badge, Button, Empty, FADE, type GameTipHeader, Icon, IconButton, type IconName, Row, Card, ProgressBar, Segmented, Select, Checkbox, Text } from "../../ui";
import { GameArt } from "../art";
import { CopyName, copyName, marketKind, marketName } from "../copy";
import { plain } from "../ColoredText";
import { t, tr } from "../i18n";
import { build, service } from "../session";
import { equip, equipItem, type ItemInfo, type ItemsData, itemTitle, rarityOf, readItems, setActiveSet, setFlask, setWeaponSet, type SlotInfo, type WeaponSet, type TipLine, tooltipOf, type Compare } from "./items/data";
import { ItemHover } from "./items/ItemHover";
import { ItemCard, RARITY_TEXT, StatCompare } from "./items/ItemTip";
import { ItemWindow, type WindowKind } from "./items/ItemWindow";
import { PasteItem } from "./items/PasteItem";
import { rs } from "./items/regex-strings";
import { us } from "./items/rune-strings";
import { Runes } from "./items/Runes";
import { StashRegex } from "./items/StashRegex";
import { s } from "./items/strings";
import { buildOverlay, itemSearchDialog } from "../../pro/registry";
import { onTarget } from "../goto";

type Selection = { slot: string } | { item: number } | null;

/** A slot's name as POB labels it; an abyssal socket under the item that has it. */
const slotLabel = (x: SlotInfo) => (x.parent ? `${tr(x.parent)} ${tr(x.label)}` : tr(x.label));

export function ItemsPage() {
  const selection = signal<Selection>(null);
  const pasting = signal(false);
  // POB's "Craft item..." / "Create custom..." window, asked for anew each press
  const making = signal<{ what: WindowKind; n: number } | null>(null);
  let makes = 0;
  // the slot whose market search is open (POB's weighted trade search, when Pro gives one: src/pro/registry.ts)
  const searching = signal<SlotInfo | null>(null);
  // the stash search's regex, at the base of the item chosen when there is one, asked for anew each press
  const regexFor = signal<{ base?: string; n: number } | null>(null);

  // the runes window (Path of Exile 2)
  const runes = signal(false);

  // read again after every recalculation
  const data = resource(
    () => build.open() && build.revision() + 1,
    () => readItems(),
  );
  const d = () => data();
  // an item chosen in the command palette: its slot, else the item
  onTarget("items", (t) => selection.set(t.slot ? { slot: t.slot } : t.item ? { item: t.item } : null), () => !!data());
  const itemOf = (id: number): ItemInfo | undefined => (id > 0 ? d()?.items.find((i) => i.id === id) : undefined);
  const slotOf = (name: string) => d()?.slots.find((x) => x.name === name);
  const selected = (): { item?: ItemInfo; slot?: SlotInfo } => {
    const sel = selection();
    if (!sel) return {};
    if ("slot" in sel) {
      const slot = slotOf(sel.slot);
      return { slot, item: slot ? itemOf(slot.itemId) : undefined };
    }
    return { item: itemOf(sel.item) };
  };
  const equippedIn = (id: number) => (d()?.slots ?? []).filter((x) => x.itemId === id);
  // The slots, all items and the detail side by side once there is room for all three (the slots keep 520 wide)
  const width = signal(0);
  const wide = () => width() >= 1180;
  const allItems = () => (
    <Card bodyClass="" title={`${s("allItems")} (${d()!.items.length})`}>
      <View class="p-1">
        <If when={d()!.items.length} else={<Text tone="muted" class="p-2">{s("noItems")}</Text>}>
          <Each of={d()!.items} key={(i) => i.id}>
            {(it) => (
              <ItemRow
                item={it()}
                equipped={equippedIn(it().id).length > 0}
                selected={isSelected({ item: it().id })}
                onPress={() => selection.set({ item: it().id })}
              />
            )}
          </Each>
        </If>
      </View>
    </Card>
  );
  const isSelected = (sel: Selection) => {
    const cur = selection();
    if (!cur || !sel) return false;
    return "slot" in sel ? "slot" in cur && cur.slot === sel.slot : "item" in cur && cur.item === sel.item;
  };
  const selectionKey = () => {
    const sel = selection();
    return !sel ? "none" : "slot" in sel ? `slot:${sel.slot}` : `item:${sel.item}`;
  };

  // the item pointed at or focused in a slot's list: POB's tooltip compares it with that slot, as hovering an item of
  // POB's slot drop-down does
  // (kept with the choice it was made under, so a new choice starts from its own item)
  const preview = signal<{ key: string; id: number } | null>(null);
  const shownItem = () => {
    const { item, slot } = selected();
    const p = preview();
    return slot && p && p.key === selectionKey() && p.id > 0 ? itemOf(p.id) : item;
  };

  // POB's tooltip of what is chosen, again after each recalculation (its stat comparisons change with the build)
  const tip = resource(
    () => {
      const item = shownItem();
      const { slot } = selected();
      return item && build.revision() >= 0 ? { id: item.id, slot: slot?.name, rev: build.revision() } : null;
    },
    (src) => tooltipOf(src.id, src.slot),
  );

  const gear = () => (d()?.slots ?? []).filter((x) => !x.flask && !x.jewel);
  const flasks = () => (d()?.slots ?? []).filter((x) => x.flask);
  const jewels = () => (d()?.slots ?? []).filter((x) => x.jewel);

  return (
    <View class="flex-1">
      <If when={build.open()} else={<Empty class="flex-1" title={s("loading")} />}>
        <View class="h-12 flex-row items-center gap-3 border-b border-border px-4">
          <Text variant="label" tone="muted">
            {tr("Item set:")}
          </Text>
          <Select
            class="w-60"
            label={s("itemSet")}
            value={d()?.sets.sel ? String(d()!.sets.sel) : null}
            onChange={(v) => void setActiveSet(Number(v))}
            options={(d()?.sets.items ?? []).map((title, i) => ({ value: String(i + 1), title: tr(title) }))}
          />
          <Text variant="label" tone="muted">
            {tr("Weapon Set:")}
          </Text>
          <Segmented
            label={s("weaponSet")}
            value={String(d()?.weaponSet ?? 1)}
            onChange={(k) => void setWeaponSet(Number(k) as WeaponSet)}
            items={(["I", "II", "III"] as const).slice(0, Math.max(2, d()?.weaponSets ?? 2)).map((label, i) => ({ value: String(i + 1), label }))}
          />
          <View class="flex-1" />
          <If when={build.busy() || data.loading()}>
            <ProgressBar value={null} class="w-24" />
          </If>
          <Button variant="default" size="md" label={tr("Craft item...")} onPress={() => making.set({ what: "craft", n: ++makes })} />
          <Button variant="default" size="md" label={tr("Create custom...")} onPress={() => making.set({ what: "custom", n: ++makes })} />
          <Button variant="default" size="md" label={s("paste")} onPress={() => pasting.set(true)} />
          <If when={service.game() === "poe2"}>
            <Button variant="default" size="md" icon="gem" label={us("open")} tooltip={us("openHint")} onPress={() => runes.set(true)} />
          </If>
          <Button
            variant="default"
            size="md"
            icon="search"
            label={rs("open")}
            tooltip={rs("openHint")}
            onPress={() => regexFor.set({ base: shownItem()?.base ?? undefined, n: (regexFor()?.n ?? 0) + 1 })}
          />
        </View>
        <If when={data.error()}>
          <View class="border-b border-border bg-destructive/10 px-4 py-2">
            <Text tone="destructive">{`${s("failed")}: ${String(data.error())}`}</Text>
          </View>
        </If>
        <If when={d()} else={<Empty class="flex-1" title={data.error() ? s("failed") : s("loading")} />}>
          <View class="flex-1 flex-row" onLayout={(e) => width.set(e.bounds.size.width)}>
            {/* the slots, the build's items beside them (under them when there is no room), and what is chosen */}
            <Scroll class={wide() ? (buildOverlay()?.itemSlot ? "w-[700px] shrink-0" : "w-[520px] shrink-0") : "flex-1"} contentClass="gap-3 p-4">
              <Card bodyClass="" title={tr("Equipped items:").replace(/[:：]\s*$/, "")}>
                <View class="p-1">
                  <Each of={gear()} key={(x) => x.name}>
                    {(row) => (
                      <SlotRow
                        row={row()}
                        item={itemOf(row().itemId)}
                        itemOf={itemOf}
                        selected={isSelected({ slot: row().name })}
                        onPress={() => selection.set({ slot: row().name })}
                        onSearch={() => searching.set(row())}
                      />
                    )}
                  </Each>
                </View>
              </Card>
              <If when={flasks().length}>
                {/* PoE2 has charms in this row too ("Charm 1") */}
                <Card bodyClass="" title={flasks().some((x) => /^Charm /.test(x.name)) ? s("flasksCharms") : s("flasks")}>
                  <View class="p-1">
                    <Each of={flasks()} key={(x) => x.name}>
                      {(row) => (
                        <View class="flex-row items-center gap-2">
                          <SlotRow
                            row={row()}
                            item={itemOf(row().itemId)}
                            itemOf={itemOf}
                            selected={isSelected({ slot: row().name })}
                            onPress={() => selection.set({ slot: row().name })}
                            onSearch={() => searching.set(row())}
                            class="flex-1"
                          />
                          {/* after the drop-down, so the flasks' names and drop-downs line up with the other slots' */}
                          <View class="w-6 items-center">
                            <If when={row().itemId > 0}>
                              <Checkbox
                                hideLabel
                                checked={row().active}
                                disabled={build.busy()}
                                label={`${slotLabel(row())} ${s("active")}`}
                                onChange={(on) => void setFlask(row().name, on)}
                              />
                            </If>
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                </Card>
              </If>
              <If when={jewels().length}>
                <Card bodyClass="" title={s("jewels")}>
                  <View class="p-1">
                    <Each of={jewels()} key={(x) => x.name}>
                      {(row) => (
                        <SlotRow
                          row={row()}
                          item={itemOf(row().itemId)}
                          itemOf={itemOf}
                          selected={isSelected({ slot: row().name })}
                          onPress={() => selection.set({ slot: row().name })}
                          onSearch={() => searching.set(row())}
                        />
                      )}
                    </Each>
                  </View>
                </Card>
              </If>
              <If when={!wide()}>{allItems()}</If>
            </Scroll>
            <If when={wide()}>
              {/* the list as wide as its names need; the room left goes to the chosen item's card and what it changes */}
              <Scroll class="min-w-[280px] max-w-[560px] flex-1 border-l border-border" contentClass="gap-3 p-4">
                {allItems()}
              </Scroll>
            </If>
            <Scroll class="min-w-[380px] flex-[1.4] border-l border-border" contentClass="max-w-[680px] gap-3 p-4">
              {/* a new choice builds its view again, so it fades in */}
              <Each of={[selectionKey()]} key={(k) => k}>
                {() => (
                  <Detail
                    data={d()!}
                    item={selected().item}
                    slot={selected().slot}
                    shown={shownItem()}
                    onPreview={(id) => preview.set(id === null ? null : { key: selectionKey(), id })}
                    itemOf={itemOf}
                    lines={tip()?.lines}
                    compares={tip()?.compares}
                    header={tip()?.header}
                    equippedIn={selected().item ? equippedIn(selected().item!.id) : []}
                    onSearch={(slot) => searching.set(slot)}
                  />
                )}
              </Each>
            </Scroll>
          </View>
        </If>
        <ItemWindow request={making()} onClose={() => making.set(null)} onSaved={(id) => selection.set({ item: id })} />
        <If when={itemSearchDialog()}>
          {(search) => {
            const Search = search();
            return <Search slot={searching() ? { name: searching()!.name, label: slotLabel(searching()!) } : null} onClose={() => searching.set(null)} />;
          }}
        </If>
        <Runes open={runes()} onClose={() => runes.set(false)} />
        <StashRegex request={regexFor()} onClose={() => regexFor.set(null)} />
        <PasteItem open={pasting()} onClose={() => pasting.set(false)} onAdded={(id) => selection.set({ item: id })} />
      </If>
    </View>
  );
}

/** An item's picture in a box of fixed size, so a row keeps its height before the picture arrives (or when it has
 * none). Uniques (and relics) by their name, the rest by their base. */
function ItemArt(props: { item?: ItemInfo; size: number; class?: string }) {
  return (
    <View class={`shrink-0 items-center justify-center ${props.class ?? ""}`} style={{ width: props.size, height: props.size }}>
      <If when={props.item}>
        {(it) => (
          <GameArt
            name={it().title ?? it().name}
            base={it().base}
            unique={rarityOf(it().rarity) === "unique"}
            size={props.size}
          />
        )}
      </If>
    </View>
  );
}

/** An empty slot's picture: a faint drawing of what goes there, by POB's slot name, in the box an item's takes. */
function SlotIcon(props: { slot: string; size: number }) {
  const name = (): IconName => {
    const n = props.slot;
    if (/Socket|^Jewel/.test(n)) return "diamond";
    if (/^Weapon 2/.test(n)) return "shield";
    if (/^Weapon/.test(n)) return "sword";
    if (/^Helmet/.test(n)) return "hard-hat";
    if (/^Body/.test(n)) return "shirt";
    if (/^Gloves|^Arm/.test(n)) return "hand";
    if (/^Boots/.test(n)) return "footprints";
    if (/^Amulet/.test(n)) return "gem";
    if (/^Ring/.test(n)) return "circle-dot";
    if (/^Belt/.test(n)) return "rectangle-horizontal";
    if (/^Flask/.test(n)) return "flask-conical";
    return "hexagon";
  };
  return (
    <View class="shrink-0 items-center justify-center opacity-40" style={{ width: props.size, height: props.size }}>
      <Icon name={name()} size="sm" tone="muted" />
    </View>
  );
}

/** POB's drop-down of a slot (ItemSlotControl): "None", then the items it takes, in their rarity's colour with their
 * picture; choosing one goes through POB's own control. Pointed at, an item shows POB's tooltip for the slot. */
function SlotSelect(props: { slot: SlotInfo; itemOf: (id: number) => ItemInfo | undefined; label: string; class?: string }) {
  const choices = () =>
    (props.slot.choices ?? []).map((name, i) => ({ value: String(props.slot.ids?.[i] ?? 0), title: i === 0 ? s("empty") : tr(plain(name)) }));
  return (
    <Select
      class={props.class}
      label={props.label}
      value={String(props.slot.itemId || 0)}
      onChange={(v) => void equip(props.slot, Number(v))}
      options={choices()}
      searchable={(props.slot.choices?.length ?? 0) > 8}
      triggerContent={
        <If when={props.itemOf(props.slot.itemId)} else={<Text tone="muted" class="text-sm">{s("empty")}</Text>}>
          {(cur) => <Text class={`text-sm truncate ${RARITY_TEXT[rarityOf(cur().rarity)]}`}>{tr(cur().name)}</Text>}
        </If>
      }
      renderItem={(e) => <SlotChoice slot={props.slot.name} item={props.itemOf(Number(e.value))} title={e.title} />}
    />
  );
}

/** A slot, as POB lists it: its picture and name (chosen, it shows in the detail pane), and its drop-down. */
function SlotRow(props: {
  row: SlotInfo;
  item?: ItemInfo;
  itemOf: (id: number) => ItemInfo | undefined;
  selected: boolean;
  onPress: () => void;
  onSearch: () => void;
  class?: string;
}) {
  return (
    <ItemHover class={props.class} id={props.item?.id} rarity={rarityOf(props.item?.rarity)} slot={props.row.name}>
      <View class="flex-row items-center gap-2">
        <Row
          choose
          selected={props.selected}
          onPress={props.onPress}
          label={`${slotLabel(props.row)}: ${props.item ? tr(props.item.name) : s("empty")}`}
          class="w-40"
        >
          <If when={props.item} else={<SlotIcon slot={props.row.name} size={24} />}>
            <ItemArt item={props.item} size={24} />
          </If>
          <Text variant="caption" tone="muted" class="flex-1 truncate">
            {slotLabel(props.row)}
          </Text>
        </Row>
        <SlotSelect slot={props.row} itemOf={props.itemOf} label={slotLabel(props.row)} class="flex-1" />
        {/* a slot with nothing keeps the room, so the drop-downs line up */}
        <View class="w-6">
          <If when={props.item}>{(it) => <CopyName english={marketName(it())} kind={marketKind(it())} />}</If>
        </View>
        <If when={itemSearchDialog()}>
          <IconButton icon="search" size="sm" label={`${s("market")}: ${slotLabel(props.row)}`} onPress={props.onSearch} />
        </If>
        {/* the other build shown beside this one (src/pro/registry.ts): its item of the slot */}
        <If when={buildOverlay()?.itemSlot}>{(part) => part()(props.row.name)}</If>
      </View>
    </ItemHover>
  );
}

/** An item of the build's list: its name in its rarity's colour, and its base. */
function ItemRow(props: { item: ItemInfo; equipped: boolean; selected: boolean; onPress: () => void }) {
  return (
    <ItemHover id={props.item.id} rarity={rarityOf(props.item.rarity)} class="flex-row items-center gap-1">
      <Row choose selected={props.selected} onPress={props.onPress} label={tr(props.item.name)} class="flex-1">
        <ItemArt item={props.item} size={24} />
        <View class="flex-1 flex-row items-center gap-2">
          <Text class={`shrink truncate ${RARITY_TEXT[rarityOf(props.item.rarity)]}`}>{itemTitle(props.item)}</Text>
          <If when={props.item.title && props.item.base}>
            <Text variant="caption" tone="muted" class="flex-1 truncate">
              {tr(props.item.base)}
            </Text>
          </If>
        </View>
        <If when={props.equipped}>
          <Badge label={s("equipped")} tone="primary" />
        </If>
      </Row>
      <CopyName english={marketName(props.item)} kind={marketKind(props.item)} />
    </ItemHover>
  );
}

/** The chosen slot or item. A slot: POB's drop-down of it, its flask check box, and the items it takes, each compared
 * with it in POB's tooltip when pointed at or focused (as hovering POB's drop-down does). An item: where it is, POB's
 * "equip" (EquipItemInSet) and the slots that take it. Below, the item as POB's tooltip draws it. */
function Detail(props: {
  data: ItemsData;
  item?: ItemInfo;
  slot?: SlotInfo;
  shown?: ItemInfo;
  onPreview: (id: number | null) => void;
  itemOf: (id: number) => ItemInfo | undefined;
  lines?: TipLine[];
  compares?: Compare[];
  header?: GameTipHeader;
  equippedIn: SlotInfo[];
  onSearch: (slot: SlotInfo) => void;
}) {
  // built anew for each choice: it starts clear and fades in on the next frame
  const visible = signal(false);
  requestAnimationFrame(() => visible.set(true));

  // the items of the slot's drop-down, "None" left out
  const candidates = (slot: SlotInfo) => (slot.ids ?? []).filter((id) => id > 0).map((id) => props.itemOf(id)).filter((x): x is ItemInfo => !!x);
  // the shown slots whose drop-down offers this item
  const fitting = () => {
    const it = props.item;
    if (!it) return [];
    return props.data.slots.filter((x) => x.itemId !== it.id && (x.ids ?? []).includes(it.id)).map((x) => ({ value: x.name, title: slotLabel(x) }));
  };
  // POB's double-click puts it in its primary slot: offered unless it is there already
  const canEquip = () => {
    const it = props.item;
    if (!it?.equipSlot) return false;
    return props.data.slots.find((x) => x.name === it.equipSlot)?.itemId !== it.id;
  };

  return (
    <View class={`gap-3 ${FADE}`} classList={{ "opacity-0": !visible() }}>
      <If when={props.item || props.slot} else={<Text tone="muted" class="pt-8 text-center">{s("pick")}</Text>}>
        <If when={props.slot}>
          {(slot) => (
            <View class="gap-2">
              <View class="flex-row items-center gap-2">
                <Text variant="heading" class="flex-1">
                  {slotLabel(slot())}
                </Text>
                <If when={itemSearchDialog()}>
                  <Button size="md" icon="search" label={s("market")} tooltip={s("marketHint")} onPress={() => props.onSearch(slot())} />
                </If>
              </View>
              <SlotSelect slot={slot()} itemOf={props.itemOf} label={s("inSlot")} />
              <If when={slot().flask && slot().itemId > 0}>
                <View class="flex-row items-center gap-2">
                  <Checkbox hideLabel checked={slot().active} disabled={build.busy()} label={s("flaskActive")} onChange={(on) => void setFlask(slot().name, on)} />
                  <Text>{s("flaskActive")}</Text>
                </View>
              </If>
              <If when={candidates(slot()).length}>
                <View class="gap-1 pt-1">
                  <Text variant="label" tone="muted">
                    {s("candidates")}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {s("compareHint")}
                  </Text>
                  <View class="gap-0.5" onMouseLeave={() => props.onPreview(null)}>
                    <Each of={candidates(slot())} key={(it) => it.id}>
                      {(it) => (
                        <View
                          onMouseEnter={() => props.onPreview(it().id)}
                        >
                          <ItemHover id={it().id} rarity={rarityOf(it().rarity)} slot={slot().name}>
                            <Row
                              selected={slot().itemId === it().id}
                              onPress={() => void equip(slot(), it().id)}
                              label={tr(it().name)}
                              hint={s("compareHint")}
                            >
                              <ItemArt item={it()} size={24} />
                              <Text class={`flex-1 truncate ${RARITY_TEXT[rarityOf(it().rarity)]}`}>{tr(it().name)}</Text>
                              <If when={slot().itemId === it().id}>
                                <Badge label={s("equipped")} tone="primary" />
                              </If>
                            </Row>
                          </ItemHover>
                        </View>
                      )}
                    </Each>
                  </View>
                </View>
              </If>
            </View>
          )}
        </If>
        <If when={props.slot ? undefined : props.item}>
          {(it) => (
            <View class="gap-2">
              <Text variant="caption" tone="muted">
                {props.equippedIn.length ? `${s("equippedIn")}: ${props.equippedIn.map(slotLabel).join(", ")}` : s("notEquipped")}
              </Text>
              <View class="flex-row items-center gap-2">
                <Button size="md" icon="copy" label={t("copyName")} onPress={() => void copyName(marketName(it()), marketKind(it()))} />
                <If when={canEquip()}>
                  <Button variant="primary" size="md" label={s("equip")} disabled={build.busy()} onPress={() => void equipItem(it().id)} />
                </If>
                <If when={fitting().length}>
                  <Select
                    class="flex-1"
                    label={s("equipIn")}
                    placeholder={s("equipIn")}
                    value={null}
                    onChange={(name) => {
                      const slot = props.data.slots.find((x) => x.name === name);
                      if (slot) void equip(slot, it().id);
                    }}
                    options={fitting()}
                  />
                </If>
              </View>
            </View>
          )}
        </If>
        <If when={props.shown}>
          {(it) => (
            <View class="gap-3">
              <GameArt
                name={it().title ?? it().name}
                base={it().base}
                unique={rarityOf(it().rarity) === "unique"}
                size={141}
                cell={47}
                class="self-center"
              />
              <If when={props.lines} else={<Text tone="muted">{s("reading")}</Text>}>
                <View class="gap-2">
                  <ItemCard lines={props.lines ?? []} header={props.header} />
                  <If when={props.compares?.length}>
                    <StatCompare compares={props.compares ?? []} />
                  </If>
                </View>
              </If>
            </View>
          )}
        </If>
        <If when={props.slot && buildOverlay()?.itemDetail}>{(part) => part()(props.slot!.name)}</If>
      </If>
    </View>
  );
}

/** An item of a slot's drop-down: its picture and name in its rarity's colour; pointed at, POB's tooltip of it for the
 * slot, its stat comparison included (what hovering POB's drop-down shows). */
function SlotChoice(props: { slot: string; item?: ItemInfo; title: string }) {
  return (
    <If when={props.item} else={<Text class="text-sm" tone="muted">{props.title}</Text>}>
      {(it) => (
        <ItemHover class="flex-1" id={it().id} rarity={rarityOf(it().rarity)} slot={props.slot}>
          <View class="flex-row items-center gap-2">
            <ItemArt item={it()} size={24} />
            <Text class={`flex-1 text-sm truncate ${RARITY_TEXT[rarityOf(it().rarity)]}`}>{props.title}</Text>
          </View>
        </ItemHover>
      )}
    </If>
  );
}
