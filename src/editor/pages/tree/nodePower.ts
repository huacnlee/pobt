// The tree page's node power (service/power.lua): Path of Building's report as its PowerReportListControl lists and
// sorts it, and what the colours its PassiveTreeView draws the nodes in say. No NSH here: `bun test src/editor/pages/tree/test`.

/** A row of TreeTab:BuildPowerReportList's report: POB's numbers and its formatting of them (colour codes kept). */
export type ReportEntry = {
  id: number;
  type: string;
  /** The node's name; a mastery effect's lines are `effect`. */
  name: string;
  effect: string[] | null;
  power: number;
  powerStr: string;
  pathPower: number;
  pathPowerStr: string;
  /** Points to it (with its path); "Cluster" for a cluster jewel's notable, "Anoint" for one only anointed. */
  pathDist: number | "Cluster" | "Anoint";
  allocated: boolean;
  sd: string[];
};

/** PowerReportListControl's filter drop-down: "Show Unallocated", "Show Unallocated & Clusters", "Show Allocated". */
export type ReportFilter = "unallocated" | "clusters" | "allocated";
/** Its sortable columns: Type, the stat (power), Points, Per Point. */
export type ReportColumn = "type" | "power" | "points" | "perPoint";

/** PowerReportListControl:ReList: the rows its filter and "Show Masteries" let through. */
export function relist(report: ReportEntry[], filter: ReportFilter, masteries: boolean): ReportEntry[] {
  return report.filter((item) => {
    let insert = item.power > 0;
    if (filter !== "clusters" && item.pathDist === "Cluster") insert = false;
    if (filter === "allocated") insert = item.allocated;
    else if (item.allocated) insert = false;
    if (!masteries && item.type === "Mastery") insert = false;
    return insert;
  });
}

/** PowerReportListControl:ReSort, on a copy: highest first, lowest for allocated rows (their power is what removing
 * them costs). Points sorts clusters and anoints last; its ties and the type's go by power. */
export function resort(list: ReportEntry[], column: ReportColumn, filter: ReportFilter): ReportEntry[] {
  const desc = filter !== "allocated";
  const cmp = (a: number, b: number) => (desc ? b - a : a - b);
  const out = [...list];
  if (column === "type") out.sort((a, b) => (a.type === b.type ? cmp(a.power, b.power) : a.type < b.type ? -1 : 1));
  else if (column === "power") out.sort((a, b) => cmp(a.power, b.power));
  else if (column === "points")
    out.sort((a, b) => {
      const an = typeof a.pathDist === "number";
      const bn = typeof b.pathDist === "number";
      if (!an || !bn) return an === bn ? 0 : an ? -1 : 1;
      return a.pathDist === b.pathDist ? cmp(a.power, b.power) : (a.pathDist as number) - (b.pathDist as number);
    });
  else
    out.sort((a, b) => {
      if (a.pathPower === b.pathPower && typeof a.pathDist === "number" && typeof b.pathDist === "number") return a.pathDist - b.pathDist;
      return cmp(a.pathPower, b.pathPower);
    });
  return out;
}

/** The heat map's colours (`[id, 0xRRGGBB, …]`) as how strong each node is, 0 to 1: POB's brightness of it, in whichever
 * colours its theme has. */
export function strengths(pairs: number[] | undefined): Map<number, number> {
  const out = new Map<number, number>();
  if (!pairs) return out;
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const c = pairs[i + 1]!;
    out.set(pairs[i]!, Math.max((c >> 16) & 255, (c >> 8) & 255, c & 255) / 255);
  }
  return out;
}

/** PassiveTreeView:GetCompareNodeColor's colours told apart: green, only the tree compared has the node; red, only the
 * build's; blue, both, with another effect or jewel. Any other colour is no difference. */
export function compared(pairs: number[]): { theirs: Set<number>; ours: Set<number>; changed: Set<number> } {
  const out = { theirs: new Set<number>(), ours: new Set<number>(), changed: new Set<number>() };
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const c = pairs[i + 1];
    if (c === 0x00ff00) out.theirs.add(pairs[i]!);
    else if (c === 0xff0000) out.ours.add(pairs[i]!);
    else if (c === 0x0000ff) out.changed.add(pairs[i]!);
  }
  return out;
}

/** The passives of the most power the build could take, the best first: the report's, one a node. */
export function best(report: ReportEntry[] | null | undefined, count: number): number[] {
  const rows = (report ?? []).filter((r) => !r.allocated && r.power > 0 && typeof r.pathDist === "number");
  return [...new Set(rows.sort((a, b) => b.power - a.power).map((r) => r.id))].slice(0, count);
}

/** A depth of the heat map's drop-down ("All", 5, 10, 15, "Custom") as power.lua takes it: null for all. */
export function depthOf(choice: string, custom: number | null): number | null {
  if (choice === "Custom") return custom !== null && custom > 0 ? Math.floor(custom) : null;
  const n = Number(choice);
  return Number.isFinite(n) && n > 0 ? n : null;
}
