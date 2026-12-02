// The Atlas passive tree as the official site places it (scripts/atlas-data.mjs writes data/atlas.json from Grinding
// Gear Games' export): nodes, connections, and what allocating or freeing a node takes. No NSH here, so it is tested
// on its own (core/test).

export type Kind = "start" | "normal" | "notable" | "keystone" | "mastery" | "wormhole";

/** A node of data/atlas.json. */
export type RawNode = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  name: string;
  stats: string[];
  /** Its icon, a key of the art's sprites (`on:<icon>`, `mastery:<icon>`). */
  icon?: string;
  flavour?: string[];
  reminder?: string[];
  /** A node with a choice of effects: one is taken while it is allocated. */
  variants?: { effect: number; stats: string[] }[];
};

/** `[a, b]` a line; `[a, b, cx, cy, r]` an arc about (cx, cy); `-1` at the end: two wormholes, joined by no line. */
export type RawEdge = number[];

/** A sprite: `[sheet, x, y, w, h]` in the sheet's pixels. */
export type Sprite = [number, number, number, number, number];

export type RawTree = {
  source: string;
  /** The Atlas passive points there are. */
  points: number;
  /** The node every path starts from, always allocated and costing nothing. */
  start: number;
  bounds: [number, number, number, number];
  /** The sheets' scale: a sprite `w` pixels wide is `w / zoom` tree units. */
  zoom: number;
  art: { sheets: string[]; active: number; inactive: number; sprites: Record<string, Sprite> };
  /** `[x, y, sprite, half]`: a group's background (`half`: the top half, mirrored below). */
  groups: [number, number, string, number][];
  nodes: RawNode[];
  edges: RawEdge[];
};

export type Edge = { a: number; b: number; hidden: boolean } & (
  | { arc: false }
  | { arc: true; cx: number; cy: number; r: number; a0: number; a1: number; ccw: boolean }
);

export type Tree = {
  raw: RawTree;
  nodes: RawNode[];
  byId: Map<number, RawNode>;
  /** The nodes each node is joined to (masteries are joined to none). */
  links: Map<number, number[]>;
  edges: Edge[];
  /** Nodes by cell of the grid, for what the pointer is on. */
  grid: Map<number, RawNode[]>;
};

const CELL = 512;
const cellKey = (cx: number, cy: number) => cx * 65536 + cy;

/** How near the pointer must be to point at a node of `kind`, in tree units; 0: never. */
export function reach(kind: Kind): number {
  switch (kind) {
    case "normal":
      return 46;
    case "notable":
      return 64;
    case "keystone":
      return 90;
    case "wormhole":
      return 80;
    default:
      return 0;
  }
}

export function buildTree(raw: RawTree): Tree {
  const byId = new Map(raw.nodes.map((n) => [n.id, n]));
  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    const list = links.get(a);
    if (list) list.push(b);
    else links.set(a, [b]);
  };
  const edges: Edge[] = [];
  for (const e of raw.edges) {
    const a = byId.get(e[0]!);
    const b = byId.get(e[1]!);
    if (!a || !b) continue;
    link(a.id, b.id);
    link(b.id, a.id);
    const hidden = e[e.length - 1] === -1;
    if (e.length >= 5) {
      const [, , cx, cy, r] = e as [number, number, number, number, number];
      const a0 = Math.atan2(a.y - cy, a.x - cx);
      let sweep = Math.atan2(b.y - cy, b.x - cx) - a0;
      // the shorter way round
      while (sweep > Math.PI) sweep -= Math.PI * 2;
      while (sweep < -Math.PI) sweep += Math.PI * 2;
      edges.push({ a: a.id, b: b.id, hidden, arc: true, cx, cy, r, a0, a1: a0 + sweep, ccw: sweep < 0 });
    } else edges.push({ a: a.id, b: b.id, hidden, arc: false });
  }
  const grid = new Map<number, RawNode[]>();
  for (const n of raw.nodes) {
    if (!reach(n.kind)) continue;
    const k = cellKey(Math.floor(n.x / CELL), Math.floor(n.y / CELL));
    const cell = grid.get(k);
    if (cell) cell.push(n);
    else grid.set(k, [n]);
  }
  return { raw, nodes: raw.nodes, byId, links, edges, grid };
}

