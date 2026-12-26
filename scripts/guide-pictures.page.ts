// Paints the passive trees of the build guides in a browser, on its 2D canvas, with the editor's own drawing
// (src/editor/pages/tree/paint.ts): the page scripts/guide-pictures.mjs opens. Each picture asked for is the part of the
// tree a stage is about: what it adds lit and glowing, what was taken before lit, the rest darkened.
import { type Art, type ArtData, makeArt, type NodeSprites, paintTree, type Paint, source, tintKey } from "../src/editor/pages/tree/paint";

export interface Job {
  file: string;
  game: string;
  classId: number;
  /** The ascendancy whose nodes are shown in full. */
  own: string[];
  /** What is shown, in the tree's coordinates, and the picture's width in pixels. */
  box: { x: number; y: number; w: number; h: number };
  widths: number[];
  had: number[];
  now: number[];
  /** What only one weapon set has, in its colour. */
  sets?: number[][];
}

type Columns = { id: number[]; x: number[]; y: number[]; asc: number[] };
interface Game {
  art: ArtData;
  geometry: { nodes: Columns; asc: { id: string }[] };
}

const HALF = "#808080";
/** The weapon sets' colours, those of the game: the page's key has them too (guide.css). */
const SET_GLOW = ["#ff4d3d", "#39e08a"];
const loaded = new Map<string, Promise<ImageBitmap>>();
const image = (url: string) => {
  let p = loaded.get(url);
  if (!p) loaded.set(url, (p = fetch(`/file?${encodeURIComponent(url)}`).then(async (r) => (r.ok ? createImageBitmap(await r.blob()) : Promise.reject(new Error(url))))));
  return p;
};

/** A canvas whose `drawImage` takes an image's address, as NSH's does. */
function onto(cx: OffscreenCanvasRenderingContext2D, images: Map<string, CanvasImageSource>): Paint {
  return new Proxy(cx, {
    get(target, key) {
      if (key === "drawImage") return (url: string, ...at: number[]) => (target.drawImage as (...a: unknown[]) => void)(images.get(url)!, ...at);
      const v = Reflect.get(target, key) as unknown;
      return typeof v === "function" ? v.bind(target) : v;
    },
    set: (target, key, value) => Reflect.set(target, key, value),
  }) as unknown as Paint;
}

interface Ready {
  art: Art;
  images: Map<string, CanvasImageSource>;
  nodes: { n: { id: number; x: number; y: number; ascendancy?: string }; s: NodeSprites }[];
  ascendancy: Map<number, string | undefined>;
}

async function ready(g: Game): Promise<Ready> {
  const art = makeArt(g.art);
  const images = new Map<string, CanvasImageSource>();
  await Promise.all(art.urls.map(async (url) => images.set(url, await image(url))));
  // the icons of what is not taken, at half their brightness, where the tree has no dimmed copy of them
  art.dim = new Map();
  g.art.sprites.forEach((sp, i) => {
    const src = sp[7] === 1 ? source(art, i + 1) : undefined;
    if (!src || !src.sw || !src.sh) return;
    const [w, h] = [Math.round(src.sw), Math.round(src.sh)];
    const c = new OffscreenCanvas(w, h);
    const cx = c.getContext("2d")!;
    cx.filter = "brightness(50%)";
    cx.drawImage(images.get(src.url)!, src.sx, src.sy, src.sw, src.sh, 0, 0, w, h);
    const url = `dim:${i}`;
    images.set(url, c);
    art.dim!.set(tintKey(i + 1, HALF), { url, sx: 0, sy: 0, sw: w, sh: h });
  });
  const c = g.geometry.nodes;
  const ascendancy = new Map(c.id.map((id, i) => [id, c.asc[i] ? g.geometry.asc[c.asc[i]! - 1]?.id : undefined]));
  const nodes = c.id.flatMap((id, i) => {
    const s = art.byNode.get(id);
    return s ? [{ n: { id, x: c.x[i]!, y: c.y[i]!, ascendancy: ascendancy.get(id) }, s }] : [];
  });
  return { art, images, nodes, ascendancy };
}

