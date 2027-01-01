// The guide to an area (src/leveling/data/guide-<game>.json, poenavi's, translated: scripts/leveling-guides.mjs) as
// poenavi picks it (guide_data.py `get_zone_guide`): by the player's visit of the area (the first, the second…), the
// route chosen through an act (Path of Exile 1's Act 3 and Act 8 have two), and the flags of how far the player is
// (an area reached, a boss met), a guide of a flag before the visit's own; and its texts in a language. No NSH in it.
import type { Lang } from "./campaign";

/** A text in Japanese (poenavi's) and its translations. */
export type Texts = { ja: string } & Partial<Record<Lang, string>>;

/** What sets a flag: an area entered (`enter`), entered the first time (`first`), an NPC speaking (`says`: its name
 * before ": " in the log, and the start of its line when it says it, in each language). `recount`: areas a visit
 * counts in again when the player went to town between two entries. */
export interface FlagRules {
  enter: Record<string, string[]>;
  first: Record<string, string[]>;
  says: Record<string, { speaker: Partial<Record<Lang, string>>; line?: Partial<Record<Lang, string>> }>;
  recount: string[];
}

/** A guide as the data has it: texts are `@<path>` of `texts`. */
type Raw = Record<string, unknown>;

export interface GuideFile {
  flags: FlagRules;
  texts: Record<string, Texts>;
  /** Each area's guide, by the game's id. */
  areas: Record<string, Raw>;
  /** The guides an act has of an area of another act (Aspirants' Plaza in Act 4, 8, 10), by act. */
  byAct: Record<string, Record<string, Raw>>;
}

/** A guide resolved: its texts (each in every language it has), where to go, and the short form for the overlay. */
export interface Guide {
  objective?: Texts;
  layout?: Texts;
  tips?: Texts;
  summary?: Texts;
  /** "n", "ne", … or "none". */
  direction?: string;
  /** The area's level the guide says, when it differs on a later visit. */
  level?: number;
  mini?: { text?: Texts; voice?: Texts; direction?: string; expFarm?: boolean };
  /** POBT's own guide (`pobt/…` texts: scripts/leveling-poe2-guide.mjs, from poe2db), not poenavi's. */
  own?: boolean;
}

/** The routes an act may be taken by, by act (Path of Exile 1's). */
export const ROUTES: Record<string, string[]> = { "3": ["standard", "library_detour"], "8": ["standard", "underbelly"] };

const PAYLOAD = ["objective", "layout", "tips", "direction", "summary", "level", "mini_navi"];
const isObject = (x: unknown): x is Raw => !!x && typeof x === "object" && !Array.isArray(x);
const hasPayload = (e: Raw) => PAYLOAD.some((k) => k in e);
const isStructured = (e: Raw) => "default" in e || "flags" in e;
const isVisits = (e: Raw) => "visits" in e || "routes" in e;

/** The visits a guide of visit `visit` falls back on: that one, the second, the first. */
function visitKeys(visit: number): string[] {
  const keys = visit >= 2 ? [String(visit), "2", "1"] : ["1"];
  return [...new Set(keys)];
}

function visitEntries(entry: Raw, visit: number): Raw[] {
  const visits = entry.visits;
  if (isObject(visits)) return visitKeys(visit).map((k) => visits[k]).filter(isObject);
  return hasPayload(entry) || isStructured(entry) ? [entry] : [];
}

/** Whether a guide has something to show (not only a direction). */
function displayable(g: Raw | null | undefined): g is Raw {
  if (!g) return false;
  for (const k of ["objective", "layout", "tips", "summary"]) if (typeof g[k] === "string" && (g[k] as string).trim()) return true;
  if (g.level) return true;
  const mini = g.mini_navi;
  if (isObject(mini) && ((typeof mini.text === "string" && mini.text.trim()) || (Array.isArray(mini.pages) && mini.pages.length))) return true;
  return isObject(g.flags) && Object.keys(g.flags).length > 0;
}

/** A guide with default and flags: the flag's (several flags joined by "+" first, all of them set), over the default. */
function byFlags(entry: Raw, flags: Set<string>, flagOnly: boolean): Raw | null {
  let base = isObject(entry.default) ? entry.default : null;
  if (!base && hasPayload(entry)) base = Object.fromEntries(Object.entries(entry).filter(([k]) => k !== "flags"));
  const own: Raw = isObject(entry.flags) ? entry.flags : {};
  if (flags.size) {
    const joined = Object.keys(own)
      .filter((k) => k.includes("+"))
      .sort((a, b) => b.split("+").length - a.split("+").length);
    for (const k of joined) {
      const need = k.split("+").map((p) => p.trim()).filter(Boolean);
      if (need.length && need.every((f) => flags.has(f)) && isObject(own[k])) return { ...(base ?? {}), ...own[k] };
    }
    for (const f of flags) if (isObject(own[f])) return { ...(base ?? {}), ...own[f] };
  }
  return flagOnly ? null : base;
}

