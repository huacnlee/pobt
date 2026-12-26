// The build guides (src/leveling/builds/<id>.json, described in src/leveling/builds/README.md): one build from its first
// area to later maps, in stages, for a league's start and for a character with currency. What the game's data says of the
// gems, passives, items and stats a guide names is data/builds-ref.json, by scripts/leveling-builds.mjs. No NSH in it.
import type { Campaign, Lang, Offer } from "./campaign";

/** A guide's own words: English and Simplified Chinese, both always. */
export interface Words {
  en: string;
  "zh-rCN": string;
}

/** `start`: a league's start, with what drops and quests give; `rich`: with currency to spend. */
export type Variant = "start" | "rich";
export const VARIANTS: Variant[] = ["start", "rich"];

/** What is shown in one of the variants only; in both when it does not say. */
interface Only {
  only?: Variant;
}

/** Gems linked together: the first is the skill, or the trigger support of the bow skills after it. */
export interface LinkGroup extends Only {
  gems: string[];
  /** What it is for. */
  role: Words;
  /** Path of Exile 2's weapon set it is used with. */
  set?: 1 | 2;
  /** Not needed to go on: when there is a socket left. */
  optional?: boolean;
}

/** A search on the trade site: the category and the stats wanted, at least `atLeast` of them. */
export interface GearSearch {
  category: string;
  /** `type|text` of the trade site's stats ("explicit|#% increased Movement Speed"). */
  stats: string[];
  atLeast: number;
}

export interface Gear extends Only {
  slot: Words;
  want: Words;
  /** Uniques to look for, by name. */
  uniques?: string[];
  /** Bases to look for, by name. */
  bases?: string[];
  search?: GearSearch;
}

export interface Step extends Only {
  /** Its own in the stage: what the player ticked is kept by it. */
  id: string;
  text: Words;
}

export interface Stage {
  id: string;
  name: Words;
  /** The character's level as the stage starts and as it ends. */
  from: number;
  to: number;
  /** The acts it covers; none: maps. */
  acts: string[];
  goal: Words;
  links: LinkGroup[];
  passives: { names: string[]; why: Words; only?: Variant }[];
  gear: Gear[];
  steps: Step[];
  /** What commonly goes wrong, and what to do about it. */
  wrong: { problem: Words; fix: Words; only?: Variant }[];
}

export interface Build {
  format: 1;
  /** The file's name. */
  id: string;
  game: "poe1" | "poe2";
  /** The game version it was checked for, and when. */
  patch: string;
  checked: string;
  class: string;
  ascendancy: string;
  /** The gem whose picture stands for the build. */
  icon: string;
  name: Words;
  summary: Words;
  suits: Words;
  strengths: Words[];
  weaknesses: Words[];
  /** The buttons pressed, by what they are pressed for. */
  rotation: { when: Words; gems: string[]; how: Words }[];
  /** How the skills work together: what a veteran forgets. */
  mechanics: Words[];
  ascend: { names: string[]; when: Words; why: Words }[];
  variants: Record<Variant, Words>;
  stages: Stage[];
  /** What could not be checked, said to the reader. */
  unverified: Words[];
}

// ---- what the game's data says

export interface GemRef {
  /** Its base item's id in the game's data: its picture's, and the campaign's offers'. */
  id: string;
  color: "str" | "dex" | "int" | "white";
  support: boolean;
  /** The character's level its first level asks for; Path of Exile 2's: that of a skill gem of its tier. */
  level: number;
  /** Path of Exile 2: the level of the uncut gem that makes it (its tier); 0: an ascendancy passive gives it. */
  tier?: number;
  /** Path of Exile 2: made of an uncut Spirit gem. */
  spirit?: boolean;
  /** What its skill does, as Path of Building words it. */
  text: string;
}

export interface PassiveRef {
  kind: "notable" | "keystone" | "ascendancy";
  icon: string;
  stats: string[];
}

export interface GameRef {
  /** The Path of Building it was read from, and its passive tree's version. */
  pob: string;
  tree: string;
  gems: Record<string, GemRef>;
  passives: Record<string, PassiveRef>;
  /** By name: the base, and the level it is worn at. */
  uniques: Record<string, { base: string; level: number }>;
  bases: Record<string, { level: number }>;
  /** The trade site's id of each stat searched, by `type|text`. */
  stats: Record<string, string>;
}

export type Refs = Record<"poe1" | "poe2", GameRef>;

// ---- its texts

export const REF_KINDS = ["gem", "passive", "unique", "base", "area"] as const;
export type RefKind = (typeof REF_KINDS)[number];
export interface NamedRef {
  kind: RefKind;
  /** Its English name; an area's id. */
  name: string;
}
export type Piece = string | NamedRef;

