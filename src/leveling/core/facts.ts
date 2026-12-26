// What is in each area of a campaign (src/leveling/data/facts-<game>.json, made by scripts/leveling-facts.mjs from
// poedb's and poe2db's pages of the game's files): where it leads, its bosses, the quests finished in it and what they
// give; and the act's map laid out from where its areas lead. No NSH in it.
import type { Campaign, Names } from "./campaign";
import { pieces, type Piece } from "./guide";

/** The kinds of what a quest or a point of the map gives, as the player may choose to see them. */
export const REWARDS = ["passive", "gem", "bonus", "trial", "unlock", "item", "currency", "gold", "recipe"] as const;
export type RewardKind = (typeof REWARDS)[number];

export interface Reward {
  kind: RewardKind;
  text: Names;
}

/** A quest, by the area it is finished in. */
export interface FactQuest {
  name: Names;
  optional?: boolean;
  rewards?: Reward[];
}

/** A point of Path of Exile 2's world map: its icon there (`Boss`, `Chest`…), what it gives once done. */
export interface Point {
  icon: string;
  name: Names;
  gives: Reward[];
}

export interface AreaFacts {
  /** The areas it leads to, both ways; of other acts too. */
  to: string[];
  bosses?: Names[];
  points?: Point[];
  quests?: string[];
  /** Path of Exile's crafting bench recipes found in it. */
  recipes?: Names[];
  /** A trial of ascendancy. */
  trial?: boolean;
}

export interface Facts {
  areas: Record<string, AreaFacts>;
  quests: Record<string, FactQuest>;
}

/** An area's quests, with their keys. */
export const questsIn = (facts: Facts, id: string): (FactQuest & { key: string })[] => (facts.areas[id]?.quests ?? []).map((key) => ({ ...facts.quests[key], key }));

/** The quests of an act, each with the areas it is finished in. */
export const questsOfAct = (facts: Facts, act: string): (FactQuest & { key: string; areas: string[] })[] =>
  Object.keys(facts.quests)
    .filter((key) => key.startsWith(`${act}:`))
    .map((key) => ({ ...facts.quests[key], key, areas: Object.keys(facts.areas).filter((id) => facts.areas[id].quests?.includes(key)) }));

/** What an area gives of the kinds in `kinds`: its quests' rewards, its points' and its recipes. */
export function rewardsIn(facts: Facts, id: string, kinds: ReadonlySet<string>): Reward[] {
  const all = [...questsIn(facts, id).flatMap((q) => q.rewards ?? []), ...(facts.areas[id]?.points ?? []).flatMap((p) => p.gives), ...(facts.areas[id]?.recipes ?? []).map((text) => ({ kind: "recipe" as const, text }))];
  return all.filter((r) => kinds.has(r.kind));
}

/** The marks of an area on the act's map, each once: the kinds of what it gives, a boss, a treasure. */
export type AreaMark = "boss" | "treasure" | RewardKind;

export function marksOf(facts: Facts, id: string, kinds: ReadonlySet<string>): AreaMark[] {
  const f = facts.areas[id];
  if (!f) return [];
  const out = new Set<AreaMark>();
  if (f.bosses?.length || f.points?.some((p) => /^(Act)?Boss/.test(p.icon))) out.add("boss");
  for (const r of rewardsIn(facts, id, kinds)) out.add(r.kind);
  if (f.trial && kinds.has("trial")) out.add("trial");
  if (f.points?.some((p) => /^(Chest|TreasureMap)/.test(p.icon))) out.add("treasure");
  return [...out];
}

/** An area's place on its act's map: its column (how many areas from the act's start) and its row. */
export interface Node {
  id: string;
  col: number;
  row: number;
}

export interface ActMap {
  /** The way on goes down, not right: whichever makes the map wider than tall. */
  down: boolean;
  nodes: Node[];
  /** The ways between areas of the act, each once. */
  edges: [string, string][];
  cols: number;
  rows: number;
}

/** The map of an act: its areas by how far each is from the act's first area, what is behind an area beside it, the
 * longest way on straight and the others under it, no two in one place. An area nothing is known to lead to stands on
 * a row of its own under the rest. Null when nothing is known of where the act's areas lead. */
