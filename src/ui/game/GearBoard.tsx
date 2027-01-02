// The equipment window: each game's own panel (from the player's client) with what is worn laid on its slots, as wide as
// its place: everything on it is laid out in parts of the panel, so it follows its place with no script run. The slots' places are the art's, in the pixels of its large version. Without a client, the slots are
// framed over POBT's own ground. What a slot holds, and what a press or a pointer on it does, is the page's.
import { type JSX, Image, Text, View } from "nsh";
import { DISPLAY } from "../launcher";
import { type ArtGame, windowArt } from "./art";

export type Place = { x: number; y: number; w: number; h: number };
export type BoardRarity = "normal" | "magic" | "rare" | "unique";

/** The size of each panel's art. PoE2's has a title's room at its top, left out. */
const BOARD: Record<ArtGame, { w: number; h: number; top: number; full: number; art: string }> = {
  poe1: { w: 1320, h: 988, top: 0, full: 988, art: "4K/InventoryPanelUpperBackground" },
  poe2: { w: 1320, h: 988, top: 40, full: 1028, art: "InventoryPanel/4K/InventoryPanelUpperBackground" },
};
const PLACES: Record<ArtGame, Record<string, Place>> = {
  poe1: {
    "Weapon 1": { x: 128, y: 59, w: 223, h: 433 },
    "Weapon 2": { x: 954, y: 59, w: 223, h: 433 },
    Helmet: { x: 541, y: 33, w: 223, h: 224 },
    "Body Armour": { x: 541, y: 270, w: 223, h: 326 },
    Belt: { x: 541, y: 610, w: 223, h: 117 },
    Gloves: { x: 283, y: 505, w: 223, h: 222 },
    Boots: { x: 800, y: 505, w: 223, h: 222 },
    Amulet: { x: 800, y: 243, w: 117, h: 117 },
    "Ring 1": { x: 387, y: 375, w: 117, h: 117 },
    "Ring 2": { x: 800, y: 375, w: 117, h: 117 },
    "Ring 3": { x: 387, y: 243, w: 117, h: 117 },
  },
  poe2: {
    "Weapon 1": { x: 129, y: 58, w: 226, h: 435 },
    "Weapon 2": { x: 956, y: 58, w: 226, h: 435 },
    Helmet: { x: 542, y: 32, w: 226, h: 225 },
    "Body Armour": { x: 542, y: 269, w: 226, h: 330 },
    Belt: { x: 542, y: 610, w: 226, h: 120 },
    Gloves: { x: 283, y: 506, w: 226, h: 224 },
    Boots: { x: 802, y: 506, w: 226, h: 224 },
    Amulet: { x: 802, y: 243, w: 120, h: 120 },
    "Ring 1": { x: 388, y: 374, w: 120, h: 120 },
    "Ring 2": { x: 802, y: 374, w: 120, h: 120 },
    "Ring 3": { x: 388, y: 243, w: 120, h: 120 },
    "Flask 1": { x: 341, y: 744, w: 105, h: 210 },
    "Flask 2": { x: 859, y: 744, w: 105, h: 210 },
  },
};
for (let n = 0; n < 5; n++) PLACES.poe1[`Flask ${n + 1}`] = { x: 401 + n * 106, y: 750, w: 102, h: 202 };
for (let n = 0; n < 6; n++) PLACES.poe2[`Charm ${n + 1}`] = { x: 495 + (n % 3) * 104, y: 799 + Math.floor(n / 3) * 104, w: 104, h: 100 };

/** Where `slot` (POB's name, of the weapon set in use) is on `game`'s panel. With more than three charms, they start a
 * row higher. */
export function placeOf(game: ArtGame, slot: string, charms = 3): Place | undefined {
  const place = PLACES[game][slot];
  return place && charms > 3 && slot.startsWith("Charm") ? { ...place, y: place.y - 58 } : place;
}
/** The inventory cells of each slot's largest item, across and down. */
export function cellsOf(slot: string): [number, number] {
  if (/^Weapon/.test(slot)) return [2, 4];
  if (slot === "Body Armour") return [2, 3];
  if (slot === "Belt") return [2, 1];
  if (/^(Helmet|Gloves|Boots)$/.test(slot)) return [2, 2];
  return /^Flask/.test(slot) ? [1, 2] : [1, 1];
}

const GLOW: Record<BoardRarity, string> = { normal: "rgba(200,200,200,0.05)", magic: "rgba(96,104,232,0.20)", rare: "rgba(230,214,90,0.13)", unique: "rgba(196,98,40,0.24)" };

export type Part = `${number}%`;
/** `n` as a part of `whole`. */
export const part = (n: number, whole: number): Part => `${(n / whole) * 100}%`;
const spot = (at: Place, on: { w: number; h: number }) => ({ left: part(at.x, on.w), top: part(at.y, on.h), width: part(at.w, on.w), height: part(at.h, on.h) });

