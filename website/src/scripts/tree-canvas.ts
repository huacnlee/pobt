// The passive tree on a canvas, drawn and moved by the app's own code (src/editor/pages/tree: paint.ts, detail.ts, view.ts,
// layout.ts). A drawing of the tree a little larger than the view is kept (the sheet) and moved with it, and made again
// when the view goes past it or rests at another scale; under it, for what it has not, the whole tree small.
import { type Detail, detailOf, type ImageUse, imageUses } from "../../../src/editor/pages/tree/detail";
import { artNodes, type AscShift, connectorsOf, nodeAt, type PlacedNode, type TreeModel } from "../../../src/editor/pages/tree/layout";
import { type Art, ART_SCALE, type Connector, drawHovered, type NodeSprites, type Paint, paintTree, shiftedFor, spriteExtent } from "../../../src/editor/pages/tree/paint";
import { fitView, type Place, type Size, toTree, zoomAbout, zoomLimits } from "../../../src/editor/pages/tree/view";
import type { Tree } from "../lib/tree-data";
import type { TreeImages } from "./tree-images";

export type Box = { x0: number; y0: number; x1: number; y1: number };
/** The passives taken: before this chapter, and in it. */
export interface Lit {
  had: Set<number>;
  now: Set<number>;
}
interface Placed extends Box {
  n: PlacedNode;
  s: NodeSprites;
}
interface Sheet {
  canvas: HTMLCanvasElement;
  cx: CanvasRenderingContext2D;
  /** The view it was made for, in pixels: pixel = x + s × tree. */
  at: Place;
}

/** How long the view rests before it is drawn again at its scale, in ms: the app's. */
const REST = 120;
/** A drawing made in less than this is made for each step of a zoom. */
const QUICK = 7;
/** What the sheet has beyond the view, each side, of the view's width and height. */
const BEYOND = 0.25;
/** The width of the whole tree's small drawing, in pixels. */
const WHOLE = 1400;
const GROUND = "#0b0c0f";
const GLOW = ["#ffb52e", "#ffe9a8"] as const;

const meets = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** A canvas whose `drawImage` takes an image's address, as NSH's does. */
class Onto implements Paint {
  constructor(
    readonly cx: CanvasRenderingContext2D,
    private readonly get: TreeImages["get"],
  ) {}
  set globalAlpha(a: number) {
    this.cx.globalAlpha = a;
  }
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
  /** How long the drawings took, in ms: for the tests' measurements. */
  readonly took: number[] = [];