/** A text's words and what it names (`{gem:Ice Shot}`, `{area:1_1_2}`), in order. */
export function piecesOf(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(/\{(\w+):([^{}]+)\}/g)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ kind: m[1] as RefKind, name: m[2]! });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** What a text names, each once. */
export function namedIn(text: string): NamedRef[] {
  const seen = new Set<string>();
  return piecesOf(text).filter((p): p is NamedRef => typeof p !== "string" && !seen.has(`${p.kind}:${p.name}`) && !!seen.add(`${p.kind}:${p.name}`));
}

/** A guide's words in `lang`: Traditional Chinese reads the Simplified, the others English. */
export const wordsIn = (w: Words, lang: Lang): string => (lang === "zh-rCN" || lang === "zh-rTW" ? w["zh-rCN"] : w.en);

/** What is shown of `list` in `variant`. */
export const shownIn = <T extends Only>(list: T[], variant: Variant): T[] => list.filter((x) => !x.only || x.only === variant);

/** Every text of a guide, with where it is. */
export function textsOf(b: Build): [string, Words][] {
  const list = (where: string, words: Words[]): [string, Words][] => words.map((w, i) => [`${where}[${i}]`, w]);
  return [
    ["name", b.name],
    ["summary", b.summary],
    ["suits", b.suits],
    ...list("strengths", b.strengths),
    ...list("weaknesses", b.weaknesses),
    ...list("mechanics", b.mechanics),
    ...list("unverified", b.unverified),
    ...list("rotation", b.rotation.flatMap((r) => [r.when, r.how])),
    ...list("ascend", b.ascend.flatMap((a) => [a.when, a.why])),
    ["variants.start", b.variants.start],
    ["variants.rich", b.variants.rich],
    ...b.stages.flatMap((s): [string, Words][] => [
      [`${s.id}.name`, s.name],
      [`${s.id}.goal`, s.goal],
      ...list(`${s.id}.links`, s.links.map((l) => l.role)),
      ...list(`${s.id}.passives`, s.passives.map((p) => p.why)),
      ...list(`${s.id}.gear`, s.gear.flatMap((g) => [g.slot, g.want])),
      ...list(`${s.id}.steps`, s.steps.map((x) => x.text)),
      ...list(`${s.id}.wrong`, s.wrong.flatMap((w) => [w.problem, w.fix])),
    ]),
  ];
}

/** Everything a guide names, by kind, each once (scripts/leveling-builds.mjs looks them up). */
export function namesOf(b: Build): Record<RefKind | "stat", string[]> {
  const out: Record<RefKind | "stat", Set<string>> = { gem: new Set([b.icon]), passive: new Set(), unique: new Set(), base: new Set(), area: new Set(), stat: new Set() };
  for (const [, w] of textsOf(b)) for (const t of [w.en, w["zh-rCN"]]) for (const r of namedIn(t)) out[r.kind]?.add(r.name);
  for (const r of b.rotation) for (const g of r.gems) out.gem.add(g);
  for (const a of b.ascend) for (const n of a.names) out.passive.add(n);
  for (const s of b.stages) {
    for (const l of s.links) for (const g of l.gems) out.gem.add(g);
    for (const p of s.passives) for (const n of p.names) out.passive.add(n);
    for (const g of s.gear) {
      for (const n of g.uniques ?? []) out.unique.add(n);
      for (const n of g.bases ?? []) out.base.add(n);
      for (const n of g.search?.stats ?? []) out.stat.add(n);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()])) as Record<RefKind | "stat", string[]>;
}

// ---- where a gem is had

/** Path of Exile 1: how class `cls` first gets gem `id`: the quest that gives it, and the first that has it sold; not
 * Tencent's own offers unless `tencent`. */
export function gemOffers(campaign: Campaign, id: string, cls: string, tencent: boolean): { given?: Offer; sold?: Offer } {
  const acts = campaign.acts.map((a) => a.act);
  const own = (campaign.gems?.[id] ?? [])
    .filter((o) => (!o.classes.length || o.classes.includes(cls)) && (tencent || !o.tencent))
    .sort((a, b) => acts.indexOf(campaign.quests![a.quest]!.act) - acts.indexOf(campaign.quests![b.quest]!.act));
  return { given: own.find((o) => !o.sold), sold: own.find((o) => o.sold) };
}

/** The first act class `cls` can have gem `id` in; null when no quest gives it and no vendor sells it. */
export function gemAct(campaign: Campaign, id: string, cls: string): string | null {
  const { given, sold } = gemOffers(campaign, id, cls, false);
  const acts = [given, sold].filter((o) => !!o).map((o) => campaign.acts.findIndex((a) => a.act === campaign.quests![o.quest]!.act));
  return acts.length ? campaign.acts[Math.min(...acts)]!.act : null;
}

// ---- where the player is in it

/** The stage a character is at: that of the act they are in (its last whose level they reached, of an act in several), or
 * by their level past the campaign or with no act known. */
