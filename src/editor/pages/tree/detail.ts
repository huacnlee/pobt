// Which copy of each image of the tree's art the canvas draws: PoE2's pages come with copies at a half, a quarter and
// an eighth of their size (images.rs `smaller`), and a canvas keeps every image it draws decoded whole, so the whole
// tree at full size took some 900 MB. An image is drawn from the smallest copy that still has a pixel for each of the
// screen's; one outside the view from a small one, until the view comes to it.
import type { AscShift, TreeModel } from "./layout";
import type { ArtData } from "./paint";

/** For each image (from 0), how many times it is halved: 0 its full size, 1 to 3 the copies of `smaller`. */
export type Detail = number[];

/** Where an image is drawn: the most tree units one of its pixels covers, and the boxes of what is drawn from it. */
export type ImageUse = { unit: number; boxes: [number, number, number, number][] };

/** The view of the tree: screen = pan + scale × tree, on a view of `width` × `height` points of `ratio` pixels each. */
export type View = { x: number; y: number; s: number; width: number; height: number; ratio: number };

/** An image out of the view is drawn from its quarter copy at most. */
const AWAY = 2;

/** Where each image of `data` may be drawn on the tree `m`, whatever is allocated. */
export function imageUses(data: ArtData, m: TreeModel, scale: number, shift?: AscShift): ImageUse[] {
  const uses: ImageUse[] = data.images.map(() => ({ unit: 0, boxes: [] }));
  const add = (image: number, unit: number, x0: number, y0: number, x1: number, y1: number) => {
    const use = uses[image - 1];
    if (!use) return;
    use.unit = Math.max(use.unit, unit);
    use.boxes.push([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]);
  };
  /** The pixels sprite `s` is of its image. */
  const pixels = (s: number) => {
    const sp = data.sprites[s - 1];
    const img = sp ? data.images[sp[0] - 1] : undefined;
    if (!sp || !img) return undefined;
    return { sp, w: Math.max(1, (sp[3] - sp[1]) * img.w), h: Math.max(1, (sp[4] - sp[2]) * img.h) };
  };
  const sprite = (s: number, x: number, y: number, times = 1) => {
    const p = s ? pixels(Math.abs(s)) : undefined;
    if (!p) return;
    // turned or mirrored, it stays within its diagonal
    const hw = p.sp[5] * scale * times;
    const hh = p.sp[6] * scale * times;
    const r = Math.hypot(hw, hh) + hh;
    add(p.sp[0], Math.max((hw * 2) / p.w, (hh * 2) / p.h), x - r, y - r, x + r, y + r);
  };
  const { bounds: b } = m;
  const all = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  // the background, tiled over the tree (TreeView's drawArt: 2.5 times its size a tile, a sprite's being twice)
  const bg = data.background ? pixels(data.background) : undefined;
  if (bg) add(bg.sp[0], Math.max((bg.sp[5] * scale * 2.5) / bg.w, (bg.sp[5] * scale * 2.5) / bg.h), b.x0 - all, b.y0 - all, b.x1 + all, b.y1 + all);
  for (const [, s, x, y] of data.classArt) sprite(s, x, y);
  const shifted = (asc: string | undefined) => (shift && asc === shift.id ? shift : { dx: 0, dy: 0 });
  for (const g of data.groups) {
    const { dx, dy } = shifted(g[4] ? data.asc[g[4] - 1]?.id : undefined);
    sprite(g[2], g[0] + dx, g[1] + dy);
  }
  const n = data.nodes;
  const jewels = Object.values(data.named);
  n.id.forEach((id, i) => {
    const at = m.byId.get(id);
    if (!at) return;
    for (const s of new Set([n.baseOn[i]!, n.basePath[i]!, n.baseOff[i]!, n.baseHover[i]!, n.frameOn[i]!, n.framePath[i]!, n.frameOff[i]!, n.effect[i]!])) {
      sprite(s, at.x, at.y);
    }
    if (at.kind === "jewel") for (const s of jewels) sprite(s, at.x, at.y);
  });
  for (const c of data.connectors) {
    const { dx, dy } = shifted(m.byId.get(c[0]!)?.ascendancy);
    const line = c[2] === 0;
    const set = c[line ? 10 : 17] ?? 0;
    const states = data.connArt[set * 10 + c[2]!];
    states?.forEach((s, state) => {
      const p = s ? pixels(s) : undefined;
      if (!p) return;
      // its quad, as drawConnector lays it: a line repeats along U
      const at = !line && state === 2 && c.length >= 17 ? 10 : 3;
      const [ox, oy, ux, uy, vx, vy, t] = c.slice(at, at + 7) as [number, number, number, number, number, number, number];
      const k = line ? Math.max(1, t) : 1;
      const xs = [0, ux * k, vx, ux * k + vx];
      const ys = [0, uy * k, vy, uy * k + vy];
      const x = ox + dx;
      const y = oy + dy;
      add(
        p.sp[0],
        Math.max(Math.hypot(ux, uy) / p.w, Math.hypot(vx, vy) / p.h),
        x + Math.min(...xs), y + Math.min(...ys), x + Math.max(...xs), y + Math.max(...ys),
      );
    });
  }
  return uses;
}

/** The smallest of an image's copies, `least` times halved the last, that still has a pixel for each of the screen's:
 * one of its own covers `unit` tree units, drawn at `scale` pixels each. */
export function copyFor(least: number, unit: number, scale: number): number {
  const shown = unit * scale;
  return shown > 0 ? Math.min(least, Math.max(0, Math.floor(Math.log2(1 / shown)))) : least;
}

/** The copy of each image the view `v` is drawn with; without a view (the page is hidden), the smallest of each. */
export function detailOf(data: ArtData, uses: ImageUse[], v: View | undefined): Detail {
  // half a view more each side, so a short drag shows what is drawn in full
  const x0 = v ? (-v.x - v.width / 2) / v.s : 0;
  const y0 = v ? (-v.y - v.height / 2) / v.s : 0;
  const x1 = v ? (-v.x + v.width * 1.5) / v.s : 0;
  const y1 = v ? (-v.y + v.height * 1.5) / v.s : 0;
  return data.images.map((img, i) => {
    const least = img.smaller?.length ?? 0;
    if (!least || !v) return least;
    const use = uses[i]!;
    const times = copyFor(least, use.unit, v.s * v.ratio);
    if (times >= AWAY || use.boxes.some((b) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0)) return times;
    return Math.min(least, AWAY);
  });
}

export const sameDetail = (a: Detail, b: Detail): boolean => a.length === b.length && a.every((n, i) => n === b[i]);
