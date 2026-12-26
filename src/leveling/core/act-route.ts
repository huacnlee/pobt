// An act as a way to walk, for its map: the areas the story goes through one after another, those that may be skipped
// under the area they are entered from, and where each stands in a width: rows that turn at the card's edge. All of it
// from the campaign's data (the ways between areas, the areas the story has steps in). No NSH in it.
import { type Campaign, FINISH, START } from "./campaign";
import type { Facts } from "./facts";

/** An area that may be skipped, by how many such areas are before it on its way from the story's. */
export interface Side {
  id: string;
  depth: number;
}

/** An area of the way, and what leaves it to the side. */
export interface Station {
  id: string;
  /** The story is known to go through it. */
  story: boolean;
  /** It is walked to from the one before it; else from an area further back (the town, a waypoint). */
  linked: boolean;
  sides: Side[];
}

/** The way through an act: from the area it is entered by, each branch to its end before the next, a lower level's
 * first. To the side is only what is known to be optional: an area nothing is known of stays on the way. Null when nothing is known of where the act's areas lead. */
export function actRoute(campaign: Campaign, facts: Facts, act: string): Station[] | null {
  const at = campaign.acts.findIndex((a) => a.act === act);
  const areas = campaign.acts[at]?.areas ?? [];
  const own = new Set(areas);
  const order = new Map(areas.map((id, i) => [id, i]));
  const ways = (id: string) => (facts.areas[id]?.to ?? []).filter((x) => own.has(x)).sort((a, b) => order.get(a)! - order.get(b)!);
  // where the act is come into: the game's first area, or the lowest one the act before leads to
  const before = new Set(campaign.acts[at - 1]?.areas ?? []);
  const level = (id: string) => campaign.areas[id].level;
  const entries = areas.filter((id) => facts.areas[id]?.to.some((x) => before.has(x))).sort((a, b) => level(a) - level(b));
  const root = own.has(START[campaign.game]) ? START[campaign.game] : (entries[0] ?? areas.find((id) => ways(id).length));
  if (!root || !ways(root).length) return null;

  const parent = new Map<string, string | null>([[root, null]]);
  const queue = [root];
  for (const id of queue)
    for (const x of ways(id))
      if (!parent.has(x)) {
        parent.set(x, id);
        queue.push(x);
      }
  const children = (id: string) => ways(id).filter((x) => parent.get(x) === id);
  // the story's: every area it has a step in, the one the next act is entered from, and those on the way there
  const after = new Set(campaign.acts[at + 1]?.areas ?? []);
  const ends = (id: string) => id === FINISH[campaign.game] || (!campaign.areas[id].town && facts.areas[id].to.some((x) => after.has(x)));
  const story = new Set([root]);
  for (const id of queue) if (facts.areas[id].story || ends(id)) for (let x: string | null | undefined = id; x && !story.has(x); x = parent.get(x)) story.add(x);

  // known to be optional, and all that is behind it
  const skipped = (id: string): boolean => {
    const f = facts.areas[id];
    const next = children(id);
    return !story.has(id) && (!!f.optional || !!f.trial || next.length > 0) && next.every(skipped);
  };

  const out: Station[] = [];
  const aside = (id: string, depth: number): Side[] => [{ id, depth }, ...children(id).flatMap((x) => aside(x, depth + 1))];
  const walk = (id: string) => {
    const next = children(id);
    out.push({ id, story: story.has(id), linked: !!out.length && parent.get(id) === out.at(-1)!.id, sides: next.filter(skipped).flatMap((x) => aside(x, 0)) });
    for (const x of next) if (!skipped(x)) walk(x);
  };
  walk(root);
  // an area nothing is known to lead to is still the act's
  for (const id of areas) if (!parent.has(id)) out.push({ id, story: false, linked: false, sides: [] });
  return out;
}

/** Where a station stands: its column from the left, its row, the row's top. */
export interface Spot extends Station {
  col: number;
  row: number;
  top: number;
}

export interface RouteLayout {
  spots: Spot[];
  cols: number;
  /** A column's width. */
  cell: number;
  height: number;
}

/** A station's own height, an area's at its side, and the room under a row. */
export const STATION = { width: 128, height: 104, side: 26, gap: 14 };

/** The stations laid in `width`: as many to a row as have room, each row going on from under the end of the one before
 * it (the first to the right, the next back to the left), as tall as its tallest. */
export function layRoute(stations: Station[], width: number): RouteLayout {
  const cols = Math.max(1, Math.min(stations.length, Math.floor(width / STATION.width)));
  const spots: Spot[] = [];
  let top = 0;
  for (let i = 0; i < stations.length; i += cols) {
    const row = i / cols;
    const line = stations.slice(i, i + cols);
    for (const [k, s] of line.entries()) spots.push({ ...s, row, col: row % 2 ? cols - 1 - k : k, top });
    top += STATION.height + Math.max(...line.map((s) => s.sides.length)) * STATION.side + STATION.gap;
  }
  return { spots, cols, cell: Math.floor(width / cols), height: Math.max(0, top - STATION.gap) };
}

/** Where on the way `id` is: its station's place in it, or that of the station it is beside; -1 off it. */
export const stationOf = (stations: Station[], id: string | undefined): number => stations.findIndex((s) => s.id === id || s.sides.some((x) => x.id === id));

/** The story's next area for a player at `here` who went to `visited`: the first after it not been to. */
export const nextOf = (stations: Station[], here: string | undefined, visited: ReadonlySet<string>): string | undefined => {
  const at = stationOf(stations, here);
  return at < 0 ? undefined : stations.slice(at + 1).find((s) => s.story && !visited.has(s.id))?.id;
};
