// The tree page's node power (service/power.lua): Path of Building's report as its PowerReportListControl lists and
// sorts it, and the colours its PassiveTreeView draws the nodes in. No NSH here: `bun test src/editor/pages/tree/test`.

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

/** `[id, 0xRRGGBB, …]` in pairs (power.lua's heat map and compare colours) as colours by node. */
export function colours(pairs: number[] | undefined): Map<number, string> {
  const out = new Map<number, string>();
  if (!pairs) return out;
  for (let i = 0; i + 1 < pairs.length; i += 2) out.set(pairs[i]!, `#${pairs[i + 1]!.toString(16).padStart(6, "0")}`);
  return out;
}

/** What PassiveTreeView:Draw tints each node's art with: with the heat map on, an unallocated node (allocated in
 * neither tree compared) its power's colour; any other its compare colour. `lit` are the nodes it draws allocated:
 * every one but class starts with the heat map on (`all`), else those allocated only in the tree compared. */
export function tints(heat: Map<number, string> | null, compare: Map<number, string>, alloc: Set<number>, compareLit: Set<number>): Map<number, string> {
  const out = new Map(compare);
  if (heat) for (const [id, c] of heat) if (!alloc.has(id) && !compareLit.has(id)) out.set(id, c);
  return out;
}

/** A depth of the heat map's drop-down ("All", 5, 10, 15, "Custom") as power.lua takes it: null for all. */
export function depthOf(choice: string, custom: number | null): number | null {
  if (choice === "Custom") return custom !== null && custom > 0 ? Math.floor(custom) : null;
  const n = Number(choice);
  return Number.isFinite(n) && n > 0 ? n : null;
}
