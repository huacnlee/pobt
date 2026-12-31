// The node power report as Path of Building's PowerReportListControl lists it: run with `bun test src/editor/pages/tree/test`.
import { describe, expect, test } from "bun:test";
import { best, compared, depthOf, relist, type ReportEntry, resort, strengths } from "../nodePower";

const row = (id: number, power: number, more: Partial<ReportEntry> = {}): ReportEntry => ({
  id,
  type: "Normal",
  name: `n${id}`,
  effect: null,
  power,
  powerStr: String(power),
  pathPower: power,
  pathPowerStr: String(power),
  pathDist: 1,
  allocated: false,
  sd: [],
  ...more,
});

const report = [
  row(1, 10, { pathDist: 3, pathPower: 2 }),
  row(2, 0),
  row(3, 30, { type: "Notable", pathDist: 2, pathPower: 9 }),
  row(4, 50, { pathDist: "Cluster", pathPower: 0 }),
  row(5, 20, { type: "Mastery", pathDist: 1, pathPower: 20 }),
  row(6, -5, { allocated: true }),
  row(7, -40, { allocated: true, type: "Notable" }),
  row(8, 25, { pathDist: "Anoint", pathPower: 0 }),
];
const ids = (list: ReportEntry[]) => list.map((r) => r.id);

describe("relist", () => {
  test("unallocated: power above 0, no clusters", () => {
    expect(ids(relist(report, "unallocated", true)).sort()).toEqual([1, 3, 5, 8]);
  });
  test("with clusters", () => {
    expect(ids(relist(report, "clusters", true)).sort()).toEqual([1, 3, 4, 5, 8]);
  });
  test("allocated, whatever their power", () => {
    expect(ids(relist(report, "allocated", true)).sort()).toEqual([6, 7]);
  });
  test("without masteries", () => {
    expect(ids(relist(report, "unallocated", false)).sort()).toEqual([1, 3, 8]);
  });
});

describe("resort", () => {
  const shown = relist(report, "clusters", true);
  test("by power, highest first", () => {
    expect(ids(resort(shown, "power", "clusters"))).toEqual([4, 3, 8, 5, 1]);
  });
  test("allocated by power, lowest first", () => {
    expect(ids(resort(relist(report, "allocated", true), "power", "allocated"))).toEqual([7, 6]);
  });
  test("by type, then power", () => {
    expect(ids(resort(shown, "type", "clusters"))).toEqual([5, 4, 8, 1, 3]);
  });
  test("by points: fewest first, clusters and anoints last", () => {
    const sorted = ids(resort(shown, "points", "clusters"));
    expect(sorted.slice(0, 3)).toEqual([5, 3, 1]);
    expect(sorted.slice(3).sort()).toEqual([4, 8]);
  });
  test("by per point", () => {
    expect(ids(resort(shown, "perPoint", "clusters")).slice(0, 3)).toEqual([5, 3, 1]);
  });
  test("leaves its input as it was", () => {
    const before = ids(shown);
    resort(shown, "power", "clusters");
    expect(ids(shown)).toEqual(before);
  });
});

describe("the tree's marks", () => {
  test("a heat map's colours as strengths", () => {
    const m = strengths([10, 0xff0000, 11, 0x003300, 12, 0]);
    expect(m.get(10)).toBe(1);
    expect(m.get(11)).toBeCloseTo(0.2);
    expect(m.get(12)).toBe(0);
  });
  test("compare colours told apart, white no difference", () => {
    const d = compared([1, 0x00ff00, 2, 0xff0000, 3, 0x0000ff, 4, 0xffffff]);
    expect([[...d.theirs], [...d.ours], [...d.changed]]).toEqual([[1], [2], [3]]);
  });
  test("the best passives not taken, one a node", () => {
    const report = [row(1, 5), row(2, 9, { allocated: true }), row(3, 7), row(3, 6), row(4, 8, { pathDist: "Cluster" }), row(5, 0)];
    expect(best(report, 5)).toEqual([3, 1]);
  });
});

describe("depthOf", () => {
  test("POB's choices", () => {
    expect(depthOf("All", null)).toBeNull();
    expect(depthOf("5", null)).toBe(5);
    expect(depthOf("Custom", 7)).toBe(7);
    expect(depthOf("Custom", null)).toBeNull();
    expect(depthOf("Custom", 0)).toBeNull();
  });
});
