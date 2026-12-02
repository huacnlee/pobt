// The node power report as Path of Building's PowerReportListControl lists it: run with `bun test src/editor/pages/tree/test`.
import { describe, expect, test } from "bun:test";
import { colours, depthOf, relist, type ReportEntry, resort, tints } from "../nodePower";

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

describe("colours", () => {
  test("pairs to hex", () => {
    const m = colours([10, 0xff0000, 11, 0x00ff00, 12, 0x000033]);
    expect(m.get(10)).toBe("#ff0000");
    expect(m.get(11)).toBe("#00ff00");
    expect(m.get(12)).toBe("#000033");
  });
  test("heat over unallocated nodes only, compare colours elsewhere", () => {
    const heat = colours([1, 0x110000, 2, 0x220000, 3, 0x330000]);
    const compare = colours([2, 0x00ff00, 4, 0xff0000]);
    const t = tints(heat, compare, new Set([4]), new Set([2]));
    expect(t.get(1)).toBe("#110000");
    expect(t.get(2)).toBe("#00ff00");
    expect(t.get(3)).toBe("#330000");
    expect(t.get(4)).toBe("#ff0000");
    expect(tints(null, compare, new Set(), new Set()).size).toBe(2);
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
