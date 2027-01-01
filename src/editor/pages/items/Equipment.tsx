// The build's gear on the game's own equipment panel (src/ui/game/GearBoard.tsx): each item whole in its slot with its
// sockets and what is in them. What has no place on the body (a jewel, a graft) goes in a tray under it or, on the Items
// page, its jewels in a bag. All is laid out in parts of the panel, so that it follows its place at once.
import { Image, resource, View } from "nsh";
import { Button } from "nsh/base";
import { Pob } from "pobt/native";
import { Icon, type IconName, WASH } from "../../../ui";
import { Bag, type GemSocket, GearBoard, type Part, part, placeOf, Socket, SocketLayer } from "../../../ui/game";
import { type ArtQuery, artUrls, GameArt } from "../../art";
import { tr } from "../../i18n";
import { build, type Game, service } from "../../session";
import { type ItemInfo, type ItemSocket, type Rarity, rarityOf, type WeaponSet } from "./data";
import { ItemHover } from "./ItemHover";
import { artOfItem, augmentArt } from "./ItemTip";
import { RECESS, twice } from "./ornament";
import { s } from "./strings";

/** A slot of the panel: POB's name of it, its label, and what it holds. */
export type GearCell = { slot: string; label: string; item?: ItemInfo; flask?: boolean; active?: boolean; sockets?: ItemSocket[]; /** Not worn: the slot it would go in, which it is compared with. */ loose?: string };

/** What the slots do with an item dragged over them (the Items page's): `dragged` while one is. */
export type GearDrag = {
  /** What a slot's own item carries when it is dragged out. */
  valueOf: (cell: GearCell) => unknown;
  dragged: () => unknown;
  /** Whether `slot` takes the item dragged. */
  takes: (value: unknown, slot: string) => boolean;
  enter: (value: unknown) => void;
  leave: () => void;
  drop: (value: unknown, slot: string) => void;
};

/** The widest the panel is drawn, however much room there is: past it the game's pictures of items only blur. */
const LARGEST = 620;
/** On its own page, with the bag under it. */
const LARGEST_PAGE = 760;
/** A tray cell's side. */
const TRAY = 44;

/** A slot's name without its weapon set ("Weapon 1 Swap": "Weapon 1"). */
const plainSlot = (slot: string) => (/^Weapon [12]\b/.test(slot) && !/Socket/.test(slot) ? slot.slice(0, 8) : slot);

/** The slots shown whether or not they hold something. */
const ALWAYS: Record<Game, string[]> = {
  poe1: ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt", "Flask 1", "Flask 2", "Flask 3", "Flask 4", "Flask 5"],
  poe2: ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt", "Flask 1", "Flask 2"],
};

/** An empty slot's picture: a faint drawing of what goes there, by POB's slot name, in the box an item's takes. */
export function SlotIcon(props: { slot: string; size: number; large?: boolean }) {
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
      <Icon name={name()} size={props.large ? "xl" : "sm"} tone="trim" />
    </View>
  );
}

/** Each picture's size in pixels, by its file. */
const sizes = new Map<string, [number, number]>();
function pixelsOf(uri: string): [number, number] {
  const known = sizes.get(uri);
  if (known) return known;
  const size = JSON.parse(Pob.artSize(uri)) as [number, number];
  if (size[0] && size[1]) sizes.set(uri, size);
  return size;
}

/** An item's picture whole inside its place, `w` by `h` in any measure, never cut: as large as the room allows for an item `across` by `down`
 * inventory cells (a slot's largest), a smaller one in proportion. */
