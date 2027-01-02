// The Items page of POBT's build editor: Path of Building's Items tab as the game's inventory. The gear on the body is
// the page's centre and takes all the room it is given; the build's items are its stash beside it, dragged onto the
// slots; at the other side, what is chosen, the item being edited, or POB's databases of items. Everything goes
// through POB's own item code (service/items.lua).
import { Clipboard, effect, type InputRef, Keyboard, keymap, resource, Scroll, signal, untracked, View } from "nsh";
import type { Item } from "../../ui/context-menu";
import { Button, ButtonGroup, Empty, ProgressBar, Segmented, Text } from "../../ui";
import { page } from "../BuildEditor";
import { onTarget } from "../goto";
import { build, change, service } from "../session";
import { itemSearchDialog } from "../../pro/registry";
import { Database } from "./items/Database";
import { editDb, editItem, type Editor, type ItemInfo, openWindow, readEditor, readItems, setFlask, setWeaponSet, type SlotInfo } from "./items/data";
import { Equipment } from "./items/Equipment";
import { ItemActions, ItemDetail } from "./items/ItemDetail";
import { ItemEditor } from "./items/ItemEditor";
import { ItemSets } from "./items/ItemSets";
import { ItemWindow, type WindowRequest } from "./items/ItemWindow";
import { attempt, type Dragged, dragFits, dropOn, itemMenu, slotLabel } from "./items/moves";
import { Tool } from "./items/ornament";
import { PasteItem } from "./items/PasteItem";
import { rs } from "./items/regex-strings";
import { us } from "./items/rune-strings";
import { Runes } from "./items/Runes";
import { Stash } from "./items/Stash";
import { StashRegex } from "./items/StashRegex";
import { s } from "./items/strings";

type Selection = { slot: string } | { item: number } | null;
type Pane = "item" | "stash" | "find";

/** The bag's name for an item that is in no socket, in place of a slot's. */
const LOOSE = "item:";
const looseId = (name: string) => (name.startsWith(LOOSE) ? Number(name.slice(LOOSE.length)) : 0);

