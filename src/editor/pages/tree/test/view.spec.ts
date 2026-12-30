// The view of the tree: run with `bun test src/editor/pages/tree/test`.
import { expect, test } from "bun:test";
import { fitView, shows, toTree, zoomAbout, zoomLimits } from "../view";

const size = { width: 800, height: 600 };
const limits = zoomLimits({ size: 20000, maxZoom: 12 }, size);

test("a zoom leaves what is under the pointer where it is, and stops at POB's limits", () => {
  const from = { x: 100, y: 50, s: limits.min * 2 };
  const at = { x: 300, y: 200 };
  const to = zoomAbout(from, at.x, at.y, 1.5, limits);
  expect(to.s).toBeCloseTo(from.s * 1.5);
  expect(toTree(to, at).x).toBeCloseTo(toTree(from, at).x);
  expect(toTree(to, at).y).toBeCloseTo(toTree(from, at).y);
  expect(zoomAbout(from, 0, 0, 1e6, limits).s).toBeCloseTo((600 / 20000) * 1.2 ** 12);
  expect(zoomAbout(from, 0, 0, 1e-6, limits).s).toBeCloseTo(600 / 20000);
});

test("a view smaller than the least zoom is not made larger by zooming out", () => {
  const from = { x: 0, y: 0, s: limits.min / 2 };
  expect(zoomAbout(from, 0, 0, 0.8, limits).s).toBe(from.s);
});

test("a box is shown whole, in the middle", () => {
  const v = fitView({ x0: -1000, y0: 0, x1: 1000, y1: 500 }, size);
  expect(v.s).toBeCloseTo(0.4);
  expect(toTree(v, { x: 400, y: 300 })).toEqual({ x: 0, y: 250 });
});

test("a view kept from a window of another size may show none of what is allocated", () => {
  const nodes = [{ x: 0, y: 0 }, { x: 900, y: -400 }];
  expect(shows({ x: 400, y: 300, s: 0.1 }, size, nodes)).toBe(true);
  // the offset of a larger window: the tree's centre is past the corner of this one
  expect(shows({ x: 400 - 915, y: 300 + 656, s: 0.1 }, size, nodes)).toBe(false);
  // one of them at the edge is enough
  expect(shows({ x: 710, y: 640, s: 0.1 }, size, nodes)).toBe(true);
  expect(shows({ x: 400, y: 300, s: 0.1 }, size, [])).toBe(false);
});
