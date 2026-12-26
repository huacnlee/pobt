// The special stash tabs as the game lays them out (data/stash-<game>.json, by scripts/stash-layouts.mjs), and what one
// of each of their items is worth in the market shown. No NSH in it.
import type { Row } from "./market";
import { nameKey } from "./sources";

/** A slot of a tab, in the tab's own units (scripts/stash-layouts.mjs says each letter). */
export interface StashSlot {
  x: number;
  y: number;
  /** The side of one cell. */
  s: number;
  w: number;
  h: number;
  /** Its frame: 1 generic, 2 fancy, 3 epic; none: plain. */
  f?: number;
  /** Its item's English name, and its picture's path; none: a slot for anything. */
  n?: string;
  i?: string;
  /** Its page of the tab; none: on every page. */
  p?: number;
  /** 1: the game shows it only while it holds something (`x`, `y` are not its place): listed apart. */
  o?: 1;
}

export interface StashTab {
  id: string;
  width: number;
  height: number;
  pages?: string[];
  slots: StashSlot[];
}

export interface StashFile {
  version: string;
  /** Its items' names by their English: `zh-rCN` (Tencent's, where known), `zh-rTW`, `ko-KR`. */
  names: Record<string, Partial<Record<string, string>>>;
  tabs: StashTab[];
}

/** What a market or a site calls an item by, whichever way it spells it: letters and digits of an English name, a name
 * in another script as it is. */
export const itemKey = (name: string): string => nameKey(name) || name.trim();

/** What one of an item is worth: a market's row, or the unit its prices are in (which it lists no price of). */
export type Priced = Pick<Row, "name" | "chaos"> & Partial<Pick<Row, "id" | "local" | "icon" | "borrowed">>;

/** The market's prices by every name an item goes by (English, the market's own language). */
export type Book = ReadonlyMap<string, Priced>;

/** The book of a market's rows whose base unit is `base` ("Chaos Orb"): worth one, listed or not. */
export function bookOf(rows: Priced[], base: string): Book {
  const book = new Map<string, Priced>();
  for (const row of rows) for (const name of [row.name, row.local]) if (name && !book.has(itemKey(name))) book.set(itemKey(name), row);
  if (!book.has(itemKey(base))) book.set(itemKey(base), { name: base, chaos: 1 });
  return book;
}

/** The first of an item's names (its English, its name on the market's realm) that `book` has. */
export function find<T>(book: ReadonlyMap<string, T>, names: (string | undefined)[]): T | undefined {
  for (const name of names) {
    const hit = name ? book.get(itemKey(name)) : undefined;
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** The slots a page of a tab draws in their places, and those listed under it. */
export function slotsOf(tab: StashTab, page: number): { drawn: StashSlot[]; apart: StashSlot[] } {
  const on = tab.slots.filter((s) => s.p === undefined || s.p === page);
  return { drawn: on.filter((s) => !s.o), apart: on.filter((s) => s.o) };
}

/** Whether every word of a search is in one of an item's names. */
export function matches(query: string, names: (string | undefined)[]): boolean {
  const text = names.filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((w) => text.includes(w));
}

/** The picture of an item by its path in the game's files: Path of Exile's on its own CDN, Path of Exile 2's (which
 * that CDN has not under its path) in RePoE's export of the game's art. */
export const stashArt = (game: "poe1" | "poe2", path: string) => (game === "poe1" ? `image/${path}.png` : `https://repoe-fork.github.io/poe2/${path}.webp`);