  readonly model: TreeModel;
  private readonly art: Art;
  private readonly shift: AscShift | undefined;
  /** The ascendancy shown in full, by its id and its name: the art is told by either. */
  private readonly own: Set<string>;
  private readonly cx: CanvasRenderingContext2D;
  private lit: Lit = { had: new Set(), now: new Set() };
  private readonly nodes: Placed[];
  private readonly lines: (Box & { c: Connector })[];
  private readonly groups: (Box & { g: Art["data"]["groups"][number] })[];
  private readonly uses: ImageUse[];
  private sheet: Sheet | undefined;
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
    this.nodes = artNodes(model, art).map(({ n, s }) => {
      let r = 0;
      for (const sprite of [s.baseOn, s.baseOff, s.frameOn, s.frameOff, s.effect]) {
        const e = sprite ? spriteExtent(art, Math.abs(sprite)) : undefined;
        if (e) r = Math.max(r, e.hw, e.hh);
      }
      return { n, s, x0: n.x - r, y0: n.y - r, x1: n.x + r, y1: n.y + r };
    });
    const moved = (asc: string | undefined) => (shift && asc === shift.id ? shift : { dx: 0, dy: 0 });
    this.lines = data.connectors.map((c) => {
      const { dx, dy } = moved(model.byId.get(c[0]!)?.ascendancy);
      const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const at of c[2] === 0 ? [3] : [3, 10]) {
        const [ox, oy, ux, uy, vx, vy, t] = c.slice(at, at + 7) as [number, number, number, number, number, number, number];
        const k = c[2] === 0 ? Math.max(1, t) : 1;
        for (const [x, y] of [[0, 0], [ux * k, uy * k], [vx, vy], [ux * k + vx, uy * k + vy]] as const) {
          box.x0 = Math.min(box.x0, ox + x + dx);
          box.x1 = Math.max(box.x1, ox + x + dx);
          box.y0 = Math.min(box.y0, oy + y + dy);
          box.y1 = Math.max(box.y1, oy + y + dy);
        }
      }
      return { ...box, c };
    });
    this.groups = data.groups.map((g) => {
      const { dx, dy } = moved(art.groupAsc(g));
      const { hw, hh } = spriteExtent(art, g[2]) ?? { hw: 0, hh: 0 };
      // a half's top is as tall again above its centre
      return { g, x0: g[0] + dx - hw, y0: g[1] + dy - hh * 2, x1: g[0] + dx + hw, y1: g[1] + dy + hh * 2 };
    });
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
    const b = this.model.bounds;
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
  private limits = () => zoomLimits(this.model, this.size);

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
  /** Where a node is on the canvas, and how large, in points. */
  placeOf(n: PlacedNode): { x: number; y: number; r: number } {
    const { x, y, s } = this.view;
    return { x: x + n.x * s, y: y + n.y * s, r: n.r * s };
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
    if (!sheet || this.stale || (same && !covers) || (!same && (this.took.at(-1) ?? 0) < QUICK)) this.make(at);
    else if (!same) {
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
    this.sheet.at = { x: at.x + mx, y: at.y + my, s: at.s };
    const from = performance.now();
    this.tree(this.sheet);
    this.took.push(performance.now() - from);
    this.stale = false;
    this.images.tidy();
  }

  private makeWhole(): void {
    const b = this.model.bounds;
    const s = WHOLE / (b.x1 - b.x0);
    this.whole ??= sheetOf(WHOLE, Math.round((b.y1 - b.y0) * s));
    this.whole.at = { x: -b.x0 * s, y: -b.y0 * s, s };
    this.tree(this.whole);
  }

  /** Draws the tree on `sheet`, as its `at` says: all of it in the app's way, then this chapter's part again, glowing. */
  private tree(sheet: Sheet): void {
    const { canvas, at } = sheet;
    const { data } = this.art;
    const box = { x0: -at.x / at.s, y0: -at.y / at.s, x1: (canvas.width - at.x) / at.s, y1: (canvas.height - at.y) / at.s };
    // the copies for this scale: the view is told as the sheet's, whose pixels are the screen's
    const wanted = detailOf(data, this.uses, { x: at.x, y: at.y, s: at.s, width: canvas.width, height: canvas.height, ratio: 1 });
    const detail = this.images.best(data.images, wanted);
    const drawn = new Set<number>();
    const both = new Set([...this.lit.had, ...this.lit.now]);
    const part = { ...data, connectors: this.lines.filter((l) => meets(l, box)).map((l) => l.c), groups: this.groups.filter((g) => meets(g, box)).map((g) => g.g) };
    const nodes = this.nodes.filter((n) => meets(n, box));
    const b = this.model.bounds;
    const bounds = { x0: Math.max(b.x0, box.x0), y0: Math.max(b.y0, box.y0), x1: Math.min(b.x1, box.x1), y1: Math.min(b.y1, box.y1) };
    const put = (cx: CanvasRenderingContext2D, only: { nodes: Placed[]; connectors: Connector[] } | null) => {
      cx.setTransform(at.s, 0, 0, at.s, at.x, at.y);
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = "medium";
      const onto = new Onto(cx, this.images.get);
      const art: Art = { ...this.art, data: only ? { ...part, connectors: only.connectors } : part, detail, drawn };
      paintTree(onto, art, {
        classId: this.classId,
        own: this.own,
        bounds,
        nodes: only?.nodes ?? nodes,
        on: (id) => both.has(id),
        connector: connectorsOf(this.model, both),
        at: (asc, draw) => shiftedFor(onto, this.shift, asc, draw),
        bare: only !== null,
      });
      cx.setTransform(1, 0, 0, 1, 0, 0);
    };
    const { cx } = sheet;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.globalAlpha = 1;
    cx.fillStyle = GROUND;
    cx.fillRect(0, 0, canvas.width, canvas.height);
    put(cx, null);

    const now = this.lit.now;
    const fresh = nodes.filter((p) => now.has(p.n.id));
    const joins = part.connectors.filter((c) => both.has(c[0]!) && both.has(c[1]!) && (now.has(c[0]!) || now.has(c[1]!)));
    if (fresh.length || joins.length) {
      if (this.layer?.canvas.width !== canvas.width || this.layer.canvas.height !== canvas.height) this.layer = sheetOf(canvas.width, canvas.height);
      const { layer } = this;
      layer.cx.setTransform(1, 0, 0, 1, 0, 0);
      layer.cx.clearRect(0, 0, canvas.width, canvas.height);
      put(layer.cx, { nodes: fresh, connectors: joins });
      const p = at.s / this.ratio;
      const wide = [Math.min(40, Math.max(7, p * 200)), Math.min(14, Math.max(2, p * 60))];
      GLOW.forEach((colour, i) => {
        cx.shadowColor = colour;
        cx.shadowBlur = wide[i]! * this.ratio;
        cx.drawImage(layer.canvas, 0, 0);
      });
      cx.shadowColor = "transparent";
      cx.shadowBlur = 0;
      // over the glow of the lines beside them, what was there before
      put(cx, { nodes: nodes.filter((q) => this.lit.had.has(q.n.id)), connectors: [] });
    }
    this.images.need(data.images, wanted, detail, drawn);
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
    const { x, y, s: k } = this.view;
    const data = this.art.data;
    const wanted: Detail = detailOf(data, this.uses, { x, y, s: k, ...this.size, ratio: this.ratio });
    const detail = this.images.best(data.images, wanted);
    const drawn = new Set<number>();
    cx.save();
    cx.translate(x, y);
    cx.scale(k, k);
    drawHovered(new Onto(cx, this.images.get), { ...this.art, detail, drawn }, s, this.lit.had.has(id) || this.lit.now.has(id), n.x, n.y);
    cx.restore();
    this.images.need(data.images, wanted, detail, drawn);
  }
}