export function actMap(facts: Facts, areas: string[]): ActMap | null {
  const own = new Set(areas);
  const ways = (id: string) => (facts.areas[id]?.to ?? []).filter((x) => own.has(x));
  const root = areas.find((id) => ways(id).length);
  if (!root) return null;
  // the tree of the shortest ways from the start; the areas in the order the act meets them
  const col = new Map([[root, 0]]);
  const children = new Map<string, string[]>();
  const queue = [root];
  for (const id of queue) {
    const next = ways(id).filter((x) => !col.has(x)).sort((a, b) => areas.indexOf(a) - areas.indexOf(b));
    for (const x of next) col.set(x, col.get(id)! + 1);
    children.set(id, next);
    queue.push(...next);
  }
  const deep = new Map<string, number>();
  for (const id of [...queue].reverse()) deep.set(id, Math.max(0, ...children.get(id)!.map((x) => deep.get(x)! + 1)));

  const row = new Map<string, number>();
  // a part of the tree placed with its first area on row 0: the rows it takes, by column
  type Part = { rows: Map<string, number>; low: Map<number, number>; high: Map<number, number> };
  const place = (id: string): Part => {
    const at = col.get(id)!;
    const part: Part = { rows: new Map([[id, 0]]), low: new Map([[at, 0]]), high: new Map([[at, 0]]) };
    const kids = [...children.get(id)!].sort((a, b) => deep.get(b)! - deep.get(a)!);
    kids.forEach((kid, i) => {
      const sub = place(kid);
      let shift = i ? 1 : 0;
      for (const [c, low] of sub.low) if (part.high.has(c)) shift = Math.max(shift, part.high.get(c)! + 1 - low);
      for (const [x, r] of sub.rows) {
        const c = col.get(x)!;
        part.rows.set(x, r + shift);
        part.low.set(c, Math.min(part.low.get(c) ?? r + shift, r + shift));
        part.high.set(c, Math.max(part.high.get(c) ?? r + shift, r + shift));
      }
    });
    return part;
  };
  for (const [id, r] of place(root).rows) row.set(id, r);
  const last = Math.max(...row.values());
  areas.filter((id) => !col.has(id)).forEach((id, i) => {
    col.set(id, i);
    row.set(id, last + 1);
  });

  const edges: [string, string][] = [];
  for (const id of areas) for (const x of ways(id)) if (!edges.some(([a, b]) => a === x && b === id)) edges.push([id, x]);
  const cols = Math.max(...col.values()) + 1;
  const rows = Math.max(...row.values()) + 1;
  const down = rows > cols;
  const nodes = areas.map((id) => (down ? { id, col: row.get(id)!, row: col.get(id)! } : { id, col: col.get(id)!, row: row.get(id)! }));
  return down ? { down, nodes, edges, cols: rows, rows: cols } : { down, nodes, edges, cols, rows };
}

/** The areas of the act before `id` the player has not been to, its town aside: those on the way to it from the act's start, and those
 * a quest of the story is finished in, in the order the act meets them. */
export function missedBefore(campaign: Campaign, facts: Facts, areas: string[], id: string, visited: ReadonlySet<string>): string[] {
  const at = areas.indexOf(id);
  if (at < 0) return [];
  // the shortest way from the act's start
  const from = new Map<string, string | null>([[areas[0], null]]);
  const queue = [areas[0]];
  for (const x of queue)
    for (const y of facts.areas[x]?.to ?? [])
      if (areas.includes(y) && !from.has(y)) {
        from.set(y, x);
        queue.push(y);
      }
  const way = new Set<string>();
  for (let x = from.get(id); x; x = from.get(x)) way.add(x);
  return areas.slice(0, at).filter((x) => !visited.has(x) && !campaign.areas[x].town && (way.has(x) || questsIn(facts, x).some((q) => !q.optional)));
}

/** A piece of a guide's text, an area's name in it a way to that area (`to`). */
export type LinkedPiece = Piece & { to?: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Finds the areas a guide's text names, in every language: the names it colours or puts in quotes, each the area of
 * that name in the act nearest `act`. */
export function areaLinks(campaign: Campaign, act: string | undefined): (text: string) => LinkedPiece[] {
  const order = campaign.acts.map((a) => a.act);
  const near = (id: string) => Math.abs(order.indexOf(campaign.areas[id].act) - order.indexOf(act ?? ""));
  const ids = new Map<string, string>();
  for (const id of campaign.acts.flatMap((a) => a.areas)) for (const name of Object.values(campaign.areas[id].name)) if (!ids.has(name) || near(id) < near(ids.get(name)!)) ids.set(name, id);
  // the longest first: "The Crypt Level 1" before "The Crypt"
  const names = [...ids.keys()].sort((a, b) => b.length - a.length).map(escape).join("|");
  const coloured = new RegExp(`(?<![A-Za-z])(${names})(?![A-Za-z])`, "g");
  const quoted = new RegExp(`(?<=[“「『"])(${names})(?=[”」』"])`, "g");
  return (text) =>
    pieces(text).flatMap((p): LinkedPiece[] => {
      if (!("text" in p)) return [p];
      const out: LinkedPiece[] = [];
      let last = 0;
      for (const m of p.text.matchAll(p.color && p.color.toLowerCase() !== "#ffffff" ? coloured : quoted)) {
        if (m.index! > last) out.push({ ...p, text: p.text.slice(last, m.index) });
        out.push({ ...p, text: m[0], to: ids.get(m[0]) });
        last = m.index! + m[0].length;
      }
      if (last < p.text.length) out.push({ ...p, text: p.text.slice(last) });
      return out;
    });
}
