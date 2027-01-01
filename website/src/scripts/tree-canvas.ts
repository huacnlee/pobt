// The passive tree on a canvas, drawn and moved by the app's own code (src/editor/pages/tree: paint.ts, detail.ts, view.ts,
// layout.ts). A drawing of the tree a little larger than the view is kept (the sheet) and moved with it, and made again
// when the view goes past it or rests at another scale; under it, for what it has not, the whole tree small.
import { copyFor, type Detail, detailOf, type ImageUse, imageUses } from "../../../src/editor/pages/tree/detail";
import { type Box, type Boxed, boxed, type BoxedNode, within } from "../../../src/editor/pages/tree/cull";
import { type AscShift, connectorsOf, nodeAt, type PlacedNode, type TreeModel } from "../../../src/editor/pages/tree/layout";
import { type Art, ART_SCALE, type Connector, drawHovered, type NodeSprites, type Paint, paintTree, shiftedFor, spriteExtent } from "../../../src/editor/pages/tree/paint";
import { drawWeaponSets, edgePath, type Strokes, type WeaponSets } from "../../../src/editor/pages/tree/marks";
import { fitView, type Place, type Size, toTree, zoomAbout, zoomLimits } from "../../../src/editor/pages/tree/view";
import type { Tree } from "../lib/tree-data";
import type { TreeImages } from "./tree-images";

export type { Box };
type Rect = { x: number; y: number; w: number; h: number };
/** The passives taken: before this chapter, and in it; those of a weapon set alone among them. */
export interface Lit {
  had: Set<number>;
  now: Set<number>;
  sets?: WeaponSets;
}
type Placed = BoxedNode;
interface Sheet {
  canvas: HTMLCanvasElement;
  cx: CanvasRenderingContext2D;
  /** The view it was made for, in pixels: pixel = x + s × tree. */
  at: Place;
}

/** How long the view rests before it is drawn again at its scale, in ms: the app's. */
const REST = 120;
/** What the sheet has beyond the view, each side, of the view's width and height. */
const BEYOND = 0.25;
/** The width of the whole tree's small drawing, in pixels. */
const WHOLE = 1400;
/** The closest zoom of a low canvas, in pixels a tree unit. */
const NEAREST = 0.7;
const GROUND = "#080808";
const GLOW = ["#ffb52e", "#ffe9a8"] as const;

/** What is taken stands out however small the tree is: the least width of its lines and half widths of its passives, in
 * points; the way's colours before this chapter and in it. */
const LEAST = { line: 2.6, normal: 2.2, notable: 6 };
/** How wide the tree's own lit lines are, in its units. */
const LINE = 22;
const WAY = ["#cdb27a", "#fff0c4"] as const;

/** A canvas whose `drawImage` takes an image's address, as NSH's does. */
class Onto implements Paint {
  constructor(
    readonly cx: CanvasRenderingContext2D,
    private readonly get: TreeImages["get"],
  ) {}
  setAlpha = (a: number) => {
    this.cx.globalAlpha = a;
  };
  save = () => this.cx.save();
  restore = () => this.cx.restore();
  translate = (x: number, y: number) => this.cx.translate(x, y);
  scale = (x: number, y: number) => this.cx.scale(x, y);
  rotate = (a: number) => this.cx.rotate(a);
  transform = (a: number, b: number, c: number, d: number, e: number, f: number) => this.cx.transform(a, b, c, d, e, f);
  beginPath = () => this.cx.beginPath();
  moveTo = (x: number, y: number) => this.cx.moveTo(x, y);
  lineTo = (x: number, y: number) => this.cx.lineTo(x, y);
  closePath = () => this.cx.closePath();
  clip = () => this.cx.clip();
  drawImage = (url: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => {
    const image = this.get(url);
    if (image) this.cx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  };
}

/** A canvas drawing the tree's marks; `width`: a line's, of so many points of the screen plus so many units of the tree. */
const strokesOn = (cx: CanvasRenderingContext2D, width: (screen: number, world: number) => number): Strokes => ({
  setAlpha: (a) => {
    cx.globalAlpha = a;
  },
  setStroke: (colour) => {
    cx.strokeStyle = colour;
  },
  setWidth: (screen, world = 0) => {
    cx.lineWidth = width(screen, world);
  },
  beginPath: () => cx.beginPath(),
  moveTo: (x, y) => cx.moveTo(x, y),
  lineTo: (x, y) => cx.lineTo(x, y),
  arc: (x, y, r, from, to, counterclockwise) => cx.arc(x, y, r, from, to, counterclockwise),
  stroke: () => cx.stroke(),
});

const sheetOf = (width: number, height: number): Sheet => {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return { canvas, cx: canvas.getContext("2d")!, at: { x: 0, y: 0, s: 0 } };
};

export class TreeCanvas {
  view: Place = { x: 0, y: 0, s: 0 };
  size: Size = { width: 0, height: 0 };
  ratio = 1;
  /** Draws over the tree after each drawing of it, in points. */
  over: (cx: CanvasRenderingContext2D) => void = () => {};