function NicheArt(props: { art: ArtQuery; game: Game; w: number; h: number; across: number; down: number }) {
  const picture = resource(
    () => artUrls([props.art])[0],
    (url) => (url ? Pob.artPicture(url) : Promise.resolve("")),
  );
  const size = (): { width: Part; height: Part } | undefined => {
    const uri = picture();
    if (!uri) return undefined;
    const [w, h] = pixelsOf(uri);
    if (!w || !h) return { width: "100%", height: "100%" };
    // the pixels of a cell in each game's pictures
    const cell = props.game === "poe2" ? 105 : 78;
    const across = Math.round(w / cell) || 1;
    const down = Math.round(h / cell) || 1;
    const unit = Math.min(props.w / Math.max(props.across, across), props.h / Math.max(props.down, down));
    const box = { w: across * unit, h: down * unit };
    const fit = Math.min(box.w / w, box.h / h);
    return { width: part(w * fit, props.w), height: part(h * fit, props.h) };
  };
  return <If when={size()}>{(box) => <Image src={picture() ?? ""} style={{ ...box(), objectFit: "contain" }} accessibilityLabel={props.art.name} />}</If>;
}

/** A slot's largest item, in inventory cells. */
function shapeOf(slot: string): [number, number] {
  const n = plainSlot(slot);
  if (/^Weapon [12]$/.test(n)) return [2, 4];
  if (n === "Body Armour") return [2, 3];
  if (n === "Belt") return [2, 1];
  if (/^(Helmet|Gloves|Boots)$/.test(n)) return [2, 2];
  if (/^Flask/.test(n)) return [1, 2];
  return [1, 1];
}

type CellProps = {
  game: Game;
  /** In the tray: with an edge of its own, no slot of the panel's being under it. */
  tray?: boolean;
  /** In the bag: on the cells drawn under it. */
  bag?: boolean;
  cell: GearCell;
  /** Its proportions, in any measure; it fills its place. */
  w: number;
  h: number;
  selected?: boolean;
  onPress?: (slot: string) => void;
  onOpen?: (slot: string) => void;
  onActive?: (slot: string, on: boolean) => void;
  onMenu?: (slot: string, at: { x: number; y: number }) => void;
  drag?: GearDrag;
};

function Cell(props: CellProps) {
  const item = () => props.cell.item;
  const rarity = () => rarityOf(item()?.rarity);
  const shape = () => shapeOf(props.cell.loose ?? props.cell.slot);
  const dragged = () => props.drag?.dragged() ?? null;
  const takes = () => dragged() !== null && !!props.drag?.takes(dragged(), props.cell.slot);
  const choose = () => props.onPress?.(props.cell.slot);
  const press = twice(choose, () => (item() && props.onOpen ? props.onOpen(props.cell.slot) : choose()));
  const toggles = () => !!props.onActive && !!props.cell.flask && !!item();
  return (
    <ItemHover class="size-full" id={dragged() === null ? item()?.id : undefined} rarity={rarity()} slot={props.cell.loose ?? props.cell.slot}>
      <View
        class="relative size-full data-dragging:opacity-40"
        style={{ opacity: dragged() !== null && !takes() ? 0.4 : undefined }}
        dragValue={item() && props.drag ? props.drag.valueOf(props.cell) : undefined}
        dragPreview={<If when={item()}>{(it) => <DragArt item={it()} shape={shape()} />}</If>}
        canDrop={props.drag ? (v) => props.drag!.takes(v, props.cell.slot) : undefined}
        onDragEnter={props.drag ? (e) => props.drag!.enter(e.value) : undefined}
        onDragLeave={props.drag ? () => props.drag!.leave() : undefined}
        onDrop={props.drag ? (e) => props.drag!.drop(e.value, props.cell.slot) : undefined}
        onContextMenu={props.onMenu ? (e) => props.onMenu!(props.cell.slot, e.pagePosition) : undefined}
      >
        <Button
          disabled={!props.onPress}
          selected={props.selected}
          onPress={press}
          accessibilityLabel={`${tr(props.cell.label)}: ${item() ? tr(item()!.name) : s("empty")}`}
          testID={`slot-${props.cell.slot}`}
          class={`flex-1 items-center justify-center overflow-hidden rounded-[2px] border ${WASH} hover:bg-white/5 selected:border-gold focus-visible:ring-2 focus-visible:ring-ring ${takes() ? "border-gold" : props.tray ? "border-input bg-background" : "border-transparent"}`}
          style={props.tray ? { boxShadow: RECESS } : undefined}
        >
          <If when={takes()}>
            <View class="pointer-events-none absolute inset-0 bg-gold/15" />
          </If>
          <If when={item()} else={<If when={props.tray}><SlotIcon slot={props.cell.slot} size={TRAY * 0.6} /></If>}>
            {(it) => (
              // a flask not in use is dimmed
              <View class="absolute inset-0.5 items-center justify-center" style={{ opacity: props.cell.active === false ? 0.4 : 1 }}>
                <NicheArt art={artOfItem(it())} game={props.game} w={props.w} h={props.h} across={shape()[0]} down={shape()[1]} />
              </View>
            )}
          </If>
        </Button>
        <If when={item() && props.cell.sockets?.length}>
          <Sockets sockets={props.cell.sockets!} cells={shape()} w={props.w} h={props.h} />
        </If>
        <If when={toggles()}>
          <View class="absolute inset-x-0 -bottom-1 items-center" style={{ pointerEvents: "box-none" }}>
            <Button
              role="switch"
              disabled={build.busy()}
              onPress={() => props.onActive?.(props.cell.slot, !props.cell.active)}
              accessibilityLabel={`${tr(props.cell.label)} ${s("active")}: ${props.cell.active ? "✓" : "✗"}`}
              testID={`active-${props.cell.slot}`}
              class="group size-5 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring"
            >
              <View
                class={`size-2 rounded-full border ${WASH} group-hover:border-gold ${props.cell.active ? "border-gold bg-gold" : "border-trim bg-game-tip"}`}
                style={{ boxShadow: props.cell.active ? "0 0 8px rgba(255,214,140,0.55)" : undefined }}
              />
            </Button>
          </View>
        </If>
      </View>
    </ItemHover>
  );
}