export function stageAt(b: Build, level: number | null, act: string | undefined): Stage {
  const inAct = act ? b.stages.filter((s) => s.acts.includes(act)) : [];
  const list = inAct.length ? inAct : b.stages;
  return list.filter((s) => s.from <= (level ?? 1)).at(-1) ?? list[0]!;
}

/** The steps of a stage that name area `id`. */
export const stepsIn = (s: Stage, variant: Variant, id: string): Step[] =>
  shownIn(s.steps, variant).filter((x) => namedIn(x.text.en).some((r) => r.kind === "area" && r.name === id));

// ---- what is bought

/** The trade site's search of a gem (Path of Exile's site names a support with "Support" after it). */
export const gemSearch = (game: Build["game"], name: string, ref: GemRef) => ({ type: game === "poe1" && ref.support ? `${name} Support` : name });
export const uniqueSearch = (ref: GameRef, name: string) => ({ name, type: ref.uniques[name]!.base });
export const baseSearch = (name: string) => ({ type: name });

/** The trade site's search of a rare: its category and stats, worn at `level` or under when the campaign is not over. */
export function gearSearch(ref: GameRef, s: GearSearch, level: number | null) {
  return {
    filters: {
      type_filters: { filters: { category: { option: s.category }, rarity: { option: "nonunique" } } },
      ...(level === null ? {} : { req_filters: { filters: { lvl: { max: level } } } }),
    },
    stats: [{ type: "count", value: { min: s.atLeast }, filters: s.stats.map((k) => ({ id: ref.stats[k]! })) }],
  };
}

/** The whole search, by instant buyout, the cheapest first. */
export const searchJson = (query: object): string => JSON.stringify({ query: { status: { option: "securable" }, stats: [{ type: "and", filters: [] }], ...query }, sort: { price: "asc" } });

// ---- its faults

const KEYS: Record<string, string[]> = {
  build: ["format", "id", "game", "patch", "checked", "class", "ascendancy", "icon", "name", "summary", "suits", "strengths", "weaknesses", "rotation", "mechanics", "ascend", "variants", "stages", "unverified"],
  stage: ["id", "name", "from", "to", "acts", "goal", "links", "passives", "gear", "steps", "wrong"],
};
/** Sockets a character has: a body armour's and a two handed weapon's six, four in each of the helmet, gloves, boots. */
const SOCKETS = 24;
/** The most gems linked to one skill: six of Path of Exile's, a skill and five supports of Path of Exile 2's. */
const LINKED = 6;