  readonly model: TreeModel;
  private readonly art: Art;
  private readonly shift: AscShift | undefined;
  /** The ascendancy shown in full, by its id and its name: the art is told by either. */
  private readonly own: Set<string>;
  private readonly cx: CanvasRenderingContext2D;
  private lit: Lit = { had: new Set(), now: new Set() };
  private readonly all: Boxed;
  private readonly nodes: Placed[];
  private readonly uses: ImageUse[];
  /** Everything there is to see. */
  readonly bounds: Box;
  private sheet: Sheet | undefined;
  /** The images the sheet holds. */
  private held = new Set<number>();
  private layer: Sheet | undefined;
  private whole: Sheet | undefined;
  /** The sheet, or the whole tree's drawing, is of another state than the tree's. */
  private stale = true;
  private wholeStale = true;
  private frame = 0;
  private resting = 0;
  private moving = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    { art, model, ascendancy, shift }: Tree,
    private readonly classId: number,
    private readonly images: TreeImages,
  ) {
    [this.art, this.model, this.shift] = [art, model, shift];
    this.own = new Set([ascendancy, model.ascendancies.get(ascendancy)!.name]);
    this.cx = canvas.getContext("2d")!;
    const data = art.data;
    this.uses = imageUses(data, model, data.artScale ?? ART_SCALE, shift);
    this.all = boxed(art, model, shift);
    this.nodes = this.all.nodes;
    const main = this.nodes.filter((p) => p.n.kind !== "ascStart");
    this.bounds = { x0: Math.min(...main.map((p) => p.x0)), y0: Math.min(...main.map((p) => p.y0)), x1: Math.max(...main.map((p) => p.x1)), y1: Math.max(...main.map((p) => p.y1)) };
    for (const g of data.groups) {
      const e = art.groupAsc(g) && !(shift && art.groupAsc(g) === shift.id) ? spriteExtent(art, g[2]) : undefined;
      if (!e) continue;
      const b = this.bounds;
      Object.assign(b, { x0: Math.min(b.x0, g[0] - e.hw), y0: Math.min(b.y0, g[1] - e.hh), x1: Math.max(b.x1, g[0] + e.hw), y1: Math.max(b.y1, g[1] + e.hh) });
    }
  }

  // ---- what it shows

  light(lit: Lit): void {
    this.lit = lit;
    this.stale = this.wholeStale = true;
    this.draw();
  }
  /** More of the images are there: drawn with them. */
  refresh(): void {
    this.stale = this.wholeStale = true;
    this.draw();
  }

  resize(width: number, height: number, ratio: number): void {
    if (width === this.size.width && height === this.size.height && ratio === this.ratio) return;
    // what is in the middle stays there
    const { x, y, s } = this.view;
    this.view = { x: x + (width - this.size.width) / 2, y: y + (height - this.size.height) / 2, s };
    this.size = { width, height };
    this.ratio = ratio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.stale = true;
    this.paint();
  }

  // ---- the view