const TONE = { R: "red", G: "green", B: "blue", W: "white", A: "white" } as const;

/** An item's sockets as the page's components draw them. */
export const gemSockets = (list: ItemSocket[]): GemSocket[] =>
  list.map((x) => ({
    tone: TONE[x.color ?? "W"],
    linked: x.linked,
    label: x.gem ? tr(x.gem.name) : undefined,
    off: x.gem?.off,
    icon: x.gem ? () => <GameArt name={x.gem!.name} id={x.gem!.art} fit={{ w: "100%", h: "100%" }} /> : undefined,
  }));

/** What is set in the item: PoE1's gems in their linked sockets, PoE2's runes. */
function Sockets(props: { sockets: ItemSocket[]; cells: [number, number]; w: number; h: number }) {
  const unit = () => Math.min(props.w / props.cells[0], props.h / props.cells[1]);
  // PoE2's: side by side in twos; the pictures have room around the stone
  const across = () => (props.cells[0] === 1 || props.sockets.length === 1 ? 1 : 2);
  const rows = () => Math.ceil(props.sockets.length / across());
  const side = 0.78;
  const at = (n: number) => {
    const row = Math.floor(n / across());
    const inRow = Math.min(across(), props.sockets.length - row * across());
    const x = props.cells[0] / 2 + ((n % across()) - (inRow - 1) / 2) * 0.7 - side / 2;
    const y = props.cells[1] / 2 + (row - (rows() - 1) / 2) * 0.7 - side / 2;
    return { left: part(x, props.cells[0]), top: part(y, props.cells[1]), width: part(side, props.cells[0]), height: part(side, props.cells[1]) };
  };
  return (
    <View class="pointer-events-none absolute inset-0 items-center justify-center">
      <View style={{ width: part(unit() * props.cells[0], props.w), height: part(unit() * props.cells[1], props.h) }}>
        <If
          when={props.sockets[0]?.color}
          else={
            <Each of={props.sockets}>
              {(x, n) => (
                <View class="absolute" style={at(n())}>
                  <If when={x().rune} else={<Socket kind="empty" />}>
                    {(rune) => augmentArt(rune())}
                  </If>
                </View>
              )}
            </Each>
          }
        >
          <SocketLayer cells={props.cells} sockets={gemSockets(props.sockets)} />
        </If>
      </View>
    </View>
  );
}

