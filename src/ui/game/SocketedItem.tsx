// Path of Exile 1's way with skills: the gems sit in the item. The item's picture with its sockets over it as the game
// lays them (two columns, winding down), a link between two that are linked, each gem in its socket: the game's own
// sockets and links with the player's client at hand, thin rings and bars without it.
import { Image, type JSX, View } from "nsh";
import { windowArt } from "./art";
import { part } from "./GearBoard";
import type { GemTone } from "./SkillSlab";

/** A socket: its colour, what is in it (`icon` fills its place), and whether it is linked with the one before it. */
export type GemSocket = { tone: GemTone; icon?: () => JSX.Element; linked?: boolean; label?: string; off?: boolean };

const RIM: Record<GemTone, string> = { red: "#c2473a", green: "#58a045", blue: "#4a78d0", white: "#d8d8d8" };
const FLOOR: Record<GemTone, string> = { red: "#3a0f0c", green: "#12300f", blue: "#0f1f42", white: "#3a3a3c" };

const NAME: Record<GemTone, string> = { red: "Red", green: "Green", blue: "Blue", white: "White" };
/** A piece of the game's sockets, as sharp as the client has it. */
const piece = (name: string) => windowArt(`4K/${name}`) ?? windowArt(name);
/** The game's pictures of a socket (68 pixels a side) and of a link (72 by 36), in cells of 78. */
const SOCKET = 68 / 78;
const LINK = { w: 72 / 78, h: 36 / 78 };
/** A gem's picture, in cells: its own empty edge is about a third of it. */
const GEM = 0.7;
/** The pictures have their shadow at the right and the foot: the hole's middle is this much of a socket's side before the
 * picture's own, and the links lie by it. Both are drawn that much further, so that the hole is around the gem. */
const SHADE = 0.5 - 38.5 / 88;

/** The middle of the `n`th socket in an item `across` cells wide, in cells. */
function middle(n: number, across: number, rows: number, down: number): { x: number; y: number } {
  const y = down / 2 + (across === 1 ? n - (rows - 1) / 2 : Math.floor(n / 2) - (rows - 1) / 2);
  if (across === 1) return { x: 0.5, y };
  // left, right; right, left; left, right
  const right = Math.floor(n / 2) % 2 ? n % 2 === 0 : n % 2 === 1;
  return { x: right ? 1.5 : 0.5, y };
}

type Layer = {
  /** The item's shape, in cells. */
  cells: [number, number];
  sockets: GemSocket[];
  /** The sockets lit: those of the skill shown. */
  lit?: (index: number) => boolean;
  onSocket?: (index: number) => void;
};

/** An item with its sockets over it, `unit` points to a cell; `picture` draws the item in the size it is given. */
export function SocketedItem(props: Layer & { unit: number; picture?: (w: number, h: number) => JSX.Element }) {
  return (
    <View style={{ width: props.cells[0] * props.unit, height: props.cells[1] * props.unit }}>
      <View class="absolute inset-0" style={{ opacity: 0.8 }}>
        {props.picture?.(props.cells[0] * props.unit, props.cells[1] * props.unit)}
      </View>
      <SocketLayer {...props} />
    </View>
  );
}

/** The sockets alone, over an item drawn by the caller, filling a place of the item's shape: all of it is laid out in
 * parts of that place, so it follows its size. */