function candidate(entry: Raw, flags: Set<string>, flagOnly: boolean): Raw | null {
  if (isStructured(entry)) {
    const g = byFlags(entry, flags, flagOnly);
    return displayable(g) ? g : null;
  }
  return flagOnly || !displayable(entry) ? null : entry;
}

/** The direction of the first visit's (or default) guide, which a later one without its own keeps. */
function baseDirection(entry: Raw): string | undefined {
  if (isVisits(entry)) return isObject(entry.visits) && isObject(entry.visits["1"]) ? baseDirection(entry.visits["1"]) : undefined;
  if (isStructured(entry)) return isObject(entry.default) ? (entry.default.direction as string | undefined) : undefined;
  return entry.direction as string | undefined;
}

/** The guide to area `id` in `act` on visit `visit`, with `flags` set and `route` taken (its act's; "standard" or
 * none for the usual); null when the guide has none. */
export function guideFor(file: GuideFile, id: string, act: string | undefined, visit: number, flags: Set<string>, route?: string): Guide | null {
  const entry = (act && file.byAct[act]?.[id]) || file.areas[id];
  if (!isObject(entry)) return null;
  const direction = baseDirection(entry);
  const finish = (g: Raw): Guide => {
    // what the area's own mini guide says of itself and the visit's does not
    const zoneMini = isObject(entry.mini_navi) ? entry.mini_navi : null;
    const mini = isObject(g.mini_navi) ? { ...(zoneMini ?? {}), ...g.mini_navi } : zoneMini;
    return shape({ ...g, direction: g.direction ?? direction, mini_navi: mini }, file);
  };
  const routes: Raw = isObject(entry.routes) ? entry.routes : {};
  const routed = route && route !== "standard" && isObject(routes[route]) ? visitEntries(routes[route] as Raw, visit) : [];
  if (routed.length) {
    for (const flagOnly of [true, false]) {
      if (flagOnly && !flags.size) continue;
      for (const e of routed) {
        const g = candidate(e, flags, flagOnly);
        if (g) return finish(g);
      }
    }
    // the usual route's guide, without its flags (they are of the usual route)
    flags = new Set();
  }
  const list = isVisits(entry) ? visitEntries(entry, visit) : hasPayload(entry) || isStructured(entry) ? [entry] : [];
  for (const flagOnly of [true, false]) {
    if (flagOnly && !flags.size) continue;
    for (const e of list) {
      const g = candidate(e, flags, flagOnly);
      if (g) return finish(g);
    }
  }
  return null;
}

/** What to do in an area when the player comes back to it: on a later visit, or once something was done. */
export interface Later {
  /** The visit it is of (the second on). */
  visit?: number;
  /** The areas gone into before it. */
  areas: string[];
  /** Who has spoken before it (a boss met), in each language. */
  speakers: Partial<Record<Lang, string>>[];
  text: Texts;
}

/** What the guide says of area `id` for later: each visit's after the first and each flag's, in the guide's order. */
export function laterGuides(file: GuideFile, id: string, act: string | undefined, route?: string): Later[] {
  const area = (act && file.byAct[act]?.[id]) || file.areas[id];
  if (!isObject(area)) return [];
  const routes: Raw = isObject(area.routes) ? area.routes : {};
  const entry = route && route !== "standard" && isObject(routes[route]) ? (routes[route] as Raw) : area;
  const visits: [string, unknown][] = isObject(entry.visits) ? Object.entries(entry.visits).sort((a, b) => Number(a[0]) - Number(b[0])) : [["1", entry]];
  const out: Later[] = [];
  const add = (raw: Raw, of: Omit<Later, "text">) => {
    const g = shape(raw, file);
    const text = [g.objective, g.summary, g.mini?.text].find((x) => x?.ja.trim());
    if (text && !out.some((l) => l.text.ja === text.ja)) out.push({ ...of, text });
  };
  for (const [visit, e] of visits) {
    if (!isObject(e)) continue;
    const base = isObject(e.default) ? e.default : e;
    if (Number(visit) > 1) add(base, { visit: Number(visit), areas: [], speakers: [] });
    const flags: Raw = isObject(e.flags) ? e.flags : {}; // named with its type: nshs takes `{}` for it otherwise, with no keys
    for (const [flag, raw] of Object.entries(flags)) {
      if (!isObject(raw)) continue;
      const needs = flag.split("+").map((f) => f.trim());
      const areas = needs.flatMap((f) => (file.flags.enter[f] ?? file.flags.first[f] ?? []).slice(0, 1));
      const speakers = needs.flatMap((f) => (file.flags.says[f] ? [file.flags.says[f].speaker] : []));
      // a flag nothing sets is never shown
      if (areas.length + speakers.length) add(raw, { areas, speakers });
    }
  }
  return out;
}

