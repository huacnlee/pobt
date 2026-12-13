// Exile UI's pictures of the campaign's areas (Lailloken/Exile-UI, MIT: its act-decoder, the branches `layouts` for
// Path of Exile 1 and `layouts_2` for Path of Exile 2), as its own overlay shows them: the pictures themselves, the
// game's map as the game draws it, not redrawn. No NSH in it: `bun test src/leveling/core`.
//
// An area's pictures are a tree to tell its layout by, named by their place in it: "1", "2" … are what the map looks
// like near where the player comes in, one for each way the area may start; "1_1", "1_2" … what start 1 may then look
// like further in, and so on; a picture with none under it is a whole layout. "x" is the area's notes (what its
// colours and marks say). The game makes one of them: the player picks, among the pictures of a level, the one that
// looks like their own map, until a whole layout is left.

/** Where Exile UI keeps each game's pictures, and the names of its list and version files. */
export const LAYOUT_SOURCES = {
  poe1: { branch: "layouts", folder: "zones", list: "file-list.json", version: "version.json" },
  poe2: { branch: "layouts_2", folder: "zones 2", list: "file-list 2.json", version: "version 2.json" },
} as const;

export type LayoutGame = keyof typeof LAYOUT_SOURCES;

/** The URL of a file of Exile UI's `game` pictures (its list, its version, a picture), on GitHub. */
export function layoutUrl(game: LayoutGame, file: string, folder = false): string {
  const s = LAYOUT_SOURCES[game];
  const path = folder ? `${s.folder}/${file}` : file;
  return `https://raw.githubusercontent.com/Lailloken/Exile-UI/${s.branch}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** A picture of the tree: its file, its place ("1_2"), the pictures under it. */
export interface LayoutNode {
  name: string;
  file: string;
  children: LayoutNode[];
}

/** An area's pictures: the starts (the tree's first level) and its notes' picture, if it has one. */
export interface AreaLayouts {
  starts: LayoutNode[];
  notes: string | null;
}

const PICTURE = /^(\S+) ((?:\d+)(?:_\d+)*|x)\.(?:jpe?g|png|webp)$/i;

/** The areas' pictures of a list of Exile UI's files (its `file-list.json`'s names, or an array of names), by area id
 * in lower case. */
export function layoutTree(files: Iterable<string>): Map<string, AreaLayouts> {
  const byArea = new Map<string, Map<string, string>>();
  const notes = new Map<string, string>();
  for (const f of files) {
    const m = PICTURE.exec(f);
    if (!m) continue;
    const area = m[1].toLowerCase();
    if (m[2].toLowerCase() === "x") notes.set(area, f);
    else (byArea.get(area) ?? byArea.set(area, new Map()).get(area)!).set(m[2], f);
  }
  const out = new Map<string, AreaLayouts>();
  const order = (a: LayoutNode, b: LayoutNode) => a.name.localeCompare(b.name, "en", { numeric: true });
  for (const [area, names] of byArea) {
    const node = (name: string): LayoutNode => ({ name, file: names.get(name)!, children: [] });
    const nodes = new Map([...names.keys()].map((n) => [n, node(n)]));
    const starts: LayoutNode[] = [];
    for (const [name, n] of nodes) {
      const parent = name.includes("_") ? nodes.get(name.slice(0, name.lastIndexOf("_"))) : undefined;
      if (parent) parent.children.push(n);
      else starts.push(n);
    }
    for (const n of nodes.values()) n.children.sort(order);
    out.set(area, { starts: starts.sort(order), notes: notes.get(area) ?? null });
  }
  for (const [area, f] of notes) if (!out.has(area)) out.set(area, { starts: [], notes: f });
  return out;
}

/** The names a file list (Exile UI's `file-list.json`: `{ "<name>": 1 }`, or an array) holds. */
export function listedFiles(list: unknown): string[] {
  if (Array.isArray(list)) return list.filter((f): f is string => typeof f === "string");
  if (list && typeof list === "object") return Object.keys(list);
  return [];
}

/** Where the player is in an area's tree: the pictures picked, from the start down (their names). What it shows:
 * the pictures to pick among next (`choices`), or, once a whole layout is picked, that one (`layout`). */
export interface LayoutStep {
  /** The pictures picked, from the start down. */
  path: LayoutNode[];
  /** The pictures to pick among next; empty once a whole layout is picked. */
  choices: LayoutNode[];
  /** The whole layout picked, when it is. */
  layout: LayoutNode | null;
}

/** What an area's tree shows after the picks `picked` (names, from the start down; those it does not have ignored).
 * An area of one start only starts past it; a picture with one under it, past that one too. */
export function stepOf(area: AreaLayouts, picked: readonly string[]): LayoutStep {
  const path: LayoutNode[] = [];
  let choices = area.starts;
  for (let i = 0; ; i++) {
    if (!choices.length) break;
    const next = choices.length === 1 ? choices[0] : choices.find((c) => c.name === picked[i]);
    if (!next) break;
    path.push(next);
    choices = next.children;
  }
  const last = path.at(-1);
  const whole = last && !last.children.length ? last : null;
  return { path, choices: whole ? [] : choices, layout: whole };
}

/** The picks once `node` (a picture of `step`'s choices, or one of its path) is pressed: its path down to it. */
export function pickOf(step: LayoutStep, node: LayoutNode): string[] {
  const at = step.path.indexOf(node);
  if (at >= 0) return step.path.slice(0, at + 1).map((n) => n.name);
  return [...step.path.map((n) => n.name), node.name];
}

/** The picks one step back from `step`: its last pick undone (and those an only choice made for it). */
export function backOf(area: AreaLayouts, step: LayoutStep): string[] {
  let names = step.path.map((n) => n.name);
  while (names.length) {
    names = names.slice(0, -1);
    // undone once the tree shows something else than it did
    if (stepOf(area, names).path.length < step.path.length) return names;
  }
  return [];
}

/** How many whole layouts an area may have. */
export function layoutCount(area: AreaLayouts): number {
  const count = (n: LayoutNode): number => (n.children.length ? n.children.reduce((s, c) => s + count(c), 0) : 1);
  return area.starts.reduce((s, n) => s + count(n), 0);
}