  setView(v: Place): void {
    cancelAnimationFrame(this.moving);
    this.moving = 0;
    this.view = v;
    this.draw();
  }
  pan(dx: number, dy: number): void {
    // some of the tree stays in the view
    const b = this.bounds;
    const { width, height } = this.size;
    const { x, y, s } = this.view;
    const keep = (at: number, lo: number, hi: number, side: number) => Math.min(side * 0.75 - lo * s, Math.max(side * 0.25 - hi * s, at));
    this.setView({ x: keep(x + dx, b.x0, b.x1, width), y: keep(y + dy, b.y0, b.y1, height), s });
  }
  zoom(factor: number, px = this.size.width / 2, py = this.size.height / 2): void {
    this.setView(zoomAbout(this.view, px, py, factor, this.limits()));
  }
  /** Two fingers: the one that was at `from` is at `to`, the other stays at `other`. */
  pinch(from: { x: number; y: number }, to: { x: number; y: number }, other: { x: number; y: number }): void {
    const far = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
    this.zoom(far(to) / far(from), (from.x + other.x) / 2, (from.y + other.y) / 2);
    this.pan((to.x - from.x) / 2, (to.y - from.y) / 2);
  }
  /** The app's, whose closest is by the height of the canvas; one as low as a page's still comes near enough to read. */
  private limits = () => {
    const { min, max } = zoomLimits(this.model, this.size);
    return { min, max: Math.max(max, NEAREST) };
  };

