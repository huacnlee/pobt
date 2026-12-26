// The passive tree of a game as the guides' pages load it (public/game/<game>/tree, made by scripts/guide-tree.mjs),
// turned into what the app's own drawing takes (src/editor/pages/tree): its art, with a page's smaller copies, and
// where everything is.
import { buildModel, type AscShift, type Geometry, type TreeModel } from "../../../src/editor/pages/tree/layout";
import { type Art, type ArtData, makeArt } from "../../../src/editor/pages/tree/paint";

/** tree.json: columns and rows of numbers; a sprite or an image is its place in its list, from 1, 0 for none. */
export interface TreeFile {
  key: string;
  scale: number | null;
  size: number;
  maxZoom: number;
  ring: number;
  bounds: [number, number, number, number];
  /** The guides' ascendancies: POB's id, and the name (Path of Exile renamed some). */
  asc: [string, string][];
  /** Path of Exile 2: where an ascendancy is shown, by its id. */
  shifts: Record<string, { dx: number; dy: number }>;
  /** `[w, h, file, at a half, at a quarter, at an eighth]`; `mini.webp#x,y,w,h`: a part of a file. */
  images: [number, number, string, string, string, string][];
  /** `[image, x, y, w, h, width, height]`: in the image's pixels, and as paint.ts's `Sprite` has them. */
  sprites: number[][];
  background: number;
  classArt: ArtData["classArt"];
  groups: ArtData["groups"];
  connArt: ArtData["connArt"];
  /** By ascendancy: the passives that are others with its class, `[id, on, off, hover, effect]`. */
  own: Record<string, [number, number, number, number, number][]>;
  /** `[a, b]`, or an arc's `[a, b, x, y, radius, from, sweep]`. */
  edges: Geometry["edges"];
  nodes: Record<"id" | "x" | "y" | "t" | "r" | "hit" | "asc" | "on" | "off" | "hover" | "frameOn" | "frameOff" | "effect" | "under", number[]>;
  /** `[a, b, kind, set, …Normal quad, …Active quad where it is another]`. */
  connectors: number[][];
}

/** words.<language>.json: `[English, Simplified Chinese, Traditional Chinese or "", …stats]` of each passive, by its place
 * in the tree's nodes. */
export interface WordsFile {
  of: number[];
  /** By ascendancy: the passives that are others with its class. */
  own: Record<string, [number, number][]>;
  texts: string[][];
}

export interface Tree {
  art: Art;
  model: TreeModel;
  /** The ascendancy shown in full, by POB's id, and where Path of Exile 2 shows it. */
  ascendancy: string;
  shift: AscShift | undefined;
}

/** The words of passive `id` for a build of `ascendancy` (POB's id). */
export function wordsOf(w: WordsFile, f: TreeFile, ascendancy: string): (id: number) => string[] | undefined {
  const at = new Map([...f.nodes.id.map((id, i) => [id, w.of[i]!] as const), ...(w.own[ascendancy] ?? [])]);
  return (id) => w.texts[at.get(id)!];
}

/** What the app's drawing takes of the tree, its images' addresses starting with `root`, for a build of `ascendancy`. */
export function readTree(f: TreeFile, root: string, ascendancy: string): Tree {
  const images: ArtData["images"] = f.images.map(([w, h, path, ...smaller]) => ({ path: root + path, w, h, absolute: true, smaller: smaller.map((s) => root + s) }));
  const sprites = f.sprites.map(([image, x, y, w, h, wide, tall]): ArtData["sprites"][number] => {
    const [iw, ih] = f.images[image! - 1]!;
    return [image!, x! / iw, y! / ih, (x! + w!) / iw, (y! + h!) / ih, wide!, tall!];
  });
  const own = f.asc.find(([id, name]) => name === ascendancy || id === ascendancy);
  if (!own) throw new Error(`no ascendancy ${ascendancy} in the tree`);
  // the other guides' ascendancies are not this page's
  const mine = f.asc.indexOf(own) + 1;
  const kept = f.nodes.asc.flatMap((a, i) => (!a || a === mine ? [i] : []));
  const n = Object.fromEntries(Object.entries(f.nodes).map(([col, list]) => [col, kept.map((i) => list[i]!)])) as TreeFile["nodes"];
  const row = new Map(n.id.map((id, i) => [id, i]));
  for (const [id, ...sprites] of f.own[own[0]] ?? []) {
    const i = row.get(id);
    if (i !== undefined) [n.on[i], n.off[i], n.hover[i], n.effect[i]] = sprites;
  }
  const none = n.id.map(() => 0);
  const art = makeArt({
    key: f.key,
    root: "",
    images,
    sprites,
    ...(f.scale !== null && { artScale: f.scale }),
    background: f.background,
    classArt: f.classArt,
    groups: f.groups.filter((g) => !g[4] || g[4] === mine),
    asc: f.asc.map(([id]) => ({ id })),
    nodes: { id: n.id, baseOn: n.on, basePath: none, baseOff: n.off, baseHover: n.hover, frameOn: n.frameOn, framePath: none, frameOff: n.frameOff, effect: n.effect, under: n.under },
    connectors: f.connectors.filter(([a, b]) => row.has(a!) && row.has(b!)).map(([a, b, kind, set, ...quads]) => (kind === 0 ? [a!, b!, 0, ...quads, set!] : [a!, b!, kind!, ...quads, ...(quads.length > 7 ? [] : quads), set!])),
    connArt: f.connArt,
    named: {},
    radii: [],
  });
  const geometry: Geometry = {
    key: f.key,
    nodes: { id: n.id, x: n.x, y: n.y, t: n.t, r: n.r, hit: n.hit, asc: n.asc, name: [] },
    edges: f.edges,
    asc: f.asc.map(([id, name]) => ({ id, name, class: "" })),
    classes: [],
    ring: f.ring,
    size: f.size,
    maxZoom: f.maxZoom,
    bounds: f.bounds,
  };
  const to = f.shifts[own[0]];
  const shift = to && { id: own[0], ...to };
  return { art, model: buildModel(geometry, undefined, shift), ascendancy: own[0], shift };
}
