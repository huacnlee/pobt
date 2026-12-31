// The bag under the equipment, as the game draws one: twelve cells across, each item on as many as it takes, laid in the
// first place it fits, row by row. The cells are the game's own picture with the player's client at hand, plain squares
// without it. As wide as its place, laid out in parts of itself.
import { type JSX, Image, View } from "nsh";
import { windowArt } from "./art";
import { part } from "./GearBoard";

const ACROSS = 12;
/** The picture of a cell is 132 pixels a side for a cell of 105: its lines are 7.5 in from its edge, where the next
 * cell's fall too, so each shows only what is between their middles. */
const TILE = { side: 132, cell: 105, edge: 7.5 };
const TILE_STYLE = { position: "absolute" as const, left: part(-TILE.edge, TILE.cell), top: part(-TILE.edge, TILE.cell), width: part(TILE.side, TILE.cell), height: part(TILE.side, TILE.cell), objectFit: "fill" as const };

/** Where each of `sizes` (cells across and down) goes, and the rows it all takes. */
function packed(sizes: [number, number][]): { at: { x: number; y: number }[]; rows: number } {
  const taken = new Set<number>();
  let rows = 0;
  const at = sizes.map(([w, h]) => {
    for (let y = 0; ; y++) {
      for (let x = 0; x + w <= ACROSS; x++) {
        const cells = Array.from({ length: w * h }, (_, n) => (y + Math.floor(n / w)) * ACROSS + x + (n % w));
        if (cells.some((c) => taken.has(c))) continue;
        for (const c of cells) taken.add(c);
        rows = Math.max(rows, y + h);
        return { x, y };
      }
    }
  });
  return { at, rows };
}

/** `items`: what is in it, `size` the cells one takes; `cell` draws one, filling its place. `rows`: the fewest shown. */
export function Bag<T extends { slot: string }>(props: { items: T[]; size: (item: T) => [number, number]; rows?: number; cell: (item: () => T) => JSX.Element }) {
  const laid = () => packed(props.items.map(props.size));
  const rows = () => Math.max(props.rows ?? 5, laid().rows);
  const spot = (x: number, y: number, w: number, h: number) => ({ left: part(x, ACROSS), top: part(y, rows()), width: part(w, ACROSS), height: part(h, rows()) });
  return (
    <View class="overflow-hidden bg-game-tip" style={{ width: "100%", aspectRatio: ACROSS / rows() }}>
      <Each of={Array.from({ length: rows() * ACROSS }, (_, n) => n)}>
        {(n) => (
          <View class="pointer-events-none absolute overflow-hidden" style={spot(n() % ACROSS, Math.floor(n() / ACROSS), 1, 1)}>
            <If when={windowArt("InventoryPanel/4K/InventorySquare")} else={<View class="absolute inset-0 border border-border/60" />}>
              {(src) => <Image src={src()} style={TILE_STYLE} />}
            </If>
          </View>
        )}
      </Each>
      <Each of={props.items} key={(i: T) => i.slot}>
        {(item, n) => {
          const place = () => {
            const at = laid().at[n()] ?? { x: 0, y: 0 };
            const [w, h] = props.size(item());
            return spot(at.x, at.y, w, h);
          };
          return (
            <View class="absolute" style={place()}>
              {props.cell(item)}
            </View>
          );
        }}
      </Each>
    </View>
  );
}