/** An item's picture as it follows the pointer. */
export function DragArt(props: { item: Pick<ItemInfo, "name" | "title" | "base" | "rarity">; shape?: [number, number] }) {
  const [across, down] = props.shape ?? [2, 2];
  return (
    <View class="items-center justify-center" style={{ width: across * 44, height: down * 44, marginLeft: -across * 22, marginTop: -down * 22 }}>
      <NicheArt art={artOfItem(props.item)} game={service.game() ?? "poe1"} w={across * 44} h={down * 44} across={across} down={down} />
    </View>
  );
}

/** The panel, as wide as its place up to LARGEST, and what has no place on it: in a tray of pictures under it, or
 * (`loose`: the jewels in no socket, dimmed) in a bag under it with those. `onPress` chooses a slot; without it the panel only shows. `empty`:
 * the slots that hold nothing are shown there too. */
export function Equipment(props: {
  game: Game;
  cells: GearCell[];
  weaponSet: WeaponSet;
  weaponSets?: number;
  onWeaponSet?: (set: WeaponSet) => void;
  selected?: string;
  onPress?: (slot: string) => void;
  /** A double click on a slot's item. */
  onOpen?: (slot: string) => void;
  onActive?: (slot: string, on: boolean) => void;
  onMenu?: (slot: string, at: { x: number; y: number }) => void;
  drag?: GearDrag;
  empty?: boolean;
  loose?: GearCell[];
}) {
  const charms = () => Math.max(0, ...props.cells.map((c) => Number(/^Charm (\d)$/.exec(c.slot)?.[1] ?? 0)));
  // the slots by the panel's names, whichever weapon set is in use
  const placed = () => {
    const have = new Map(props.cells.map((c) => [plainSlot(c.slot), c] as const));
    const names = new Set([...ALWAYS[props.game], ...have.keys()]);
    return [...names].filter((name) => placeOf(props.game, name, charms())).map((name) => {
      const cell = have.get(name) ?? { slot: name, label: name };
      return { slot: name, cell, rarity: cell.item ? rarityOf(cell.item.rarity) : undefined };
    });
  };
  const rest = () => {
    const cells = props.cells.filter((c) => (c.item || props.empty) && !placeOf(props.game, plainSlot(c.slot), charms()));
    // those that hold something first
    return [...cells.filter((c) => c.item), ...cells.filter((c) => !c.item)];
  };
  const common = () => ({ onPress: props.onPress, onOpen: props.onOpen, onMenu: props.onMenu, drag: props.drag });
  return (
    <View class="w-full items-center gap-2" style={{ maxWidth: props.loose ? LARGEST_PAGE : LARGEST }}>
      <GearBoard
        game={props.game}
        charms={charms()}
        set={props.weaponSet - 1}
        sets={Math.max(2, props.weaponSets ?? 2)}
        onSet={(n) => props.weaponSet !== n + 1 && !build.busy() && props.onWeaponSet?.((n + 1) as WeaponSet)}
        slots={placed()}
        cell={(p, box) => (
          <Cell game={props.game} cell={p().cell} w={box.w} h={box.h} selected={props.selected === p().cell.slot} onActive={props.onActive} {...common()} />
        )}
      />
      <If
        when={props.loose}
        else={
          <If when={rest().length}>
            <View class="w-full flex-row flex-wrap justify-center gap-1.5 p-2">
              <Each of={rest()} key={(c) => c.slot}>
                {(c) => (
                  <View class="shrink-0" style={{ width: TRAY, height: TRAY }}>
                    <Cell tray game={props.game} cell={c()} w={TRAY} h={TRAY} selected={props.selected === c().slot} {...common()} />
                  </View>
                )}
              </Each>
            </View>
          </If>
        }
      >
        {(loose) => {
          const size = (c: GearCell): [number, number] => (c.loose ? shapeOf(c.loose) : [1, 1]);
          return (
            <Bag
              items={[...rest(), ...loose()]}
              size={size}
              rows={3}
              cell={(c) => <Cell bag game={props.game} cell={c()} w={size(c())[0] * TRAY} h={size(c())[1] * TRAY} selected={props.selected === c().slot} {...common()} />}
            />
          );
        }}
      </If>
    </View>
  );
}