/** A raw guide's texts looked up, its shape POBT's. */
function shape(g: Raw, file: GuideFile): Guide {
  const text = (v: unknown): Texts | undefined => (typeof v === "string" && v.startsWith("@") ? file.texts[v.slice(1)] : undefined);
  const mini = isObject(g.mini_navi) ? g.mini_navi : null;
  const own = ["objective", "layout", "tips", "summary"].some((k) => typeof g[k] === "string" && (g[k] as string).startsWith("@pobt/"));
  return {
    own: own || undefined,
    objective: text(g.objective),
    layout: text(g.layout),
    tips: text(g.tips),
    summary: text(g.summary),
    direction: typeof g.direction === "string" ? g.direction : undefined,
    level: typeof g.level === "number" ? g.level : undefined,
    mini: mini
      ? {
          text: text(mini.text),
          voice: text(mini.voice_text),
          direction: typeof mini.direction === "string" ? mini.direction : undefined,
          expFarm: mini.exp_farm === true || undefined,
        }
      : undefined,
  };
}

/** A text in `lang`, else English, else poenavi's Japanese. */
export const textIn = (t: Texts | undefined, lang: Lang): string => (t ? (t[lang] ?? t.en ?? t.ja) : "");

/** A piece of a guide's text: words (in a colour), a mark of what to do there, or the end of a line. */
export type Piece = { text: string; color?: string } | { mark: string } | { br: true };

/** The marks a text may have ([boss], [town]…), shown as a sign. */
export const MARKS: Record<string, string> = { boss: "☠", town: "⌂", move: "➜", wp: "◈", quest: "!", portal: "◎", trial: "⚑", craft: "⚒" };

/** A guide's text in pieces: its colours (`<span style='color:#dddd44'>…</span>`), marks and lines. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  const colors: string[] = [];
  const re = /<span style=['"]\s*color:\s*(#[0-9a-fA-F]{3,8});?\s*['"]>|<\/span>|\[([a-z_]+)\]|\n/g;
  let last = 0;
  const push = (s: string) => s && out.push({ text: s, color: colors.at(-1) });
  for (const m of text.matchAll(re)) {
    push(text.slice(last, m.index));
    if (m[1]) colors.push(m[1]);
    else if (m[0] === "</span>") colors.pop();
    else if (m[2]) out.push(m[2] in MARKS ? { mark: m[2] } : { text: m[0], color: colors.at(-1) });
    else out.push({ br: true });
    last = m.index! + m[0].length;
  }
  push(text.slice(last));
  return out;
}

const SECTION = /^【[^】]*(?:Boss Info|信息|資訊|정보)】/i;
const FIGHT = /^(?:Damage(?: type)?|Attributes?|Resist(?:s|ances?)|Weak(?:ness| to)|伤害类型|伤害|属性|抗性|弱点|傷害類型|傷害|屬性|弱點|피해 유형|피해|속성|저항|약점)\s*[:：]/;

/** A guide's text without how a boss hits and what it resists, which the boss's own card says: those lines, and the
 * whole paragraph ("Boss Info") where nothing else but the boss's name is in it. */
export function withoutFights(text: string): string {
  const bare = (line: string | undefined) => (line ?? "").replace(/<[^>]+>/g, "").trim();
  const tags = (lines: string[]) => lines.flatMap((l) => l.match(/<[^>]+>/g) ?? []).join("");
  const lines = text.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; ) {
    let end = i;
    while (end < lines.length && bare(lines[end])) end++;
    const part = lines.slice(i, end);
    const fight = part.map((l) => FIGHT.test(bare(l)));
    // a heading alone, or a name with the fight right under it, says nothing without it
    const own = (l: string, k: number) => !fight[k] && !fight[k + 1] && bare(l).replace(SECTION, "") !== "";
    if (fight.filter(Boolean).length < 2) out.push(...part);
    else {
      const kept = part.some(own) ? part.filter((_, k) => !fight[k]) : [];
      // the colours opened and closed in what is left out stay in step
      out.push(...kept.slice(0, -1), (kept.at(-1) ?? "") + tags(part.filter((l) => !kept.includes(l))));
    }
    if (end < lines.length) out.push(lines[end]);
    i = end + 1;
  }
  const all = out.join("\n");
  if (!bare(all)) return "";
  // no empty line first or last, whatever colours stand around it
  return all.replace(/^(?:\s|<[^>]+>)+|(?:\s|<[^>]+>)+$/g, (ends) => tags([ends]));
}

/** A guide's text as plain words (for speech): no colours, marks or bullets. */
export const plainText = (text: string) =>
  pieces(text)
    .map((p) => ("br" in p ? "\n" : "mark" in p ? " " : p.text))
    .join("")
    .replace(/^[\s・▸•－※]+/gm, "")
    .trim();

/** The arrows of directions. */
export const ARROWS: Record<string, string> = { n: "↑", s: "↓", e: "→", w: "←", ne: "↗", nw: "↖", se: "↘", sw: "↙" };
