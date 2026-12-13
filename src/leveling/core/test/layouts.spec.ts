import { expect, test } from "bun:test";
import { backOf, layoutCount, layoutTree, layoutUrl, listedFiles, pickOf, stepOf } from "../layouts";
import list from "../../testdata/layouts-poe2.json";

// Exile UI's list of Path of Exile 2's pictures (its branch layouts_2, `file-list 2.json`).
const TREE = layoutTree(listedFiles(list));

test("an area's pictures are a tree: its starts, what each start may then be, its notes", () => {
  const farmlands = TREE.get("g1_13_1")!;
  expect(farmlands.starts.map((n) => n.name)).toEqual(["1", "2"]);
  expect(farmlands.starts[1].children.map((n) => n.name)).toEqual(["2_1", "2_2", "2_3"]);
  expect(farmlands.starts[1].children[0].children.map((n) => n.file)).toEqual(["g1_13_1 2_1_1.jpg", "g1_13_1 2_1_2.jpg", "g1_13_1 2_1_3.jpg"]);
  expect(farmlands.notes).toBe("g1_13_1 x.jpg");
  // 1_1, then 2_1_1 … 2_3_2
  expect(layoutCount(farmlands)).toBe(8);
  // the legend of every area is no area's
  expect(TREE.has("explanation")).toBe(false);
});

test("the player picks down to a whole layout, and back", () => {
  const area = TREE.get("g1_13_1")!;
  let step = stepOf(area, []);
  expect(step.choices.map((n) => n.name)).toEqual(["1", "2"]);
  expect(step.layout).toBeNull();
  step = stepOf(area, pickOf(step, step.choices[1]));
  expect(step.path.map((n) => n.name)).toEqual(["2"]);
  expect(step.choices.map((n) => n.name)).toEqual(["2_1", "2_2", "2_3"]);
  step = stepOf(area, pickOf(step, step.choices[0]));
  step = stepOf(area, pickOf(step, step.choices[2]));
  expect(step.layout?.file).toBe("g1_13_1 2_1_3.jpg");
  expect(step.choices).toEqual([]);
  // back a step, then to the start pressed
  expect(backOf(area, step)).toEqual(["2", "2_1"]);
  expect(pickOf(step, step.path[0])).toEqual(["2"]);
  // a start with one layout under it: that layout
  step = stepOf(area, ["1"]);
  expect(step.layout?.name).toBe("1_1");
});

test("an only choice is made for the player; picks the tree does not have are ignored", () => {
  // The Halani Gates: one layout
  expect(stepOf(TREE.get("g2_3")!, []).layout?.file).toBe("g2_3 1.jpg");
  // Keth: one start, one layout under it
  expect(stepOf(TREE.get("g2_4_1")!, []).layout?.name).toBe("1_1");
  expect(backOf(TREE.get("g2_4_1")!, stepOf(TREE.get("g2_4_1")!, []))).toEqual([]);
  const grelwood = TREE.get("g1_4")!;
  expect(stepOf(grelwood, ["9"]).choices.map((n) => n.name)).toEqual(["1", "2", "3"]);
  expect(stepOf(grelwood, ["2"]).layout?.file).toBe("g1_4 2.jpg");
});

test("the pictures' URLs on GitHub, their names' spaces escaped", () => {
  expect(layoutUrl("poe2", "g1_4 2.jpg", true)).toBe("https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts_2/zones%202/g1_4%202.jpg");
  expect(layoutUrl("poe2", "version 2.json")).toBe("https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts_2/version%202.json");
  expect(layoutUrl("poe1", "1_1_2 1.jpg", true)).toBe("https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts/zones/1_1_2%201.jpg");
});
