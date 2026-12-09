import { expect, test } from "bun:test";
import { follow, placement, rectToPoints, toPoints } from "../window";

const game = { x: 0, y: 0, width: 1706, height: 960 };

test("opens the game's height beside the panel of the item's side", () => {
  // the stash's side: right of its panel (960 × 986/1600 = 591.6)
  expect(placement(game, { x: 300, y: 400 })).toEqual({ x: 592, y: 0, width: 400, height: 960 });
  // the inventory's: left of its panel
  expect(placement(game, { x: 1500, y: 400 })).toEqual({ x: 714, y: 0, width: 400, height: 960 });
  // a wide game: a fifth of it, no wider than the gap
  const wide = { x: 0, y: 0, width: 3440, height: 1440 };
  expect(placement(wide, { x: 100, y: 100 }).width).toBe(688);
});

test("the screen's pixels in points, by the display they are on", () => {
  const displays = [{ bounds: { x: 0, y: 0, width: 1706.67, height: 960 }, scaleFactor: 1.5 }];
  expect(toPoints({ x: 1500, y: 900 }, displays)).toEqual({ x: 1000, y: 600 });
  expect(rectToPoints({ x: 0, y: 0, width: 2560, height: 1440 }, displays)).toEqual({ x: 0, y: 0, width: 2560 / 1.5, height: 960 });
});

test("stays as the pointer goes about, in it or out of it; a press out of it closes it", () => {
  const win = { x: 592, y: 0, width: 400, height: 960 };
  expect(follow({ x: 100, y: 400 }, false, win)).toBe("stay");
  expect(follow({ x: 700, y: 400 }, false, win)).toBe("stay");
  expect(follow({ x: 700, y: 400 }, true, win)).toBe("stay");
  expect(follow({ x: 100, y: 400 }, true, win)).toBe("close");
});
