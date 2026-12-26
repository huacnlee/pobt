// The guide's `mechanics` as the page shows them (components/Keys.astro): cut into a title and the rest, each in the
// chapters it is about.
import { piecesOf, type Stage, type Words } from "../../../src/leveling/core/builds";
import type { Guide } from "./guides";

export type Drawn = "timing" | "tornado" | "sets";
export interface Key {
  title: string;
  text: string;
  /** Added by POBT: not the author's. */
  ours: boolean;
  drawing?: Drawn;
}

const OURS = /^(?:Optional|可选)\s*[（(](?:added by POBT|POBT 补充)[)）]\s*[:：]\s*/;
/** What the words are about, by the gems they name. */
const DRAWN: [Drawn, (gems: string[]) => boolean][] = [
  ["timing", (gems) => gems[0] === "Snipe" && gems.some((n) => n.startsWith("Window of Opportunity"))],
  ["tornado", (gems) => gems[0] === "Tornado Shot"],
  ["sets", (gems) => ["Permafrost Bolts", "Fragmentation Rounds", "Crossbow Shot"].every((n) => gems.includes(n))],
];

/** A title and what follows it: what is said before the first colon, or a first sentence, where that is short. */
function cut(text: string, plain: (s: string) => string): [string, string] {
  // a name's own marks aside
  const at = /[:：]\s*|(?<=[^\d])\.\s+|。/.exec(text.replace(/\{[^{}]*\}/g, (x) => "_".repeat(x.length)));
  if (!at) return ["", text];
  const [title, rest] = [text.slice(0, at.index), text.slice(at.index + at[0].length)];
  const short = plain(title);
  // a Chinese character is as wide as two letters
  const wide = [...short].reduce((n, c) => n + (c > "\u2e80" ? 2 : 1), 0);
  const said = (s: string) => (/^[a-z]/.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s);
  return rest.trim() && wide <= 56 ? [said(title), said(rest)] : ["", said(text)];
}

const gemsIn = (w: Words) => piecesOf(w.en).flatMap((p) => (typeof p !== "string" && p.kind === "gem" ? [p.name] : []));

export function keysOf(g: Guide, s: Stage): Key[] {
  const linked = (x: Stage) => new Set(x.links.flatMap((l) => l.gems));
  const own = linked(s);
  const all = g.b.stages.map(linked);
  const drawn = new Set<Drawn>();
  return g.b.mechanics
    .filter((m) => {
      // said of the skill it begins with, else of any it names; of none a chapter has: in every chapter
      const gems = gemsIn(m);
      const about = m.en.startsWith("{gem:") ? gems.slice(0, 1) : gems;
      return about.some((n) => own.has(n)) || !about.some((n) => all.some((x) => x.has(n)));
    })
    .map((m) => {
      const text = g.words(m);
      const [title, rest] = cut(text.replace(OURS, ""), g.plainText);
      const drawing = DRAWN.find(([what, of]) => of(gemsIn(m)) && !drawn.has(what))?.[0];
      if (drawing) drawn.add(drawing);
      return { title, text: rest, ours: OURS.test(text), ...(drawing && { drawing }) };
    })
    .sort((a, b) => Number(!!b.drawing) - Number(!!a.drawing));
}

/** Whether `when` (English) says it is of a chapter, by the levels, the acts or the part of the game it names; undefined
 * when it names none. */
function saidOf(when: string, s: Stage): boolean | undefined {
  const level = (from: number, to: number) => s.from <= to && s.to > from;
  const act = (from: number, to: number) => (s.acts.length ? s.acts.some((a) => Number(a) >= from && Number(a) <= to) : to === Infinity);
  for (const [word, of] of [["level", level], ["act", act]] as const) {
    const m = new RegExp(`(?:\\b(from|up to|to|until|before)\\s+)?\\b${word}s?\\s+(\\d+)(?:\\s*(?:to|-|–)\\s*(\\d+))?`, "i").exec(when);
    if (!m) continue;
    const n = Number(m[2]);
    const how = m[1]?.toLowerCase();
    if (m[3]) return of(n, Number(m[3]));
    return how === "from" ? of(n, Infinity) : how === "before" ? of(1, n - 1) : how ? of(1, n) : of(n, n);
  }
  if (/\b(?:in|from) maps\b|^maps\b/i.test(when)) return !s.acts.length;
  if (/\bin the campaign\b|^leveling\b/i.test(when)) return s.acts.length > 0;
  return undefined;
}

/** The guide's `rotation` in a chapter: not what it says is of other levels or acts, nor what takes a skill the reader
 * gets only later or none they have. What tells neither is in every chapter. */
export function playOf(g: Guide, s: Stage): Guide["b"]["rotation"] {
  const linked = g.b.stages.map((x) => new Set(x.links.flatMap((l) => l.gems)));
  const now = g.b.stages.indexOf(s);
  return g.b.rotation.filter((r) => {
    if (saidOf(r.when.en, s) === false) return false;
    // "Before <skill>": no longer in the chapters after the one that brings it
    const before = /\bbefore ([^,:]+)/i.exec(r.when.en)?.[1]?.trim();
    const brings = before ? linked.findIndex((x) => x.has(before)) : -1;
    if (brings >= 0 && now > brings) return false;
    const first = r.gems.map((n) => linked.findIndex((x) => x.has(n))).filter((i) => i >= 0);
    return !first.length || (first.every((i) => i <= now) && r.gems.some((n) => linked[now]!.has(n)));
  });
}