export function ItemsPage() {
  const selection = signal<Selection>(null);
  const pane = signal<Pane>("item");
  /** The slot items are looked for, in the stash and the databases. */
  const wanted = signal<string | null>(null);
  const editing = signal<{ start: Editor; slot?: string; n: number } | null>(null);
  const pasting = signal<{ text: string } | null>(null);
  // one of POB's windows ("Craft item...", "Create custom..."), asked for anew each press
  const making = signal<WindowRequest | null>(null);
  let count = 0;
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
  const itemOf = (id: number): ItemInfo | undefined => (id > 0 ? d()?.items.find((i) => i.id === id) : undefined);
  const slotOf = (name: string | null | undefined) => (name ? d()?.slots.find((x) => x.name === name) : undefined);
  // an item chosen in the command palette: its slot, else the item
  onTarget("items", (t) => choose(t.slot ? { slot: t.slot } : t.item ? { item: t.item } : null), () => !!data());

  const choose = (sel: Selection) => {
    selection.set(sel);
    pane.set("item");
  };
  // what is chosen, while the build still has it; else the first slot with an item, else the first item
  const selected = (): { item?: ItemInfo; slot?: SlotInfo } => {
    const sel = selection();
    if (sel) {
      if ("slot" in sel) {
        const slot = slotOf(sel.slot);
        if (slot) return { slot, item: itemOf(slot.itemId) };
      } else {
        const item = itemOf(sel.item);
        if (item) return { item };
      }
    }
    const slot = d()?.slots.find((x) => x.itemId > 0);
    return slot ? { slot, item: itemOf(slot.itemId) } : { item: d()?.items[0] };
  };

  // another build: nothing of the last one's
  effect(() => {
    if (build.open()) return;
    untracked(() => {
      selection.set(null);
      wanted.set(null);
      editing.set(null);
    });
  });

  const find = (slot: SlotInfo) => {
    selection.set({ slot: slot.name });
    wanted.set(slot.name);
    pane.set("find");
  };
  const start = (work: Promise<Editor | null>, slot?: string) =>
    void attempt(work).then((e) => {
      if (!e) return;
      editing.set({ start: e, slot, n: ++count });
      pane.set("item");
    });
  const edit = (id: number) => start(editItem(id));
  const stopEditing = () => editing.set(null);
  const open = (what: "craft" | "custom") => making.set({ n: ++count, open: () => openWindow(what) });
  /** A window of POB's closed: what it made goes to the editor (or went into the build already). */
  const made = async () => {
    const e = await attempt(readEditor());
    if (e) start(Promise.resolve(e), wanted() ?? undefined);
    else {
      editing.set(null);
      await change("items.editor");
    }
  };
  const paste = (text: string) => {
    editing.set(null);
    pasting.set({ text });
  };
  const add = (): Item[] => [
      { label: s("craft"), onSelect: () => open("craft") },
      { label: s("fromText"), onSelect: () => (editing.set(null), open("custom")) },
      { label: s("paste"), onSelect: () => paste("") },
    ];

  const market = () => (itemSearchDialog() ? (slot: SlotInfo) => searching.set(slot) : undefined);
  const menu = (it: ItemInfo, at: { x: number; y: number }, slot?: SlotInfo) =>
    itemMenu(at, it, d()?.slots ?? [], { edit, select: (id) => choose({ item: id }), find, market: market() }, slot);

  // Dragging. The slots and the page itself hear a drag over them: what is dragged is known from the first of them
  // on, and is gone a moment after the last let go of it (dropped, cancelled, or off the page).
  const dragged = signal<Dragged | null>(null);
  let over = 0;
  const enter = (v: unknown) => {
    over++;
    dragged.set(v as Dragged);
  };
  const leave = () => {
    over = Math.max(0, over - 1);
    setTimeout(() => over === 0 && dragged.set(null), 80);
  };
  const drop = (v: unknown, slot?: string) => {
    over = 0;
    dragged.set(null);
    if (!slot) return;
    const item = v as Dragged;
    void dropOn(item, slot).then(() => choose({ slot }));
  };
  // Ctrl held as an item is picked up places a copy
  const ctrl = signal(false);
  const copies = (on: boolean) => on !== ctrl() && !dragged() && ctrl.set(on);

  // The keys of the page, while it is the one shown
  const search: { stash?: InputRef; find?: InputRef } = {};
  const shown = pane;
  effect(() => {
    if (page() !== "items" || !build.open()) return;
    return keymap.bind(
      {
        "mod+f": () => {
          if (shown() === "find") return search.find?.focus();
          pane.set("stash");
          setTimeout(() => search.stash?.focus(), 0);
        },
        "mod+v": () => void Clipboard.readText().then((text) => text.trim() && paste(text)),
      },
      { when: "notEditing" },
    );
  });

  const tools = () => [
    { icon: "plus" as const, label: s("newItem"), menu: add, testID: "new-item" },
    { icon: "clipboard" as const, label: s("paste"), onPress: () => paste(""), testID: "paste-item" },
    ...(service.game() === "poe2" ? [{ icon: "gem" as const, label: us("open"), onPress: () => runes.set(true) }] : []),
    { icon: "wand-sparkles" as const, label: rs("open"), onPress: () => regexFor.set({ base: selected().item?.base ?? undefined, n: ++count }) },
  ];

  const stash = () => (
    <Stash
      data={d()!}
      selected={selected().slot ? undefined : selected().item?.id}
      slot={wanted() ?? undefined}
      dragging={!!dragged()}
      copying={ctrl()}
      searchRef={(r) => (search.stash = r)}
      onSelect={(id) => choose({ item: id })}
      onMenu={(it, at) => menu(it, at)}
    />
  );

  return (
    <View class="flex-1">
      <If when={build.open()} else={<Empty class="flex-1" title={s("loading")} />}>
        <If when={data.error()}>
          <View class="border-b border-border bg-destructive/10 px-4 py-2">
            <Text tone="destructive">{`${s("failed")}: ${String(data.error())}`}</Text>
          </View>
        </If>
        <If when={d()} else={<Empty class="flex-1" title={data.error() ? s("failed") : s("loading")} />}>
          <View
            class="min-h-0 flex-1 flex-row"
            onMouseMove={(e) => copies(e.modifiers.control)}
            onDragEnter={(e) => enter(e.value)}
            onDragLeave={leave}
            onDrop={(e) => drop(e.value)}
          >
            <View class="w-[56%] min-w-0 max-w-[784px] shrink">
              {/* what is worn, and what brings an item in */}
              <View class="h-10 flex-row items-center gap-1.5 border-b border-border px-3">
                <ItemSets sets={d()?.sets} />
                <If when={slotOf(wanted())}>
                  {(slot) => (
                    <View class="h-[26px] min-w-0 shrink flex-row items-center gap-2 rounded border border-input pl-2">
                      <Text class="shrink truncate text-xs">{`${s("forSlot")} ${slotLabel(slot())}`}</Text>
                      <Tool icon="x" label={s("anySlot")} onPress={() => wanted.set(null)} />
                    </View>
                  )}
                </If>
                <View class="min-w-0 flex-1 items-end">
                  <If when={build.busy() || data.loading()}>
                    <ProgressBar value={null} class="w-16" />
                  </If>
                </View>
                <ButtonGroup label={s("newItem")} items={tools()} />
              </View>
              <View class="relative min-h-0 flex-1 overflow-hidden bg-game-tip">
                {/* out of the flow: what is as wide as the room must not hold the room open as the window narrows */}
                <View class="absolute inset-0">
                  <Scroll class="flex-1" contentClass="p-3">
                    <Equipment
                      game={service.game() ?? "poe1"}
                      loose={d()!.items.filter((it) => !it.used && /Jewel/.test(`${it.type} ${it.equipSlot}`)).map((it) => ({ slot: `${LOOSE}${it.id}`, label: it.name, item: it, loose: it.equipSlot ?? "", active: false }))}
                      cells={d()!.slots.map((x) => ({ slot: x.name, label: slotLabel(x), item: itemOf(x.itemId), sockets: x.sockets, flask: x.flask, active: x.flask ? x.active : undefined }))}
                      weaponSet={d()?.weaponSet ?? 1}
                      weaponSets={d()?.weaponSets}
                      onWeaponSet={(set) => void setWeaponSet(set)}
                      selected={selected().slot?.name ?? (selected().item ? `${LOOSE}${selected().item!.id}` : undefined)}
                      onPress={(name) => {
                        Keyboard.dismiss(); // Mod+V then pastes an item, not text into the search
                        if (looseId(name)) return choose({ item: looseId(name) });
                        const slot = slotOf(name);
                        if (!slot) return;
                        if (slot.itemId > 0) choose({ slot: name });
                        else find(slot);
                      }}
                      onOpen={(name) => looseId(name) ? edit(looseId(name)) : slotOf(name) && edit(slotOf(name)!.itemId)}
                      onActive={(name, on) => void setFlask(name, on)}
                      onMenu={(name, at) => {
                        const slot = slotOf(name);
                        const item = itemOf(looseId(name) || (slot?.itemId ?? 0));
                        if (item) menu(item, at, slot);
                      }}
                      drag={{
                        valueOf: (c) => (c.item ? ({ kind: "item", id: c.item.id, from: c.loose === undefined ? c.slot : undefined, copy: ctrl() } satisfies Dragged) : undefined),
                        dragged,
                        takes: (v, slot) => dragFits(v as Dragged, slotOf(slot)),
                        enter,
                        leave,
                        drop,
                      }}
                    />
                  </Scroll>
                </View>
              </View>
            </View>
            <View class="min-w-[340px] flex-1 border-l border-border">
              <If
                when={editing()}
                else={
                  <>
                    <View class="h-10 flex-row items-center gap-3 border-b border-border px-3">
                      <Segmented
                        label={s("detail")}
                        value={shown()}
                        onChange={(p) => pane.set(p as Pane)}
                        items={[
                          { value: "item", label: s("detail"), testID: "pane-item" },
                          { value: "stash", label: s("stash"), testID: "pane-stash" },
                          { value: "find", label: s("database"), testID: "pane-find" },
                        ]}
                      />
                      <If when={shown() === "item"}>
                        <ItemActions data={d()!} item={selected().item} slot={selected().slot} onSelect={choose} onEdit={edit} onFind={find} onMarket={(slot) => searching.set(slot)} />
                      </If>
                    </View>
                    <If when={shown() === "stash"}>{stash()}</If>
                    <If when={shown() === "item"}>
                      <If
                        when={selected().item || selected().slot}
                        else={<Empty class="flex-1" title={s("noItems")} description={s("startHint")} action={<Button label={s("database")} onPress={() => pane.set("find")} />} />}
                      >
                        <ItemDetail
                          data={d()!}
                          item={selected().item}
                          slot={selected().slot}
                          dragging={!!dragged()}
                          onSelect={choose}
                          onFind={find}
                          onMenu={(it, at) => menu(it, at)}
                        />
                      </If>
                    </If>
                    {/* kept while another tab shows, with its search and its place */}
                    <View class={shown() === "find" ? "min-h-0 flex-1" : "hidden"}>
                      <Database
                        data={d()!}
                        slot={wanted() ?? undefined}
                        open={shown() === "find" && page() === "items"}
                        dragging={!!dragged()}
                        searchRef={(r) => (search.find = r)}
                        onAdded={(id) => choose({ item: id })}
                        onEdit={(it) => start(editDb(it.id), wanted() ?? undefined)}
                        onMarket={itemSearchDialog() ? (name) => searching.set(slotOf(name) ?? null) : undefined}
                      />
                    </View>
                  </>
                }
              >
                <Each of={[editing()!]} key={(e) => e.n}>
                  {(e) => (
                    <ItemEditor
                      start={e().start}
                      slot={e().slot}
                      onClose={stopEditing}
                      onSaved={(id) => {
                        stopEditing();
                        choose({ item: id });
                      }}
                    />
                  )}
                </Each>
              </If>
            </View>
          </View>
        </If>
        <ItemWindow request={making()} onClose={() => making.set(null)} onDone={() => void made()} />
        <If when={itemSearchDialog()}>
          {(dialog) => {
            const Search = dialog();
            return <Search slot={searching() ? { name: searching()!.name, label: slotLabel(searching()!) } : null} onClose={() => searching.set(null)} />;
          }}
        </If>
        <Runes open={runes()} onClose={() => runes.set(false)} />
        <StashRegex request={regexFor()} onClose={() => regexFor.set(null)} />
        <PasteItem open={!!pasting()} text={pasting()?.text} onClose={() => pasting.set(null)} onAdded={(id) => choose({ item: id })} />
      </If>
    </View>
  );
}
