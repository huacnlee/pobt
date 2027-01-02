// What is drawn on a canvas, kept as a list the GPU draws again at any place and scale (ext/pobt-native's tree_gpu.rs):
// a `Recorder` stands in for the 2D canvas paint.ts and marks.ts draw on, so the tree is drawn by the same code in both.
// It knows only what those use. No NSH in it.
import type { Pen } from "./canvas-pen";

/** A line's width: so many points of the screen plus so many units of the tree. */
export type Width = { screen: number; world: number };

/** How many numbers one thing drawn takes in `Scene.items`, and what they are: tree_gpu.rs `Item`. */
export const ITEM = 16;

export type Scene = {
  /** The images drawn from: their files, the whole one first, then its copies of half the size each. */
  images: string[][];
  items: number[];
};

const IMAGE = 0;
const LINE = 1;
const ARC = 2;
const DISC = 3;

const TAU = Math.PI * 2;

/** `#rgb`, `#rrggbb` or `#rrggbbaa` in 0..1. */
function rgba(css: string): [number, number, number, number] {
  let h = css.replace(/^#/, "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const at = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [at(0), at(2), at(4), h.length >= 8 ? at(6) : 1];
}

type Matrix = [number, number, number, number, number, number];
type Shape = { x: number; y: number; r: number; a0: number; sweep: number } | { x1: number; y1: number; x2: number; y2: number };

export class Recorder implements Pen {
  private alpha = 1;
  private strokeColour = "#000000";
  private fillColour = "#000000";
  private width: Width = { screen: 0, world: 1 };
  private cap: "butt" | "round" = "round";
  private m: Matrix = [1, 0, 0, 1, 0, 0];
  /** How much of an arc's texture its kite shows (paint.ts `drawConnector`); 1: all of what is drawn. */
  private kite = 1;
  private kept: { m: Matrix; kite: number; alpha: number }[] = [];
  private points: [number, number][] = [];
  private shapes: Shape[] = [];
  private index = new Map<string, number>();
  private images: string[][] = [];
  private items: number[] = [];

  /** `copies`: the smaller copies of an image, a half the size each, by its address. */
  constructor(private copies: (url: string) => string[] | undefined = () => undefined) {}

  scene(): Scene {
    return { images: this.images, items: this.items };
  }

  setAlpha(alpha: number): void {
    this.alpha = alpha;
  }
  setStroke(colour: string): void {
    this.strokeColour = colour;
  }
  setFill(colour: string): void {
    this.fillColour = colour;
  }
  setWidth(screen: number, world = 0): void {
    this.width = { screen, world };
  }
  setCap(cap: "butt" | "round"): void {
    this.cap = cap;
  }

  save(): void {
    this.kept.push({ m: this.m, kite: this.kite, alpha: this.alpha });
  }
  restore(): void {
    const k = this.kept.pop();
    if (!k) return;
    this.m = k.m;
    this.kite = k.kite;
    this.alpha = k.alpha;
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    const [A, B, C, D, E, F] = this.m;
    this.m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
  }
  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x: number, y: number): void {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(angle: number): void {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    this.transform(c, s, -s, c, 0, 0);
  }

  beginPath(): void {
    this.points = [];
    this.shapes = [];
  }
  moveTo(x: number, y: number): void {
    this.points.push([x, y]);
  }
  lineTo(x: number, y: number): void {
    const [x1, y1] = this.points[this.points.length - 1] ?? [x, y];
    this.shapes.push({ x1, y1, x2: x, y2: y });
    this.points.push([x, y]);
  }
  closePath(): void {}
  arc(x: number, y: number, r: number, from: number, to: number): void {
    this.shapes.push({ x, y, r, a0: from, sweep: to - from });
  }
  /** The one clip there is: the kite of an arc's texture, whose corners are (1, 1), (0, t), (0, 0), (t, 0) of it. */
  clip(): void {
    const [far, , o, along] = this.points;
    if (!far || !o || !along) return;
    const [ux, uy] = [along[0] - o[0], along[1] - o[1]];
    const [, side] = this.points;
    const [vx, vy] = [side![0] - o[0], side![1] - o[1]];
    // far = (u + v) / t, where u and v are the two sides
    const size = Math.hypot(far[0] - o[0], far[1] - o[1]);
    if (size > 0) this.kite = Math.min(1, Math.hypot(ux + vx, uy + vy) / size);
  }

  drawImage(url: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void {
    let image = this.index.get(url);
    if (image === undefined) {
      image = this.images.length;
      this.index.set(url, image);
      this.images.push([url, ...(this.copies(url) ?? [])]);
    }
    const [a, b, c, d, e, f] = this.m;
    this.items.push(
      a * dx + c * dy + e, b * dx + d * dy + f, a * dw, b * dw,
      c * dh, d * dh, this.alpha, this.kite,
      sx, sy, sx + sw, sy + sh,
      IMAGE, image, 0, 0,
    );
  }

  /** One tile of the ground, which goes on over the whole view wherever it is. */
  ground(url: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void {
    this.drawImage(url, sx, sy, sw, sh, dx, dy, dw, dh);
    this.items[this.items.length - 2] = 1;
  }

  stroke(): void {
    const w = this.width;
    const colour = rgba(this.strokeColour);
    // Each part of a path is drawn by itself: translucent, round ends would show twice where parts meet.
    const round = this.cap === "round" && this.alpha * colour[3] >= 1 ? 1 : 0;
    for (const s of this.shapes) {
      if ("r" in s) this.shape(ARC, [s.x, s.y, s.r, 0], s.a0, Math.max(-TAU, Math.min(TAU, s.sweep)), colour, w, round);
      else this.shape(LINE, [s.x1, s.y1, s.x2, s.y2], 0, 0, colour, w, round);
    }
  }
  /** Fills the circles of the path. */
  fill(): void {
    for (const s of this.shapes) if ("r" in s) this.shape(DISC, [s.x, s.y, s.r, 0], 0, TAU, rgba(this.fillColour), { screen: 0, world: 0 }, 0);
  }
  /** Shapes are drawn moved only, never turned or scaled. */
  private shape(kind: number, at: [number, number, number, number], a: number, b: number, colour: [number, number, number, number], w: Width, round: number): void {
    const [, , , , e, f] = this.m;
    const to = kind === LINE ? [at[0] + e, at[1] + f, at[2] + e, at[3] + f] : [at[0] + e, at[1] + f, at[2], 0];
    this.items.push(...to, a, b, this.alpha, 1, ...colour, kind, w.screen, w.world, round);
  }
}