export function SocketLayer(props: Layer) {
  const rows = () => (props.cells[0] === 1 ? props.sockets.length : Math.ceil(props.sockets.length / 2));
  /** The middle of a socket, in cells. */
  const at = (n: number) => middle(n, props.cells[0], rows(), props.cells[1]);
  /** `w` by `h` cells at `x`, `y`, as parts of the place. */
  const spot = (x: number, y: number, w: number, h: number) => ({ left: part(x, props.cells[0]), top: part(y, props.cells[1]), width: part(w, props.cells[0]), height: part(h, props.cells[1]) });
  const around = (n: number, side: number) => spot(at(n).x - side / 2, at(n).y - side / 2, side, side);
  const art = (tone: GemTone) => piece(`ItemsSocket${NAME[tone]}`);
  const sideOf = (tone: GemTone) => (art(tone) ? SOCKET : 0.6);
  const link = () => piece("ItemsSocketConnection");
  const numbered = () => props.sockets.map((s, n) => ({ ...s, n }));
  const linked = () => numbered().filter((s) => s.linked && s.n > 0);
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "box-none" }}>
      <If when={!link()}>
        <Each of={linked()}>
          {(s) => {
            const a = () => at(s().n - 1);
            const b = () => at(s().n);
            const flat = () => a().y === b().y;
            const thick = 0.06;
            return (
              <View
                class="absolute"
                style={{
                  ...(flat() ? spot(Math.min(a().x, b().x), a().y - thick / 2, Math.abs(a().x - b().x), thick) : spot(a().x - thick / 2, Math.min(a().y, b().y), thick, Math.abs(a().y - b().y))),
                  backgroundColor: "#a08a5c",
                  boxShadow: "0 0 0 1px rgba(0,0,0,0.8)",
                }}
              />
            );
          }}
        </Each>
      </If>
      <Each of={numbered()}>
        {(s) => {
          const side = () => sideOf(s().tone);
          return (
            <View class="pointer-events-none absolute" style={{ ...around(s().n, side()), opacity: s().off ? 0.5 : 1 }}>
              <If
                when={art(s().tone)}
                else={
                  <View
                    class="absolute inset-0"
                    style={{ borderRadius: 999, borderWidth: 1.5, borderColor: RIM[s().tone], backgroundImage: `radial-gradient(circle at 50% 35%, ${FLOOR[s().tone]}, #060606)`, boxShadow: "0 0 0 1px rgba(0,0,0,0.9), 0 2px 6px rgba(0,0,0,0.8)" }}
                  />
                }
              >
                {(src) => <Image src={src()} style={{ position: "absolute", left: part(SHADE, 1), top: part(SHADE, 1), width: "100%", height: "100%" }} />}
              </If>
            </View>
          );
        }}
      </Each>
      {/* the game's links lie over the rims they join */}
      <If when={link()}>
        {(src) => (
          <Each of={linked()}>
            {(s) => {
              const a = () => at(s().n - 1);
              const b = () => at(s().n);
              const shade = SOCKET * SHADE;
              return (
                <Image
                  src={src()}
                  style={{ position: "absolute", pointerEvents: "none", ...spot((a().x + b().x - LINK.w) / 2 + shade, (a().y + b().y - LINK.h) / 2 + shade, LINK.w, LINK.h), transform: a().y === b().y ? undefined : "rotate(90deg)" }}
                />
              );
            }}
          </Each>
        )}
      </If>
      {/* the gems lie over both, each over its socket's inner rim, so that only the colour is left around it */}
      <Each of={numbered()}>
        {(s) => {
          const side = () => sideOf(s().tone);
          return (
            <View
              role={props.onSocket ? "button" : undefined}
              accessibilityLabel={s().label}
              onPress={props.onSocket ? () => props.onSocket!(s().n) : undefined}
              class="absolute items-center justify-center"
              style={{ ...around(s().n, side()), opacity: s().off ? 0.5 : 1 }}
            >
              <If when={props.lit?.(s().n)}>
                <View class="absolute rounded-full" style={{ left: "9%", top: "9%", width: "82%", height: "82%", boxShadow: "0 0 0 1px rgba(255,240,205,0.9), 0 0 8px rgba(255,214,140,0.7)" }} />
              </If>
              <If when={s().icon}>
                {(icon) => (
                  <View class="items-center justify-center" style={{ width: part(art(s().tone) ? GEM : 0.5, side()), height: part(art(s().tone) ? GEM : 0.5, side()) }}>
                    {icon()()}
                  </View>
                )}
              </If>
            </View>
          );
        }}
      </Each>
    </View>
  );
}
