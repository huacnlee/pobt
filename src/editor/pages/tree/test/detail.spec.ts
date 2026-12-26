// Which copy of the art's images a view of the tree is drawn with: run with `bun test src/editor/pages/tree/test`.
import { describe, expect, test } from "bun:test";
import type { ArtData } from "../paint";
import { detailOf, imageUses, type View } from "../detail";
import type { TreeModel } from "../layout";

const smaller = (name: string) => [1, 2, 3].map((n) => `${name}-s${n}`);
const none = { id: [], baseOn: [], basePath: [], baseOff: [], baseHover: [], frameOn: [], framePath: [], frameOff: [], effect: [], under: [] };
const data = {
  key: "t",
  root: "",
  artScale: 1,
  // a picture of the group at (0, 0), one of the group at (10000, 0), and one with no copies
  images: [
    { path: "a", w: 1000, h: 1000, smaller: smaller("a") },
    { path: "b", w: 1000, h: 1000, smaller: smaller("b") },
    { path: "c", w: 100, h: 100 },
  ],
  sprites: [
    [1, 0, 0, 1, 1, 500, 500],
    [2, 0, 0, 1, 1, 500, 500],
    [3, 0, 0, 1, 1, 50, 50],
  ],
  background: 0,
  classArt: [],
  groups: [
    [0, 0, 1, 0, 0],
    [10000, 0, 2, 0, 0],
    [0, 0, 3, 0, 0],
  ],
  asc: [],
  nodes: none,
  connectors: [],
  connArt: [],
  named: {},
  radii: [],
} as unknown as ArtData;
const model = { byId: new Map(), bounds: { x0: -1000, y0: -1000, x1: 11000, y1: 1000 } } as unknown as TreeModel;
const uses = imageUses(data, model, 1);
/** A view with the tree's (x, 0) at its centre. */
const view = (x: number, s: number, ratio = 1): View => ({ x: 400 - x * s, y: 300, s, width: 800, height: 600, ratio });

describe("the copy an image is drawn from", () => {
  test("has a pixel for each of the screen's", () => {
    // an image's pixel is one tree unit
    expect(uses[0]!.unit).toBe(1);
    expect(detailOf(data, uses, view(0, 1))[0]).toBe(0);
    expect(detailOf(data, uses, view(0, 0.6))[0]).toBe(0);
    expect(detailOf(data, uses, view(0, 0.5))[0]).toBe(1);
    expect(detailOf(data, uses, view(0, 0.25))[0]).toBe(2);
    expect(detailOf(data, uses, view(0, 0.03))[0]).toBe(3);
    // twice the pixels on a screen of two a point
    expect(detailOf(data, uses, view(0, 0.25, 2))[0]).toBe(1);
  });
  test("is a small one out of the view, until the view comes to it", () => {
    expect(detailOf(data, uses, view(0, 1))).toEqual([0, 2, 0]);
    expect(detailOf(data, uses, view(10000, 1))).toEqual([2, 0, 0]);
    expect(detailOf(data, uses, view(5000, 0.03))).toEqual([3, 3, 0]);
  });
  test("is the smallest while the page is hidden", () => {
    expect(detailOf(data, uses, undefined)).toEqual([3, 3, 0]);
  });
});