/** What is wrong with a guide, each in a line; empty when it can ship. */
export function faultsOf(b: Build, refs: GameRef, campaign: Campaign): string[] {
  const out: string[] = [];
  const say = (where: string, what: string) => out.push(`${b.id}: ${where}: ${what}`);
  const keys = (where: string, o: object, want: string[]) => {
    for (const k of want) if (!(k in o)) say(where, `no "${k}"`);
    for (const k of Object.keys(o)) if (!want.includes(k)) say(where, `"${k}" is not of the format`);
  };
  keys("guide", b, KEYS.build!);
  if (out.length) return out;
  if (b.format !== 1) say("format", "not 1");
  if (!b.id.startsWith(`${b.game}-`)) say("id", `does not start with "${b.game}-"`);
  if (!/^\d+\.\d+(\.\d+)?$/.test(b.patch)) say("patch", "not a version");
  if (!/^\d{4}-\d\d-\d\d$/.test(b.checked)) say("checked", "not a date");
  for (const s of b.stages) keys(s.id ?? "a stage", s, KEYS.stage!);
  if (out.length) return out;

  for (const [where, w] of textsOf(b)) {
    for (const lang of ["en", "zh-rCN"] as const) if (!w?.[lang]?.trim()) say(where, `no ${lang} text`);
    if (!w?.en || !w["zh-rCN"]) continue;
    if (/[\u4e00-\u9fff]/.test(w.en)) say(where, "Chinese in the English text");
    if (!/[\u4e00-\u9fff]/.test(w["zh-rCN"].replace(/\{[^}]*\}/g, "")) && !/^\{[^}]*\}$/.test(w["zh-rCN"])) say(where, "no Chinese in the Chinese text");
    if (/国服|國服/.test(w["zh-rCN"])) say(where, "腾讯服, never 国服");
    const named = (t: string) => namedIn(t).map((r) => `${r.kind}:${r.name}`).sort().join(", ");
    if (named(w.en) !== named(w["zh-rCN"])) say(where, `names ${named(w.en)} in English, ${named(w["zh-rCN"])} in Chinese`);
    if (/[{}]/.test(piecesOf(w.en).concat(piecesOf(w["zh-rCN"])).filter((p) => typeof p === "string").join(""))) say(where, "a name not closed");
  }
  const names = namesOf(b);
  const known: Record<RefKind | "stat", object> = { gem: refs.gems, passive: refs.passives, unique: refs.uniques, base: refs.bases, area: campaign.areas, stat: refs.stats };
  for (const [kind, list] of Object.entries(names)) for (const n of list) if (!(n in known[kind as RefKind])) say(kind, `${n} is not in the game's data (run scripts/leveling-builds.mjs)`);
  if (out.length) return out;

  for (const key of ["strengths", "weaknesses", "rotation", "mechanics", "ascend", "stages"] as const) if (!b[key].length) say(key, "empty");
  for (const a of b.ascend) for (const n of a.names) if (refs.passives[n]!.kind !== "ascendancy") say("ascend", `${n} is not of the ascendancy`);
  const acts = campaign.acts.map((a) => a.act).filter((a) => !a.startsWith("I"));
  const covered = b.stages.flatMap((s) => s.acts);
  if (acts.some((a) => !covered.includes(a))) say("stages", `no stage of act ${acts.filter((a) => !covered.includes(a)).join(", ")}`);
  if (b.stages.filter((s) => !s.acts.length).length < 2) say("stages", "early and later maps are two stages");
  if (new Set(b.stages.map((s) => s.id)).size !== b.stages.length) say("stages", "an id twice");
  if (b.stages[0]!.from !== 1) say("stages", "the first does not start at level 1");
  let lastAct = -1;
  b.stages.forEach((s, i) => {
    if (s.from >= s.to) say(s.id, "ends before it starts");
    const before = b.stages[i - 1];
    if (before && s.from !== before.to) say(s.id, `starts at level ${s.from}, the one before ends at ${before.to}`);
    if (before && !before.acts.length && s.acts.length) say(s.id, "an act after maps");
    for (const a of s.acts) {
      if (!acts.includes(a)) say(s.id, `no act ${a}`);
      if (acts.indexOf(a) < lastAct) say(s.id, `act ${a} after a later one`);
      lastAct = Math.max(lastAct, acts.indexOf(a));
    }
    if (new Set(s.steps.map((x) => x.id)).size !== s.steps.length) say(s.id, "a step's id twice");
    for (const v of VARIANTS) {
      const links = shownIn(s.links, v);
      for (const part of ["links", "passives", "gear", "steps", "wrong"] as const) if (!shownIn(s[part] as Only[], v).length) say(s.id, `${part}: none in the variant ${v}`);
      for (const l of links) {
        const [first, ...rest] = l.gems.map((g) => refs.gems[g]!);
        if (!first) {
          say(s.id, "a link with no gem");
          continue;
        }
        const label = l.gems.join(" - ");
        if (l.gems.length > LINKED) say(s.id, `${label}: more than ${LINKED} gems`);
        if (new Set(l.gems).size !== l.gems.length) say(s.id, `${label}: a gem twice`);
        if (b.game === "poe2") {
          if (first.support || rest.some((g) => !g.support)) say(s.id, `${label}: a skill, then its supports`);
        } else if ([first, ...rest].filter((g) => !g.support).length === 0) say(s.id, `${label}: no skill`);
        for (const g of l.gems) {
          const ref = refs.gems[g]!;
          if (ref.level > s.to) say(s.id, `${g} asks for level ${ref.level}, the stage ends at ${s.to}`);
          // with currency a gem is bought; at a league's start it is a quest's or a vendor's
          if (b.game !== "poe1" || v === "rich" || !s.acts.length) continue;
          const act = gemAct(campaign, ref.id, b.class);
          if (act === null) say(s.id, `${g}: no quest gives it to a ${b.class} and no vendor sells it`);
          else if (acts.indexOf(act) > lastAct) say(s.id, `${g} is first had in act ${act}, after the stage`);
        }
      }
      if (b.game === "poe1") {
        const gems = links.filter((l) => !l.optional).reduce((n, l) => n + l.gems.length, 0);
        if (gems > SOCKETS) say(s.id, `${v}: ${gems} gems, a character has ${SOCKETS} sockets`);
        if (links.filter((l) => l.gems.length > 4).length > 2) say(s.id, `${v}: more than two links of five or six`);
      }
      for (const g of shownIn(s.gear, v)) {
        if (g.search && (g.search.atLeast < 1 || g.search.atLeast > g.search.stats.length)) say(s.id, `a search of at least ${g.search.atLeast} of ${g.search.stats.length} stats`);
        for (const u of g.uniques ?? []) if (refs.uniques[u]!.level > s.to) say(s.id, `${u} is worn at level ${refs.uniques[u]!.level}, the stage ends at ${s.to}`);
        for (const u of g.bases ?? []) if (refs.bases[u]!.level > s.to) say(s.id, `${u} is worn at level ${refs.bases[u]!.level}, the stage ends at ${s.to}`);
      }
    }
  });
  return out;
}