  /** The view of all of `box`, no nearer than the closest zoom. */
  viewOf(box: Box): Place {
    const v = fitView(box, this.size);
    const { max } = this.limits();
    return v.s <= max ? v : zoomAbout(v, this.size.width / 2, this.size.height / 2, max / v.s, { min: 0, max });
  }
  /** Moves the view to `to` in `ms`. */
  glide(to: Place, ms: number): void {
    if (!ms || !this.view.s) return this.setView(to);
    cancelAnimationFrame(this.moving);
    const from = this.view;
    const { width, height } = this.size;
    const mid = (v: Place) => toTree(v, { x: width / 2, y: height / 2 });
    const [a, b] = [mid(from), mid(to)];
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      const e = t * t * (3 - 2 * t);
      const s = from.s * (to.s / from.s) ** e;
      // the middle moves as fast on the screen as the scale lets it
      const k = Math.abs(to.s - from.s) < 1e-9 ? e : (1 / from.s - 1 / s) / (1 / from.s - 1 / to.s);
      this.view = t === 1 ? to : { x: width / 2 - (a.x + (b.x - a.x) * k) * s, y: height / 2 - (a.y + (b.y - a.y) * k) * s, s };
      this.moving = t === 1 ? 0 : requestAnimationFrame(step);
      this.draw();
    };
    this.moving = requestAnimationFrame(step);
  }

  /** The node at a point of the canvas; `least`: how far from it still points at it, in points. */
  at(x: number, y: number, least: number): PlacedNode | undefined {
    const p = toTree(this.view, { x, y });
    return nodeAt(this.model, p.x, p.y, least / this.view.s);
  }
  isLit = (id: number): boolean => this.lit.had.has(id) || this.lit.now.has(id);
  /** Where a node is on the canvas, and how large, in points. */
  placeOf(n: PlacedNode): { x: number; y: number; r: number } {
    const { x, y, s } = this.view;
    return { x: x + n.x * s, y: y + n.y * s, r: n.r * s * this.grown(n, s) };
  }

  // ---- the drawing

  /** Asks for a drawing at the next frame. */
  draw(): void {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  }

  /** Draws it now. */
  paint(): void {
    const { width, height } = this.canvas;
    if (!width || !height || !this.view.s) return;
    const { ratio, view, sheet } = this;
    const at = { x: view.x * ratio, y: view.y * ratio, s: view.s * ratio };
    const same = !!sheet && Math.abs(sheet.at.s / at.s - 1) < 1e-6;
    const covers = same && at.x <= sheet.at.x && at.y <= sheet.at.y && at.x - sheet.at.x + sheet.canvas.width >= width && at.y - sheet.at.y + sheet.canvas.height >= height;
    clearTimeout(this.resting);
    if (!sheet || this.stale || (same && !covers)) this.make(at);
    else if (!same) {
      // drawn at each step of a zoom, the glow alone keeps the graphics card behind, for frames of 50 to 100 ms
      this.resting = window.setTimeout(() => {
        this.stale = true;
        this.draw();
      }, REST);
    }
    const cx = this.cx;
    const s = this.sheet!;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.fillStyle = GROUND;
    cx.fillRect(0, 0, width, height);
    const k = at.s / s.at.s;
    if (Math.abs(k - 1) < 1e-6) cx.drawImage(s.canvas, Math.round(at.x - s.at.x), Math.round(at.y - s.at.y));
    else {
      if (this.whole) this.lay(this.whole, at);
      this.lay(s, at);
    }
    cx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.over(cx);
    if (this.wholeStale && !this.moving) {
      this.wholeStale = false;
      setTimeout(() => this.makeWhole(), REST * 2);
    }
  }

  /** Draws a sheet where the view `at` has it, stretched. */
  private lay(s: Sheet, at: Place): void {
    const k = at.s / s.at.s;
    this.cx.drawImage(s.canvas, at.x - s.at.x * k, at.y - s.at.y * k, s.canvas.width * k, s.canvas.height * k);
  }

  /** Makes the sheet for the view `at`, in pixels. */
  private make(at: Place): void {
    const { width, height } = this.canvas;
    const [mx, my] = [Math.round(width * BEYOND), Math.round(height * BEYOND)];
    const [w, h] = [width + mx * 2, height + my * 2];
    if (this.sheet?.canvas.width !== w || this.sheet.canvas.height !== h) this.sheet = sheetOf(w, h);
    const { sheet } = this;
    const was = sheet.at;
    const same = !this.stale && Math.abs(was.s / at.s - 1) < 1e-6;
    // moved by whole pixels, what it has stays as it is: only what comes into it is drawn
    const [dx, dy] = same ? [Math.round(at.x + mx - was.x), Math.round(at.y + my - was.y)] : [w, h];
    if (Math.abs(dx) < w && Math.abs(dy) < h) {
      sheet.at = { x: was.x + dx, y: was.y + dy, s: was.s };
      sheet.cx.globalCompositeOperation = "copy";
      sheet.cx.drawImage(sheet.canvas, dx, dy);
      sheet.cx.globalCompositeOperation = "source-over";
      // and the edge of what it had again: what glows beyond it shines into it
      const far = this.glow(at.s).far;
      const [wide, high] = [Math.min(w, Math.abs(dx) + far), Math.min(h, Math.abs(dy) + far)];
      if (dx) this.tree(sheet, { x: dx > 0 ? 0 : w - wide, y: 0, w: wide, h });
      if (dy) this.tree(sheet, { x: 0, y: dy > 0 ? 0 : h - high, w, h: high });
    } else {
      sheet.at = { x: at.x + mx, y: at.y + my, s: at.s };
      this.held = new Set();
      this.tree(sheet);
    }
    this.stale = false;
    this.images.tidy();
  }

  private makeWhole(): void {
    const b = this.bounds;
    const s = WHOLE / (b.x1 - b.x0);
    this.whole ??= sheetOf(WHOLE, Math.round((b.y1 - b.y0) * s));
    this.whole.at = { x: -b.x0 * s, y: -b.y0 * s, s };
    this.tree(this.whole);
  }

  /** How wide the two glows of this chapter's part are at a scale, and how far from it they reach, in pixels. */
  private glow(s: number): { wide: number[]; far: number } {
    const p = s / this.ratio;
    const wide = [Math.min(40, Math.max(7, p * 200)), Math.min(14, Math.max(2, p * 60))].map((w) => w * this.ratio);
    return { wide, far: Math.ceil(wide[0]! * 1.5) };
  }

  /** Draws the tree on `sheet` (on its part `on`, in pixels), as its `at` says: all of it in the app's way, then this
   * chapter's part again, glowing. */
  private tree(sheet: Sheet, on: Rect = { x: 0, y: 0, w: sheet.canvas.width, h: sheet.canvas.height }): void {
    const { canvas, at } = sheet;
    // what glows outside the part shines into it
    const { wide, far } = this.glow(at.s);
    const x = Math.max(0, on.x - far);
    const y = Math.max(0, on.y - far);
    const part: Rect = { x, y, w: Math.min(canvas.width, on.x + on.w + far) - x, h: Math.min(canvas.height, on.y + on.h + far) - y };
    const { data } = this.art;
    const box = { x0: (part.x - at.x) / at.s, y0: (part.y - at.y) / at.s, x1: (part.x + part.w - at.x) / at.s, y1: (part.y + part.h - at.y) / at.s };
    // the copies for this scale: the view is told as the sheet's, whose pixels are the screen's
    const wanted = detailOf(data, this.uses, { x: at.x, y: at.y, s: at.s, width: canvas.width, height: canvas.height, ratio: 1 });
    const detail = this.images.best(data.images, wanted);
    // a part drawn again leaves the others' images in use
    const drawn = sheet === this.sheet ? this.held : new Set<number>();
    const both = new Set([...this.lit.had, ...this.lit.now]);
    const { nodes, data: seen } = within(this.all, data, box);
    const put = (cx: CanvasRenderingContext2D, only: { nodes: Placed[]; connectors: Connector[] } | null) => {
      cx.setTransform(at.s, 0, 0, at.s, at.x, at.y);
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = "medium";
      const onto = new Onto(cx, this.images.get);
      const art: Art = { ...this.art, data: only ? { ...seen, connectors: only.connectors } : seen, detail, drawn };
      paintTree(onto, art, {
        classId: this.classId,
        own: this.own,
        // the background goes on to the edge of the view
        bounds: box,
        nodes: only?.nodes ?? nodes,
        on: (id) => both.has(id),
        connector: connectorsOf(this.model, both),
        at: (asc, draw) => shiftedFor(onto, this.shift, asc, draw),
        bare: only !== null,
      });
      cx.setTransform(1, 0, 0, 1, 0, 0);
    };
    const { cx } = sheet;
    /** Keeps what is drawn on `to` until its `restore` to `r`. */
    const clip = (to: CanvasRenderingContext2D, r: Rect) => {
      to.setTransform(1, 0, 0, 1, 0, 0);
      to.save();
      to.beginPath();
      to.rect(r.x, r.y, r.w, r.h);
      to.clip();
    };
    clip(cx, on);
    cx.globalAlpha = 1;
    cx.fillStyle = GROUND;
    cx.fillRect(on.x, on.y, on.w, on.h);
    put(cx, null);
    this.way(cx, at, this.lit.had, both, WAY[0]);

    const now = this.lit.now;
    const fresh = nodes.filter((p) => now.has(p.n.id));
    const joins = seen.connectors.filter((c) => both.has(c[0]!) && both.has(c[1]!) && (now.has(c[0]!) || now.has(c[1]!)));
    if (fresh.length || joins.length) {
      if (this.layer?.canvas.width !== canvas.width || this.layer.canvas.height !== canvas.height) this.layer = sheetOf(canvas.width, canvas.height);
      const { layer } = this;
      clip(layer.cx, part);
      layer.cx.clearRect(part.x, part.y, part.w, part.h);
      put(layer.cx, { nodes: [], connectors: joins });
      this.way(layer.cx, at, now, both, WAY[1]);
      put(layer.cx, { nodes: fresh, connectors: [] });
      layer.cx.restore();
      GLOW.forEach((colour, i) => {
        cx.shadowColor = colour;
        cx.shadowBlur = wide[i]!;
        cx.drawImage(layer.canvas, part.x, part.y, part.w, part.h, part.x, part.y, part.w, part.h);
      });
      cx.shadowColor = "transparent";
      cx.shadowBlur = 0;
      // over the glow of the lines beside them, what was there before
      put(cx, { nodes: nodes.filter((q) => this.lit.had.has(q.n.id)), connectors: [] });
    }
    this.taken(cx, at, nodes);
    if (this.lit.sets) {
      cx.setTransform(at.s, 0, 0, at.s, at.x, at.y);
      drawWeaponSets(strokesOn(cx, (screen, world) => (screen * this.ratio) / at.s + world), this.model, both, this.lit.sets);
    }
    cx.restore();
    this.images.need(data.images, wanted, detail, drawn);
  }

  /** Where the tree's own lines are too thin to follow, a line over those between the passives taken, one of them of
   * `of`, no thinner than can be seen. */
  private way(cx: CanvasRenderingContext2D, at: Place, of: Set<number>, both: Set<number>, colour: string): void {
    const least = (LEAST.line * this.ratio) / at.s;
    if (least < LINE) return;
    const now = this.lit.now;
    cx.setTransform(at.s, 0, 0, at.s, at.x, at.y);
    cx.lineCap = "round";
    cx.lineWidth = least;
    cx.strokeStyle = colour;
    cx.beginPath();
    for (const e of this.model.edges) if (both.has(e.a) && both.has(e.b) && (of === now ? now.has(e.a) || now.has(e.b) : !now.has(e.a) && !now.has(e.b))) edgePath(cx, e);
    cx.stroke();
    cx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** How many times its size a passive taken is drawn, `point` screen points a tree unit: 1 where it is large enough. */
  private grown(n: PlacedNode, point: number): number {
    if (!this.isLit(n.id) || n.kind === "classStart" || n.kind === "ascStart") return 1;
    return Math.max(1, (n.kind === "normal" ? LEAST.normal : LEAST.notable) / (n.r * point));
  }

  /** A node of the art `scale` pixels a tree unit, at (0, 0): from the copies of its images for that size. */
  private drawNode(cx: CanvasRenderingContext2D, s: NodeSprites, on: boolean, scale: number): void {
    const { data } = this.art;
    const wanted: Detail = data.images.map((img, i) => copyFor(img.smaller?.length ?? 0, this.uses[i]!.unit, scale));
    const detail = this.images.best(data.images, wanted);
    const drawn = new Set<number>();
    drawHovered(new Onto(cx, this.images.get), { ...this.art, detail, drawn }, s, on, 0, 0);
    this.images.need(data.images, wanted, detail, drawn);
  }

  /** The passives taken again, where they are smaller than can be seen: as large as that. */
  private taken(cx: CanvasRenderingContext2D, at: Place, nodes: Placed[]): void {
    const grown = nodes.map(({ n, s }) => ({ n, s, k: this.grown(n, at.s / this.ratio) })).filter(({ k }) => k > 1);
    cx.setTransform(at.s, 0, 0, at.s, at.x, at.y);
    cx.beginPath();
    for (const { n, k } of grown) {
      if (n.kind !== "normal") continue;
      cx.moveTo(n.x + n.r * k, n.y);
      cx.arc(n.x, n.y, n.r * k, 0, Math.PI * 2);
    }
    cx.fillStyle = WAY[1];
    cx.fill();
    for (const { n, s, k } of grown) {
      if (n.kind === "normal") continue;
      cx.setTransform(at.s * k, 0, 0, at.s * k, at.x + n.x * at.s, at.y + n.y * at.s);
      this.drawNode(cx, s, true, at.s * k);
    }
    cx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** A node's icon as a picture's address, for its card; `better` runs once a sharper one can be made. */
  icon(n: PlacedNode, better: () => void): string | undefined {
    const s = this.art.byNode.get(n.id);
    if (!s?.baseOn && !s?.frameOn) return undefined;
    const side = 120;
    const { cx, canvas } = sheetOf(side, side);
    const { data } = this.art;
    const e = spriteExtent(this.art, s.frameOn || s.baseOn)!;
    const k = side / 2 / Math.max(e.hw, e.hh);
    const wanted = data.images.map(() => 0);
    const detail = this.images.best(data.images, wanted);
    const onto = new Onto(cx, this.images.get);
    cx.setTransform(k, 0, 0, k, side / 2, side / 2);
    cx.imageSmoothingQuality = "high";
    const drawn = new Set<number>();
    drawHovered(onto, { ...this.art, detail, drawn }, s, true, 0, 0);
    if ([...drawn].some((i) => detail[i] !== wanted[i])) {
      this.images.need(data.images, wanted, detail, drawn);
      void this.images.all().then(better, () => {});
    }
    return canvas.toDataURL();
  }

  /** Draws node `id` as the one pointed at, over the tree. */
  drawHovered(cx: CanvasRenderingContext2D, id: number): void {
    const n = this.model.byId.get(id);
    const s = n && this.art.byNode.get(id);
    if (!n || !s || n.kind === "classStart" || n.kind === "ascStart") return;
    const { x, y, s: view } = this.view;
    const k = view * this.grown(n, view);
    cx.save();
    cx.translate(x + n.x * view, y + n.y * view);
    cx.scale(k, k);
    this.drawNode(cx, s, this.isLit(id), k * this.ratio);
    cx.restore();
  }
}
