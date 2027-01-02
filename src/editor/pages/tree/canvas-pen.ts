// The tree drawn on NSH's 2D canvas: what paint.ts, marks.ts and glyphs.ts draw with (`Pen`), whose widths and alpha may
// follow animated values.
import type { AnimatedNode, CanvasRenderingContext2D } from "nsh";
import type { Ink } from "./glyphs";
import type { Paint } from "./paint";

/** All the tree is drawn with: a canvas's (`CanvasPen`), or the GPU's recorder (record.ts). */
export interface Pen extends Ink, Paint {}

export class CanvasPen implements Pen {
  /** `width`: a line's width of so many points of the screen plus so many units of the tree; `fade`: multiplies every
   * alpha. */
  constructor(
    private readonly cx: CanvasRenderingContext2D,
    private readonly width: (screen: number, world: number) => number | AnimatedNode,
    private readonly fade?: AnimatedNode,
  ) {}

  setAlpha(alpha: number): void {
    this.cx.globalAlpha = this.fade ? this.fade.mul(alpha) : alpha;
  }
  setStroke(colour: string): void {
    this.cx.strokeStyle = colour;
  }
  setFill(colour: string): void {
    this.cx.fillStyle = colour;
  }
  setWidth(screen: number, world = 0): void {
    this.cx.lineWidth = this.width(screen, world);
  }
  setCap(cap: "butt" | "round"): void {
    this.cx.lineCap = cap;
  }

  save(): void {
    this.cx.save();
  }
  restore(): void {
    this.cx.restore();
  }
  translate(x: number, y: number): void {
    this.cx.translate(x, y);
  }
  scale(x: number, y: number): void {
    this.cx.scale(x, y);
  }
  rotate(angle: number): void {
    this.cx.rotate(angle);
  }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.cx.transform(a, b, c, d, e, f);
  }
  beginPath(): void {
    this.cx.beginPath();
  }
  moveTo(x: number, y: number): void {
    this.cx.moveTo(x, y);
  }
  lineTo(x: number, y: number): void {
    this.cx.lineTo(x, y);
  }
  closePath(): void {
    this.cx.closePath();
  }
  arc(x: number, y: number, r: number, from: number, to: number, counterclockwise?: boolean): void {
    this.cx.arc(x, y, r, from, to, counterclockwise);
  }
  clip(): void {
    this.cx.clip();
  }
  stroke(): void {
    this.cx.stroke();
  }
  fill(): void {
    this.cx.fill();
  }
  drawImage(image: string, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void {
    this.cx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  }
}
