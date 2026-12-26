// The game's pictures the pages show: public/game with its manifest.json, made by scripts/guide-pictures.mjs from the
// app's sources. All of the game's art on the site is in that one folder: without it the pages draw their own marks
// and trees. With it a picture missing, or a tree behind its guide, ends the build.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Build, type Route, type Stage, type Variant } from "../../../src/leveling/core/builds";
import { setsOf, takenBy, treeKey } from "../../../src/leveling/core/guide-page";

export interface Picture {
  file: string;
  w: number;
  h: number;
}
export type TreeKind = "part" | "whole" | "ascend";
export interface TreePicture {
  file: string;
  /** The widths it is had in, and its height at the last. */
  widths: number[];
  h: number;
  /** What it was made of (`treeKey`). */
  of: string;
  /** Where the passives the guides name are in it, in percent. */
  spots: Record<string, [number, number]>;
}
type Kind = "gems" | "items" | "passives" | "classes";
type Manifest = Record<string, Record<Kind, Record<string, Picture>> & { trees: Record<string, Record<string, Partial<Record<TreeKind, Record<Variant, TreePicture>>>>>; whole: Record<string, Record<Variant, TreePicture>> }>;

const FILE = join(process.env.GAME_PICTURES ?? join(process.cwd(), "public/game"), "manifest.json");
const manifest = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Manifest) : null;
const AGAIN = "run scripts/guide-pictures.mjs";
const url = (file: string) => `${import.meta.env.BASE_URL}game/${file}`;

export const hasPictures = manifest !== null;

export function picture(game: string, kind: Kind, name: string): { src: string; w: number; h: number } | null {
  if (!manifest) return null;
  const p = manifest[game]?.[kind][name];
  if (!p) throw new Error(`no picture of ${name} (${game}, ${kind}): ${AGAIN}`);
  return { src: url(p.file), w: p.w, h: p.h };
}

/** The passive tree of a stage: its own part, the whole way to the last, or the ascendancy's; null where it has none. */
export function treePicture(b: Build, route: Route, s: Stage, v: Variant, kind: TreeKind) {
  if (!manifest) return null;
  const p = kind === "whole" ? manifest[b.game]?.whole[b.id]?.[v] : manifest[b.game]?.trees[b.id]?.[s.id]?.[kind]?.[v];
  if (!p) {
    if (kind === "ascend") return null;
    throw new Error(`no picture of the tree of ${b.id}, ${s.id}: ${AGAIN}`);
  }
  if (kind !== "ascend") {
    // the whole is all that is had in the end
    const at = kind === "whole" ? b.stages.at(-1)! : s;
    const { had, now } = takenBy(b, route, at, v);
    const sets = setsOf(route, at, v);
    if (p.of !== treeKey(kind === "whole" ? { had: [route.start], now: [...had, ...now], sets } : { had: [route.start, ...had], now, sets })) throw new Error(`the picture of the tree of ${b.id}, ${s.id} is behind the guide: ${AGAIN}`);
  }
  const at = (w: number) => url(`${p.file}@${w}.webp`);
  return { src: at(p.widths.at(-1)!), srcset: p.widths.map((w) => `${at(w)} ${w}w`).join(", "), w: p.widths.at(-1)!, h: p.h, spots: p.spots };
}
