// The view of the passive tree and what moves it, as Path of Building's PassiveTreeView does: the editor's tree
// (TreeView.tsx) and the build guides' on the website (website/src/scripts/tree.ts) move by it. No NSH in it.
import type { TreeModel } from "./layout";

/** screen = pan + s × tree, in points. */
export type Place = { x: number; y: number; s: number };
export type Size = { width: number; height: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

/** PassiveTreeView's zoom: min(width, height) / tree.size × 1.2 ^ zoomLevel. */
export const pobScale = (m: Pick<TreeModel, "size">, size: Size, level: number) => (m.size > 0 ? (Math.min(size.width, size.height) / m.size) * 1.2 ** level : 0);

/** The scales between which it zooms: zoomLevel 0 to its highest (its Zoom clamps there: PoE1's POB at 12, PoE2's at 20). */
export const zoomLimits = (m: Pick<TreeModel, "size" | "maxZoom">, size: Size) => ({ min: pobScale(m, size, 0), max: pobScale(m, size, m.maxZoom) });

/** The view showing all of `b`, in the middle. */
export function fitView(b: Box, size: Size): Place {
  const s = Math.min(size.width / (b.x1 - b.x0), size.height / (b.y1 - b.y0));
  return { x: size.width / 2 - ((b.x0 + b.x1) / 2) * s, y: size.height / 2 - ((b.y0 + b.y1) / 2) * s, s };
}

/** `view` zoomed by `factor` about the point (`px`, `py`) of the screen, as PassiveTreeView zooms about the pointer. */
export function zoomAbout(view: Place, px: number, py: number, factor: number, { min, max }: { min: number; max: number }): Place {
  // "fit" may show the tree smaller than POB's least zoom: zooming out from there stays where it is
  const s = Math.min(max, Math.max(Math.min(min, view.s), view.s * factor));
  const k = s / view.s;
  return { x: px - (px - view.x) * k, y: py - (py - view.y) * k, s };
}

/** Whether any of `points` of the tree is on the screen. */
export const shows = (v: Place, size: Size, points: Iterable<{ x: number; y: number }>): boolean => {
  for (const p of points) {
    const x = v.x + p.x * v.s;
    const y = v.y + p.y * v.s;
    if (x >= 0 && x <= size.width && y >= 0 && y <= size.height) return true;
  }
  return false;
};

/** The point of the tree at a point of the screen. */
export const toTree = (view: Place, p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.s, y: (p.y - view.y) / view.s });
