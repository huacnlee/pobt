// What a guide's page tells its passive tree (components/TreeView.astro, scripts/tree.ts): each chapter's passives in
// each variant, which of them it names and why, and the part of the tree it is about.
import { namesOf, shownIn, type Stage, type Variant, VARIANTS } from "../../../src/leveling/core/builds";
import { ascendIn, setsOf, withSets } from "../../../src/leveling/core/guide-page";
import type { Guide } from "./guides";

/** The weapon sets' colours, Path of Building's WEAPONSET1 and 2: the page's words have them too (guide.css). */
export const SET_COLOURS = ["#dd0022", "#33ff77"];

/** A passive a chapter names. */
export interface NamedNode {
  id: number;
  /** Its number in the list beside the tree; of the ascendancy's own list where `own`. */
  n?: number;
  own?: boolean;
  /** Why it is taken, and when. */
  why: string[];
}
export interface ChapterTree {
  had: number[];
  now: number[];
  /** Those of the two only one weapon set has. */
  sets?: [number[], number[]];
  /** The ascendancy's: had before, and taken in this chapter. */
  ascHad: number[];
  ascNow: number[];
  named: NamedNode[];
  /** Where the chapter's own passives leave what was taken: in its view with them. */
  joints: number[];
}
export interface TreeOfGuide {
  /** The folder of the game's tree. */
  root: string;
  classId: number;
  ascendancy: string;
  start: number;
  chapters: Record<string, Record<Variant, ChapterTree>>;
  /** The weapon sets' colours. */
  colours: string[];
  /** The passives the page names, and which they are. */
  named: [string, number][];
}

function chapter(g: Guide, s: Stage, v: Variant): ChapterTree {
  const { b, refs, t } = g;
  const route = refs.routes[b.id]!;
  const before = b.stages[b.stages.indexOf(s) - 1];
  const { had, now } = withSets(b, route, s, v);
  const sets = setsOf(route, s, v);
  const chosen = (x: Stage | undefined) => (x ? (route.masteries[v][x.id] ?? []).map(([node]) => node) : []);
  const [masteries, masteriesHad] = [chosen(s), chosen(before)];
  const ascended = (x: Stage | undefined) => (x ? route.ascended[x.id]! : []);
  const goals = shownIn(s.passives, v);
  const names = goals.filter((p) => !p.anoint).flatMap((p) => p.names);
  const own = ascendIn(b, s).flatMap((a) => a.names);
  const node = (name: string) => refs.passives[name]!.node;
  // a chapter's masteries come last, in the order it names them
  const effects = goals.flatMap((p) => p.masteries ?? []);
  return {
    had: [...had, ...masteriesHad.filter((id) => masteries.includes(id))],
    now: [...now, ...masteries.filter((id) => !masteriesHad.includes(id))],
    ...(sets.some((x) => x.length) && { sets }),
    ascHad: ascended(s).filter((id) => ascended(before).includes(id)),
    ascNow: ascended(s).filter((id) => !ascended(before).includes(id)),
    named: [
      ...goals.flatMap((p) => p.names.map((n) => ({ id: node(n), ...(p.anoint ? {} : { n: names.indexOf(n) + 1 }), why: [`${p.anoint ? `${t.anoint}: ` : ""}${g.plain(p.why)}`] }))),
      ...ascendIn(b, s).flatMap((a) => a.names.map((n) => ({ id: node(n), n: own.indexOf(n) + 1, own: true, why: [g.plain(a.when), g.plain(a.why)] }))),
      ...effects.map((m, i) => ({ id: masteries[masteries.length - effects.length + i]!, why: [g.plain(m.text)] })),
    ],
    joints: route.edges.filter(([x, z]) => now.includes(x) !== now.includes(z)).flat().filter((id) => id === route.start || had.includes(id)),
  };
}

export const treeOf = (g: Guide, root: string): TreeOfGuide => ({
  root,
  classId: g.refs.classes[g.b.ascendancy]!.class,
  ascendancy: g.b.ascendancy,
  start: g.refs.routes[g.b.id]!.start,
  colours: SET_COLOURS,
  named: [...namesOf(g.b).passive].map((name) => [name, g.refs.passives[name]!.node]),
  chapters: Object.fromEntries(g.b.stages.map((s) => [s.id, Object.fromEntries(VARIANTS.map((v) => [v, chapter(g, s, v)])) as Record<Variant, ChapterTree>])),
});
