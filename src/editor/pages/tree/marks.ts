// What is drawn with lines over the passive tree's art, in the editor (TreeView.tsx) and on the build guides' pages
// (website/src/scripts/tree-canvas.ts). No NSH in it.
import type { Edge, PlacedNode, TreeModel } from "./layout";

const TAU = Math.PI * 2;

/** What a path is made with, of a 2D canvas. */
export interface Path {
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, from: number, to: number, counterclockwise?: boolean): void;
}

/** What draws lines: NSH's canvas (canvas-pen.ts), whose widths and alpha may be animated, a browser's, or the GPU's
 * recorder (record.ts). */
export interface Strokes extends Path {
  setAlpha(alpha: number): void;
  setStroke(colour: string): void;
  /** A line's width: so many points of the screen plus so many units of the tree. */
  setWidth(screen: number, world?: number): void;
  stroke(): void;
}

/** Adds a connection to the path. */
export function edgePath(cx: Path, e: Edge): void {
  if (e.arc) {
    cx.moveTo(e.cx + e.r * Math.cos(e.a0), e.cy + e.r * Math.sin(e.a0));
    cx.arc(e.cx, e.cy, e.r, e.a0, e.a0 + e.sweep);
  } else {
    cx.moveTo(e.x1, e.y1);
    cx.lineTo(e.x2, e.y2);
  }
}

/** Makes the path circles round `nodes`, `grow` outside them. */
export function circles(cx: Path, nodes: PlacedNode[], grow = 0): void {
  cx.beginPath();
  for (const n of nodes) {
    const r = n.r + grow;
    cx.moveTo(n.x + r, n.y);
    cx.arc(n.x, n.y, r, 0, TAU);
  }
}

/** Path of Exile 2's weapon sets: each set's colour (`#rrggbb`), and the set of each allocated node that is a set's. */
export type WeaponSets = { colours: string[]; of: Map<number, number> };

/** Draws the weapon set passives over the tree, in their set's colour (PassiveTreeView's WEAPONSET<n>): the connectors
 * between allocated nodes one of which is a set's, then a faint halo and a ring round each of the set's nodes, all
 * translucent. `width`: that of so many points of the screen plus so many units of the tree. */
export function drawWeaponSets(cx: Strokes, m: TreeModel, alloc: Set<number>, w: WeaponSets): void {
  if (!w.of.size) return;
  w.colours.forEach((colour, i) => {
    const set = i + 1;
    const edges = m.edges.filter((e) => alloc.has(e.a) && alloc.has(e.b) && (w.of.get(e.a) === set || w.of.get(e.b) === set));
    const nodes = [...w.of].filter(([, s]) => s === set).map(([id]) => m.byId.get(id)).filter((n): n is PlacedNode => !!n);
    if (!edges.length && !nodes.length) return;
    cx.setStroke(colour);
    // the set's path, thick enough to follow zoomed out, translucent so the connectors' art shows through
    if (edges.length) {
      cx.setAlpha(0.55);
      cx.beginPath();
      for (const e of edges) edgePath(cx, e);
      cx.setWidth(1.5, 9);
      cx.stroke();
    }
    if (nodes.length) {
      // a faint halo round each of the set's nodes (a band outside the frame: the node's art stays clear), then a
      // translucent ring on its frame
      cx.setAlpha(0.18);
      circles(cx, nodes, 16);
      cx.setWidth(0, 14);
      cx.stroke();
      cx.setAlpha(0.7);
      circles(cx, nodes, 6);
      cx.setWidth(1.25, 6);
      cx.stroke();
    }
    cx.setAlpha(1);
  });
}
