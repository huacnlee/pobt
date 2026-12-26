// Where everything of the passive tree is, as the official Path of Building placed it (service/tree.lua `geometry`:
// Classes/PassiveTree.lua's node positions and connectors), for a canvas and its hit tests: the editor's (model.ts reads
// it from POB) and the build guides' on the website. No NSH in it.
import { type Art, edgeKey, type NodeSprites, type Scene } from "./paint";
export { edgeKey };

export type NodeKind = "normal" | "notable" | "keystone" | "mastery" | "jewel" | "classStart" | "ascStart";

/** POB's node types, as tree.lua numbers them. */
const KINDS: NodeKind[] = ["normal", "normal", "notable", "keystone", "mastery", "jewel", "classStart", "ascStart"];

export type PlacedNode = {
  id: number;
  kind: NodeKind;
  name: string;
  x: number;
  y: number;
  /** Drawn radius, in tree units (half POB's node art size). */
  r: number;
  /** How near the pointer must be to point at it (POB's `rsq`); 0: never. */
  hit: number;
  /** The ascendancy's id (POB's `ascendancyName`). */
  ascendancy?: string;
};

/** A connection: a straight line, or an arc of the group's orbit (PassiveTree:BuildConnector). */
export type Edge = { a: number; b: number; ascendancy?: string } & (
  | { arc: false; x1: number; y1: number; x2: number; y2: number }
  | { arc: true; cx: number; cy: number; r: number; a0: number; sweep: number }
);

type Columns = { id: number[]; x: number[]; y: number[]; t: number[]; r: number[]; hit: number[]; asc: number[]; name: string[] };
type RawEdge = [number, number] | [number, number, number, number, number, number, number];
export type Ascendancy = { id: string; name: string; class: string };

export type Geometry = {
  key: string;
  nodes: Columns;
  edges: RawEdge[];
  asc: Ascendancy[];
  classes: { id: number; name: string; x?: number; y?: number }[];
  ring: number;
  /** PassiveTree's `size`, the unit of PassiveTreeView's zoom. */
  size: number;
  /** PassiveTreeView's highest zoomLevel (PoE2's POB: 20, PoE1's: 12). */
  maxZoom?: number;
  bounds: [number, number, number, number];
};

/** Cluster jewel nodes, which come and go with the build (tree.lua `read`). */
export type Extra = { nodes: Columns; edges: RawEdge[]; asc: Ascendancy[] };

export type TreeModel = {
  key: string;
  nodes: PlacedNode[];
  byId: Map<number, PlacedNode>;
  edges: Edge[];
  edgeOf: Map<string, Edge>;
  ascendancies: Map<string, Ascendancy>;
  classStarts: { name: string; x: number; y: number }[];
  ring: number;
  size: number;
  maxZoom: number;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  grid: Map<number, number[]>;
};

const CELL = 256;
const cellKey = (cx: number, cy: number) => cx * 4096 + cy;

function place(cols: Columns, asc: Ascendancy[]): PlacedNode[] {
  return cols.id.map((id, i) => {
    const kind = KINDS[cols.t[i]] ?? "normal";
    return {
      id,
      kind,
      name: cols.name[i] ?? "",
      x: cols.x[i],
      y: cols.y[i],
      r: kind === "ascStart" ? 22 : cols.r[i],
      hit: cols.hit[i],
      ascendancy: cols.asc[i] ? asc[cols.asc[i] - 1]?.id : undefined,
    };
  });
}

