// POBT's own marks over the passive tree's art: the cut diamond, as brackets round the passives a search finds, a sign
// told by its shape on what two trees take differently, embers under the passives by their node power, and the light
// under the way taken. Drawn with lines and discs only, which the canvas and the GPU's recorder (record.ts) both have.
// No NSH here.
import { circles, edgePath, type Strokes } from "./marks";
import type { Edge, PlacedNode } from "./layout";

export interface Ink extends Strokes {
  fillStyle: unknown;
  lineCap: unknown;
  fill(): void;
}

/** A width of so many points of the screen plus so many units of the tree. */
export type Across = (screen: number, world?: number) => unknown;

/** How far a node's diamond reaches from its centre. */
export const reach = (n: PlacedNode) => n.r * 1.5 + 34;

/** Adds to the path the corners of the diamond round (`x`, `y`): `part` of each side from each corner (0.5: whole). */
function corners(cx: Ink, x: number, y: number, r: number, part: number): void {
  const at = [[x, y - r], [x + r, y], [x, y + r], [x - r, y]] as const;
  at.forEach(([ax, ay], i) => {
    for (const [bx, by] of [at[(i + 1) % 4]!, at[(i + 3) % 4]!]) {
      cx.moveTo(ax, ay);
      cx.lineTo(ax + (bx - ax) * part, ay + (by - ay) * part);
    }
  });
}

/** Fills diamonds, `[x, y, reach]` each: a line as wide as it is long, across the square's middle. */
export function gems(cx: Ink, list: [number, number, number][], colour: unknown, width: Across): void {
  cx.lineCap = "butt";
  cx.strokeStyle = colour;
  const sizes = new Map<number, [number, number][]>();
  for (const [x, y, r] of list) {
    const of = sizes.get(r);
    if (of) of.push([x, y]);
    else sizes.set(r, [[x, y]]);
  }
  for (const [r, of] of sizes) {
    cx.beginPath();
    for (const [x, y] of of) {
      cx.moveTo(x - r / 2, y - r / 2);
      cx.lineTo(x + r / 2, y + r / 2);
    }
    cx.lineWidth = width(0, r * Math.SQRT2);
    cx.stroke();
  }
  cx.lineCap = "round";
}

/** Diamond brackets round `nodes`; `strong`: closed and heavier, with a small diamond at the top (the one gone to). */
export function brackets(cx: Ink, nodes: PlacedNode[], colour: unknown, width: Across, strong = false): void {
  if (!nodes.length) return;
  cx.strokeStyle = colour;
  cx.beginPath();
  for (const n of nodes) corners(cx, n.x, n.y, reach(n), strong ? 0.5 : 0.34);
  cx.lineWidth = strong ? width(2.25, 9) : width(1.5, 6);
  cx.stroke();
  if (strong) gems(cx, nodes.map((n) => [n.x, n.y - reach(n), 20]), colour, width);
}

/** What two trees take differently: a closed diamond where only the other has the passive, one stroke across it where
 * only this one has, the diamond's left and right halves apart where both have it otherwise. */
export type Differences = { theirs: Set<number>; ours: Set<number>; changed: Set<number> };

export function differences(cx: Ink, byId: Map<number, PlacedNode>, d: Differences, colours: { theirs: unknown; ours: unknown; changed: unknown }, width: Across): void {
  const nodes = (ids: Set<number>) => [...ids].flatMap((id) => byId.get(id) ?? []);
  const draw = (list: PlacedNode[], colour: unknown, path: (n: PlacedNode, r: number) => void) => {
    if (!list.length) return;
    cx.beginPath();
    for (const n of list) path(n, reach(n));
    cx.strokeStyle = colour;
    cx.lineWidth = width(2, 8);
    cx.stroke();
  };
  draw(nodes(d.theirs), colours.theirs, (n, r) => corners(cx, n.x, n.y, r, 0.5));
  draw(nodes(d.ours), colours.ours, (n, r) => {
    cx.moveTo(n.x - r * 0.75, n.y + r * 0.75);
    cx.lineTo(n.x + r * 0.75, n.y - r * 0.75);
  });
  draw(nodes(d.changed), colours.changed, (n, r) => {
    for (const side of [-1, 1]) {
      cx.moveTo(n.x + side * r * 0.45, n.y - r * 0.75);
      cx.lineTo(n.x + side * r * 1.2, n.y);
      cx.lineTo(n.x + side * r * 0.45, n.y + r * 0.75);
    }
  });
}

/** How many steps of brightness the embers have. */
const STEPS = 5;

/** Embers under `nodes`, each as bright as its power (0 to 1): from the first of `colours`, the coolest, to the last. */
export function embers(cx: Ink, nodes: { n: PlacedNode; power: number }[], colours: unknown[]): void {
  const steps: PlacedNode[][] = Array.from({ length: STEPS }, () => []);
  for (const { n, power } of nodes) if (power >= 0.05) steps[Math.min(STEPS - 1, Math.floor(power * STEPS))]!.push(n);
  steps.forEach((list, i) => {
    if (!list.length) return;
    const heat = (i + 1) / STEPS;
    cx.fillStyle = colours[Math.min(colours.length - 1, Math.floor((i / STEPS) * colours.length))];
    // rings of light within each other: brighter towards the node
    for (const [grow, alpha] of [[70, 0.12], [42, 0.2], [20, 0.4]] as const) {
      cx.globalAlpha = alpha * (0.35 + 0.65 * heat);
      circles(cx, list, grow * (0.5 + 0.5 * heat));
      cx.fill();
    }
  });
  cx.globalAlpha = 1;
}

/** The light under the way taken, below its connectors. */
export function light(cx: Ink, edges: Edge[], colour: unknown, width: Across, strength: (alpha: number) => unknown = (a) => a): void {
  if (!edges.length) return;
  cx.strokeStyle = colour;
  cx.beginPath();
  for (const e of edges) edgePath(cx, e);
  for (const [w, alpha] of [[64, 0.08], [34, 0.14]] as const) {
    cx.globalAlpha = strength(alpha);
    cx.lineWidth = width(0, w);
    cx.stroke();
  }
  cx.globalAlpha = 1;
}