function paint(job: Job, r: Ready, width: number): OffscreenCanvas {
  const scale = width / job.box.w;
  const height = Math.round(job.box.h * scale);
  const { x, y, w, h } = job.box;
  const bounds = { x0: x, y0: y, x1: x + w, y1: y + h };
  const near = r.nodes.filter(({ n }) => n.x > x - 400 && n.x < x + w + 400 && n.y > y - 400 && n.y < y + h + 400);
  const had = new Set(job.had);
  const now = new Set(job.now);
  const both = new Set([...had, ...now]);
  const sets = (job.sets ?? []).map((ids) => new Set(ids));
  const layer = (nodes: typeof near, taken: Set<number>, joins: ((a: number, b: number) => boolean) | null) => {
    const canvas = new OffscreenCanvas(width, height);
    const cx = canvas.getContext("2d")!;
    cx.imageSmoothingQuality = "high";
    cx.scale(scale, scale);
    cx.translate(-x, -y);
    paintTree(onto(cx, r.images), r.art, {
      classId: job.classId,
      own: new Set(job.own),
      bounds,
      nodes,
      on: (id) => taken.has(id),
      connector: ([a, b]) => (!r.ascendancy.has(a!) || !r.ascendancy.has(b!) || (joins && !joins(a!, b!)) ? undefined : { ascendancy: r.ascendancy.get(a!), taken: taken.has(a!) && taken.has(b!) }),
      bare: joins !== null,
    });
    return canvas;
  };
  const out = new OffscreenCanvas(width, height);
  const cx = out.getContext("2d")!;
  cx.fillStyle = "#07080a";
  cx.fillRect(0, 0, width, height);
  cx.drawImage(layer(near, new Set(), null), 0, 0);
  cx.fillStyle = "rgba(5, 6, 9, .12)";
  cx.fillRect(0, 0, width, height);
  const some = (set: Set<number>) => near.filter(({ n }) => set.has(n.id));
  cx.drawImage(layer(some(had), both, (a, b) => had.has(a) && had.has(b)), 0, 0);
  const fresh = layer(some(now), both, (a, b) => both.has(a) && both.has(b) && (now.has(a) || now.has(b)));
  const k = width / 1200;
  cx.filter = `drop-shadow(0 0 ${3 * k}px #ffe9a8) drop-shadow(0 0 ${12 * k}px #ffb52e)`;
  cx.drawImage(fresh, 0, 0);
  cx.filter = "none";
  sets.forEach((own, i) => {
    if (!own.size) return;
    const all = new Set([...both, ...own]);
    const colour = SET_GLOW[i]!;
    cx.filter = `drop-shadow(0 0 ${3 * k}px ${colour}) drop-shadow(0 0 ${10 * k}px ${colour})`;
    cx.drawImage(layer(some(own), all, (a, b) => all.has(a) && all.has(b) && (own.has(a) || own.has(b))), 0, 0);
    cx.filter = "none";
  });
  // over the glow of the lines beside them, what was there before
  cx.drawImage(layer(some(had), both, () => false), 0, 0);
  return out;
}

async function run() {
  const { jobs } = (await (await fetch("/jobs")).json()) as { jobs: Job[] };
  const treeOf = (j: Job) => `${j.game}/${j.classId}`;
  for (const tree of new Set(jobs.map(treeOf))) {
    const r = await ready((await (await fetch(`/tree?${tree}`)).json()) as Game);
    for (const job of jobs.filter((j) => treeOf(j) === tree)) {
      for (const width of job.widths) {
        const blob = await paint(job, r, width).convertToBlob({ type: "image/png" });
        await fetch(`/save?${encodeURIComponent(`${job.file}@${width}`)}`, { method: "POST", body: blob });
      }
    }
  }
  await fetch("/done", { method: "POST" });
}
run().catch((e: unknown) => fetch("/done", { method: "POST", body: String((e as Error).stack ?? e) }));