/** The node at (`x`, `y`) in tree units: the nearest within its reach, or `least` (a few points on screen, zoomed
 * out). */
export function nodeAt(tree: Tree, x: number, y: number, least = 0): RawNode | undefined {
  const far = Math.max(100, least);
  let best: RawNode | undefined;
  let bestD = Infinity;
  for (let cx = Math.floor((x - far) / CELL); cx <= Math.floor((x + far) / CELL); cx++) {
    for (let cy = Math.floor((y - far) / CELL); cy <= Math.floor((y + far) / CELL); cy++) {
      for (const n of tree.grid.get(cellKey(cx, cy)) ?? []) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d <= Math.max(reach(n.kind), least) && d < bestD) {
          best = n;
          bestD = d;
        }
      }
    }
  }
  return best;
}

/** Whether a node can be allocated at all (masteries and the start cannot be chosen). */
export const allocatable = (n: RawNode | undefined) => !!n && n.kind !== "mastery" && n.kind !== "start";

/** The allocated nodes with the start, which every path begins from. */
function withStart(tree: Tree, alloc: ReadonlySet<number>): Set<number> {
  const s = new Set(alloc);
  s.add(tree.raw.start);
  return s;
}

/**
 * The nodes allocating `target` takes, `target` last: the shortest way to it from what is allocated (the start
 * always is). Empty when it is allocated or cannot be reached.
 */
export function pathTo(tree: Tree, alloc: ReadonlySet<number>, target: number): number[] {
  const t = tree.byId.get(target);
  if (!allocatable(t) || alloc.has(target)) return [];
  const have = withStart(tree, alloc);
  const from = new Map<number, number>();
  const queue: number[] = [];
  for (const id of have) {
    from.set(id, -1);
    queue.push(id);
  }
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    if (id === target) break;
    for (const next of tree.links.get(id) ?? []) {
      if (from.has(next) || !allocatable(tree.byId.get(next))) continue;
      from.set(next, id);
      queue.push(next);
    }
  }
  if (!from.has(target)) return [];
  const path: number[] = [];
  for (let id = target; id !== -1 && !have.has(id); id = from.get(id)!) path.push(id);
  return path.reverse();
}

/** The nodes freeing `target` frees: it, and what is then no longer joined to the start. Empty when it is not allocated. */
export function freedBy(tree: Tree, alloc: ReadonlySet<number>, target: number): number[] {
  if (!alloc.has(target)) return [];
  const kept = new Set<number>([tree.raw.start]);
  const queue = [tree.raw.start];
  for (let i = 0; i < queue.length; i++) {
    for (const next of tree.links.get(queue[i]!) ?? []) {
      if (next === target || kept.has(next) || !alloc.has(next)) continue;
      kept.add(next);
      queue.push(next);
    }
  }
  return [...alloc].filter((id) => !kept.has(id));
}

/** The allocated nodes joined to the start, without the start and what cannot be allocated: what an import keeps. */
export function connected(tree: Tree, nodes: Iterable<number>): Set<number> {
  const want = new Set([...nodes].filter((id) => allocatable(tree.byId.get(id))));
  const kept = new Set<number>();
  const queue = [tree.raw.start];
  for (let i = 0; i < queue.length; i++) {
    for (const next of tree.links.get(queue[i]!) ?? []) {
      if (kept.has(next) || !want.has(next)) continue;
      kept.add(next);
      queue.push(next);
    }
  }
  return kept;
}

/** What a search finds: nodes whose name or stats (in English, and as shown) hold every word of `query`. */
export function search(tree: Tree, query: string, shown: (text: string) => string = (t) => t): Set<number> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = new Set<number>();
  if (!words.length) return found;
  for (const n of tree.nodes) {
    if (!n.name || n.kind === "start") continue;
    const texts = [n.name, ...n.stats, ...(n.variants?.flatMap((v) => v.stats) ?? [])];
    const hay = [...texts, ...texts.map(shown)].join("\n").toLowerCase();
    if (words.every((w) => hay.includes(w))) found.add(n.id);
  }
  return found;
}

/** The stats a node gives while allocated: a choice's, the first one when none is chosen. */
export function statsOf(n: RawNode, choice?: number): string[] {
  if (!n.variants?.length) return n.stats;
  return (n.variants.find((v) => v.effect === choice) ?? n.variants[0]!).stats;
}
