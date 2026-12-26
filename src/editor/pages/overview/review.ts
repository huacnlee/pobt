// The build's review (service/review.lua): what is wrong with the open build, worst first, and the findings its user
// chose to ignore, kept per build in Storage (by its file, or its name while it has none) so they stay ignored the next
// time it is opened.
import { signal, Storage } from "nsh";
import { pob } from "../../session";
import type { PageKey } from "../../BuildEditor";

export type Severity = "high" | "medium" | "low";

/** A gem or item named with the level it needs. */
export type Named = { name: string; level: number };

export type Finding = {
  /** Stays the same while the finding does: what ignoring it remembers. */
  id: string;
  severity: Severity;
  area: string;
  /** English, in POB's terms: what the screens show when they have no words of their own for `code`. */
  message: string;
  fix: string;
  /** The kind of finding and of its fix, and its names and numbers (POB's own text where POB said it; a list of
   * names, or of gems and items with the level they need). */
  code: string;
  fixCode: string;
  args: (string | number | string[] | Named[])[];
  /** The operation that fixes it, for one a click can fix. */
  action?: { op: string; args: object };
};

export type Review = { findings: Finding[]; level: number; endgame: boolean };

export const readReview = () => pob<Review>("review.read");

/** The page each area's fix is made on. */
export const AREA_PAGE: Record<string, PageKey | undefined> = {
  resistances: "items",
  passives: "tree",
  ascendancy: "tree",
  keystones: "tree",
  supports: "skills",
  cost: "skills",
  "main skill": "skills",
  requirements: "items",
  gear: "items",
  flasks: "items",
  defence: "items",
  pantheon: "config",
};

const KEY = "review.ignored";

/** The ignored findings' ids, by build. */
const ignoredByBuild = signal<Record<string, string[]>>({});
let loading: Promise<void> | undefined;

function load(): Promise<void> {
  loading ??= Storage.getItem(KEY)
    .then((raw) => {
      if (raw) ignoredByBuild.set({ ...(JSON.parse(raw) as Record<string, string[]>), ...ignoredByBuild() });
    })
    .catch(() => {});
  return loading;
}

/** The build's key: its file, or its name while it has none. */
export const buildKey = (path: string | null | undefined, name: string | undefined) => (path ? `file:${path}` : `name:${name ?? ""}`);

/** The ids of the findings ignored in build `key`; reactive. */
export function ignored(key: string): Set<string> {
  void load();
  return new Set(ignoredByBuild()[key] ?? []);
}

/** Ignores finding `id` in build `key`, or shows it again (`on` false). */
export function setIgnored(key: string, id: string, on: boolean): void {
  const now = new Set(ignoredByBuild()[key] ?? []);
  if (on) now.add(id);
  else now.delete(id);
  const next = { ...ignoredByBuild() };
  if (now.size) next[key] = [...now];
  else delete next[key];
  ignoredByBuild.set(next);
  void load().then(() => Storage.setItem(KEY, JSON.stringify(ignoredByBuild())).catch(() => {}));
}
