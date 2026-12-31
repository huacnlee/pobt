// The game's pictures the pages show: public/game with its manifest.json, made by scripts/guide-pictures.mjs from the
// app's sources. All of the game's art on the site is in that one folder: without it the pages draw their own marks
// and trees. With it a picture missing, or a tree behind its guide, ends the build.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Build, GameRef } from "../../../src/leveling/core/builds";
import { treeKey, wholeWay } from "../../../src/leveling/core/guide-page";

export interface Picture {
  file: string;
  w: number;
  h: number;
}
type Kind = "gems" | "items" | "passives" | "classes";
/** A game's tree in public/game/<game>/tree (scripts/guide-tree.mjs). */
interface TreeMade {
  /** The tree's version, and the ascendancies it has the art of. */
  key: string;
  ascendancies: string[];
  /** A picture of each guide's whole way, and what it was made of (`treeKey`). */
  stills: Record<string, Picture & { of: string }>;
}
type Manifest = Record<string, Record<Kind, Record<string, Picture>> & { tree: TreeMade }>;

const FILE = join(process.env.GAME_PICTURES ?? join(process.cwd(), "public/game"), "manifest.json");
const manifest = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Manifest) : null;
const AGAIN = "run scripts/guide-pictures.mjs";
const url = (file: string) => `${import.meta.env.BASE_URL}game/${file}`;

export const hasPictures = manifest !== null;

const SCENES = join(FILE, "../scenes");
/** The paintings behind the home's first screen, those of the app's own home: one of them at random. Empty without the
 * game's pictures. */
export const scenes = (): string[] => (existsSync(SCENES) ? readdirSync(SCENES).filter((f) => f.endsWith(".webp")).map((f) => url(`scenes/${f}`)) : []);

export function picture(game: string, kind: Kind, name: string): { src: string; w: number; h: number } | null {
  if (!manifest) return null;
  const p = manifest[game]?.[kind][name];
  if (!p) throw new Error(`no picture of ${name} (${game}, ${kind}): ${AGAIN}`);
  return { src: url(p.file), w: p.w, h: p.h };
}

/** The passive tree of a guide: the folder its page loads it from, and a picture of the guide's whole way through it; null
 * without the game's pictures. */
export function treeFiles(b: Build, refs: GameRef): { root: string; still: { src: string; w: number; h: number } } | null {
  if (!manifest) return null;
  const made = manifest[b.game]?.tree;
  const still = made?.stills[b.id];
  if (!still || made!.key !== refs.tree || !made!.ascendancies.includes(b.ascendancy)) throw new Error(`no tree of ${b.id}: ${AGAIN}`);
  if (still.of !== treeKey(wholeWay(refs.routes[b.id]!))) throw new Error(`the picture of the tree of ${b.id} is behind the guide: ${AGAIN}`);
  return { root: url(`${b.game}/tree/`), still: { src: url(still.file), w: still.w, h: still.h } };
}