function connect(raw: RawEdge, byId: Map<number, PlacedNode>): Edge | undefined {
  const a = byId.get(raw[0]);
  const b = byId.get(raw[1]);
  if (!a || !b) return undefined;
  if (raw.length === 7) {
    const [, , cx, cy, r, a0, sweep] = raw;
    return { a: a.id, b: b.id, ascendancy: a.ascendancy, arc: true, cx, cy, r, a0, sweep };
  }
  return { a: a.id, b: b.id, ascendancy: a.ascendancy, arc: false, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

/** PoE2's build's ascendancy moved into the class's portrait at the tree's centre, as the game shows it (tree.lua
 * `ascShift`): its id and the shift in tree units. */
export type AscShift = { id: string; dx: number; dy: number };

/** The model of `geo`, with the cluster jewel nodes of `extra`, and the build's ascendancy where `shift` puts it. */
export function buildModel(geo: Geometry, extra: Extra | undefined, shift?: AscShift | null): TreeModel {
  const nodes = [...place(geo.nodes, geo.asc), ...(extra ? place(extra.nodes, extra.asc) : [])];
  if (shift) {
    for (const n of nodes) {
      if (n.ascendancy !== shift.id) continue;
      n.x += shift.dx;
      n.y += shift.dy;
    }
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: Edge[] = [];
  const edgeOf = new Map<string, Edge>();
  for (const raw of [...geo.edges, ...(extra?.edges ?? [])]) {
    const e = connect(raw, byId);
    if (!e) continue;
    if (shift && e.arc && e.ascendancy === shift.id) {
      e.cx += shift.dx;
      e.cy += shift.dy;
    }
    edges.push(e);
    edgeOf.set(edgeKey(e.a, e.b), e);
  }
  const ascendancies = new Map(geo.asc.map((a) => [a.id, a]));
  for (const a of extra?.asc ?? []) if (!ascendancies.has(a.id)) ascendancies.set(a.id, a);
  const classStarts = geo.classes
    .filter((c) => c.x !== undefined && c.y !== undefined)
    .map((c) => ({ name: c.name, x: c.x!, y: c.y! }));
  const grid = new Map<number, number[]>();
  nodes.forEach((n, i) => {
    if (!n.hit) return;
    const k = cellKey(Math.floor(n.x / CELL), Math.floor(n.y / CELL));
    const cell = grid.get(k);
    if (cell) cell.push(i);
    else grid.set(k, [i]);
  });
  const [x0, y0, x1, y1] = geo.bounds;
  return {
    key: `${geo.key}:${extra?.nodes.id.join(",") ?? ""}:${shift ? `${shift.id}` : ""}`,
    nodes,
    byId,
    edges,
    edgeOf,
    ascendancies,
    classStarts,
    ring: geo.ring,
    size: geo.size,
    maxZoom: geo.maxZoom ?? 12,
    bounds: { x0: x0 - 200, y0: y0 - 200, x1: x1 + 200, y1: y1 + 200 },
    grid,
  };
}

/** The nodes POB has art for, with their sprites, per tree and art: they change with neither the allocation nor the
 * view, so a recording does not look them up again. */
const nodeArt = new WeakMap<TreeModel, { data: Art["data"]; nodes: { n: PlacedNode; s: NodeSprites }[] }>();
export function artNodes(m: TreeModel, art: Art): { n: PlacedNode; s: NodeSprites }[] {
  const kept = nodeArt.get(m);
  if (kept?.data === art.data) return kept.nodes;
  const nodes: { n: PlacedNode; s: NodeSprites }[] = [];
  for (const n of m.nodes) {
    const s = art.byNode.get(n.id);
    if (s) nodes.push({ n, s });
  }
  nodeArt.set(m, { data: art.data, nodes });
  return nodes;
}

/** What a scene of `m` says of a connector (paint.ts), the nodes `alloc` allocated: none between nodes it has not. */
export const connectorsOf = (m: TreeModel, alloc: Set<number>): Scene["connector"] => (k) => {
  const a = m.byId.get(k[0]!);
  return a && m.byId.has(k[1]!) ? { ascendancy: a.ascendancy, taken: alloc.has(k[0]!) && alloc.has(k[1]!) } : undefined;
};

/** The node under (`x`, `y`) in tree units: the nearest within its pointer radius, or within `least` of it. */
export function nodeAt(m: TreeModel, x: number, y: number, least = 0): PlacedNode | undefined {
  const reach = Math.max(120, least);
  let best: PlacedNode | undefined;
  let bestD = Infinity;
  for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) {
    for (let cy = Math.floor((y - reach) / CELL); cy <= Math.floor((y + reach) / CELL); cy++) {
      for (const i of m.grid.get(cellKey(cx, cy)) ?? []) {
        const n = m.nodes[i]!;
        const d = Math.hypot(n.x - x, n.y - y);
        if (d <= Math.max(n.hit, least) && d < bestD) {
          best = n;
          bestD = d;
        }
      }
    }
  }
  return best;
}