function Piece(props: { name: string; at: Place; on: { w: number; h: number } }) {
  return <If when={windowArt(props.name)}>{(src) => <Image src={src()} style={{ position: "absolute", ...spot(props.at, props.on), objectFit: "fill" }} />}</If>;
}

/** The panel, as wide as its place. `slots`: what to lay on it; `cell` draws a slot's content, filling it: `box` is the
 * slot inside its frame and `unit` one inventory cell, in the art's pixels, for what is laid out in parts of them.
 * `sets`: the weapon sets' tabs, `set` the one in use. */
export function GearBoard<S extends { slot: string; rarity?: BoardRarity }>(props: {
  game: ArtGame;
  slots: S[];
  cell: (slot: () => S, box: { w: number; h: number; unit: number }) => JSX.Element;
  charms?: number;
  set?: number;
  sets?: number;
  onSet?: (set: number) => void;
}) {
  const board = () => BOARD[props.game];
  const art = () => windowArt(board().art);
  const placed = () => props.slots.filter((s) => placeOf(props.game, s.slot, props.charms));
  const charms = () => props.charms ?? 0;
  const tabs = () => (props.sets && props.sets > 1 ? [0, 1].flatMap((side) => Array.from({ length: props.sets! }, (_, n) => ({ side, n }))) : []);
  return (
    <View class="overflow-hidden" style={{ width: "100%", aspectRatio: board().w / board().h, backgroundColor: "#0b0b0d" }}>
      <If when={art()} else={<View class="absolute inset-0" style={{ backgroundImage: "radial-gradient(circle at 50% 35%, #2b2a28, #121214 70%)" }} />}>
        {(src) => <Image src={src()} style={{ position: "absolute", left: 0, top: part(-board().top, board().h), width: "100%", height: part(board().full, board().h), objectFit: "fill" }} />}
      </If>
      <If when={props.game === "poe2"}>
        <Piece name="InventoryPanel/4K/InventoryPanelPotionLifeLeft" at={{ x: 312, y: 737, w: 172, h: 232 }} on={board()} />
        <Piece name="InventoryPanel/4K/InventoryPanelPotionManaRight" at={{ x: 831, y: 737, w: 172, h: 232 }} on={board()} />
        <If when={charms() > 3} else={<If when={charms()}><Piece name="InventoryPanel/4K/InventoryPanelCharmSlots3x1" at={{ x: 486, y: 790, w: 340, h: 128 }} on={board()} /></If>}>
          <Piece name="InventoryPanel/4K/InventoryPanelCharmSlots3x2" at={{ x: 486, y: 737, w: 340, h: 232 }} on={board()} />
        </If>
      </If>
      <Each of={tabs()} key={(t: { side: number; n: number }) => `${t.side}${t.n}`}>
        {(t) => {
          const on = () => (props.set ?? 0) === t().n;
          const at = () => ({ x: (t().side ? 1001 : 176) + t().n * 64, y: props.game === "poe2" ? 25 : 14 });
          return (
            <View
              role="button"
              accessibilityLabel={`${t().n + 1}`}
              onPress={() => props.onSet?.(t().n)}
              class="absolute cursor-pointer items-center justify-center"
              style={spot({ ...at(), w: 72, h: 64 }, board())}
            >
              <If
                when={windowArt(`InventoryPanel/4K/InventoryPanelWeaponSwap${t().n + 1}${on() ? "Active" : "Inactive"}`)}
                else={<Text style={{ fontFamily: DISPLAY, fontSize: 14, color: on() ? "#ecd6a4" : "#7d7464" }}>{["I", "II", "III"][t().n]}</Text>}
              >
                {(src) => <Image src={src()} style={{ width: "100%", height: "100%" }} />}
              </If>
            </View>
          );
        }}
      </Each>
      <Each of={placed()} key={(s: S) => s.slot}>
        {(s) => {
          const at = () => placeOf(props.game, s().slot, props.charms)!;
          const small = () => at().w < 150;
          // inside the frame drawn in the art
          const rim = () => (/^(Flask|Charm)/.test(s().slot) ? 2 : small() ? 9 : 11);
          const box = () => ({ w: at().w - 2 * rim(), h: at().h - 2 * rim() });
          const unit = () => {
            const [across, down] = cellsOf(s().slot);
            return Math.min(box().w / across, box().h / down);
          };
          return (
            <View
              class="absolute items-center justify-center"
              style={{
                ...spot({ x: at().x + rim(), y: at().y + rim(), ...box() }, board()),
                borderWidth: art() ? 0 : 1,
                borderColor: "#6b522c",
                backgroundColor: art() ? undefined : "rgba(5,5,7,0.8)",
                backgroundImage: s().rarity ? `radial-gradient(ellipse at 50% 60%, ${GLOW[s().rarity!]}, rgba(0,0,0,0) 72%)` : undefined,
              }}
            >
              {props.cell(s, { ...box(), unit: unit() })}
            </View>
          );
        }}
      </Each>
    </View>
  );
}
