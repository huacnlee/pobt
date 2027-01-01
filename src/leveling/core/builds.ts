// The build guides (guides/<game>/<name>.json, described in guides/README.md): one build from its first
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
  /** How it is used, and why these supports. */
  why?: Words;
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

/** Where an item is worn, as the equipment sheet lays them out. */
export const SLOTS = ["weapon", "helmet", "offhand", "amulet", "body", "ring", "gloves", "belt", "boots", "flask", "charm", "jewel"] as const;
export type Slot = (typeof SLOTS)[number];
/** A plain base of each place: its picture stands for the place where a guide names no item of its own. */
export const SLOT_BASES: Record<"poe1" | "poe2", Partial<Record<Slot, string>>> = {
  poe1: { helmet: "Leather Cap", body: "Shabby Jerkin", gloves: "Rawhide Gloves", boots: "Rawhide Boots", belt: "Leather Belt", amulet: "Jade Amulet", ring: "Topaz Ring", offhand: "Serrated Arrow Quiver", flask: "Quicksilver Flask" },
  poe2: { helmet: "Shabby Hood", body: "Leather Vest", gloves: "Suede Bracers", boots: "Rawhide Boots", belt: "Rawhide Belt", amulet: "Jade Amulet", ring: "Topaz Ring", offhand: "Broadhead Quiver", charm: "Thawing Charm" },
};

export interface Gear extends Only {
  /** The places it is for: more than one when they want the same. */
  at: Slot[];
  slot: Words;
  want: Words;
  /** What makes it worth getting; a stage lists its gear in the order to get it. */
  why?: Words;
  /** Path of Exile 2's weapon set it is for; none: both. */
  set?: 1 | 2;
  /** Uniques to look for, by name. */
  uniques?: string[];
  /** Bases to look for, by name. */
  bases?: string[];
  /** What to do until it is had. A unique says it, unless the guide's author does not. */
  instead?: Words;
  /** When to change it. */
  when?: Words;
  search?: GearSearch;
}

/** What a character has by a stage's end, where a source says so: never estimated. */
export interface Targets {
  /** In percent, after the campaign's penalty. */
  resist?: { fire?: number; cold?: number; lightning?: number; chaos?: number };
  life?: number;
  energyShield?: number;
  /** Chance to suppress spell damage, in percent. */
  suppress?: number;
  /** Mana not reserved. */
  mana?: number;
  /** Mana not reserved, in uses of the main skill: at least this many times what one costs. */
  manaUses?: number;
  /** Accuracy rating above maximum life. */
  accuracyOverLife?: true;
  /** `stat`: Path of Building's; `pob`: the version that gave it. */
  dps?: { value: number; stat: string; pob: string };
  /** Where the numbers come from. */
  source: Words;
}

export interface PassiveGoal extends Only {
  names: string[];
  why: Words;
  /** Path of Exile 2's weapon set they hold in alone; none: both. */
  set?: 1 | 2;
  /** Got by anointing the amulet: no way is taken to it. */
  anoint?: true;
  /** Taken before and refunded here, with the passives that only led to them. */
  drop?: string[];
  /** Path of Exile's masteries, a point each: the notable `of` whose group it is, the effect's `stat` as the tree words it
   * (its lines joined by " / "), and it in the guide's words. */
  masteries?: { of: string; stat: string; text: Words }[];
}

/** A character as its author shared it, by Path of Building: an example, not what the stage asks for. */
export interface Sample {
  /** Of the guide's credits. */
  by: string;
  link: string;
  level: number;
  life: number;
  dps: { value: number; stat: string; pob: string };
  note: Words;
}

/** Whose guide this one is made from. */
export interface Credit {
  author: string;
  title: string;
  link: string;
  /** What is from it. */
  note?: Words;
  /** When the source says it was last updated ("2026-12-22"); none: it does not say. */
  updated?: string;
}

export interface Step extends Only {
  /** Its own in the stage: what the player ticked is kept by it. */
  id: string;
  text: Words;
}

/** The skills that do the damage: `clear` for packs, `boss` for a boss where it is another. One that leads no link of the
 * stage takes the place of its first link's skill, in the same sockets (`mainGems`). */
export interface MainSkill extends Only {
  clear: string;
  boss?: string;
}

/** The passives a character has by a stage's end as the guide's author took them, every one by its id in the tree: those
 * the stage before had, then the stage's own in the order the author takes them. Not the class's start, nor the ascendancy's. The guide's way, what it refunds and its points are what differs from one stage to
 * the next. A list alone: `nodes` with none of the rest (the build-guide skill's tree-of.mjs makes it of the author's files). */
export type StageTree = number[] | FullTree;
/** `StageTree` with what its author says besides the passives. */
export interface FullTree {
  /** Those of both weapon sets. */
  nodes: number[];
  /** Path of Exile 2: those each weapon set has alone. */
  sets?: [number[], number[]];
  /** Path of Exile 2: the attribute chosen in passives that give any. */
  attributes?: Partial<Record<"str" | "dex" | "int", number[]>>;
  /** Of `nodes` and `sets`, those a jewel or an item gives with no way to them. */
  apart?: number[];
  /** The author does not say in which order this stage's are taken: they show with no numbers. */
  unordered?: true;
  /** Said with the stage's points: where they go, when the tree does not show it (a cluster jewel's passives). */
  note?: Words;
}
export const treeOf = (t: StageTree): FullTree => (Array.isArray(t) ? { nodes: t } : t);
/** What each weapon set has alone, where none is said. */
const NO_SETS: [number[], number[]] = [[], []];
/** From here on the ids are of the passives cluster jewels add, which the game's tree does not have. */
export const CLUSTER = 65536;

export interface Stage {
  id: string;
  name: Words;
  /** The character's level as the stage starts and as it ends. */
  from: number;
  to: number;
  /** When to change over to it, of a stage its author gives no levels for: said in place of them, and `from` and `to` then
   * only keep the stages in order. */
  when?: Words;
  /** The acts it covers; none: maps. */
  acts: string[];
  goal: Words;
  links: LinkGroup[];
  /** One for each variant at most; none where it cannot be told. */
  main?: MainSkill[];
  passives: PassiveGoal[];
  /** Of every stage or none; a guide without them has a way of POBT's own, which `notesOf` says. */
  tree?: StageTree;
  /** In the order to get it, unless `gearUnordered`: the author gives none. */
  gear: Gear[];
  gearUnordered?: true;
  steps: Step[];
  /** What makes the character much stronger in this stage. */
  spike: Words;
  /** What to have before going on: before which door or boss, and the list; as much as the author says. */
  ready?: { before?: Words; have: ({ text: Words } & Only)[] };
  targets?: Targets;
  sample?: Sample;
  /** What commonly goes wrong, and what to do about it; `kills`: what characters die of. */
  wrong?: { problem: Words; fix: Words; only?: Variant; kills?: true }[];
}

export interface Build {
  format: 1;
  /** Its file: `poe1-juggernaut-boneshatter` is guides/poe1/juggernaut-boneshatter.json. */
  id: string;
  game: "poe1" | "poe2";
  /** The game version it was checked for, and when. */
  patch: string;
  checked: string;
  /** Whose guides it is made from, the first the one it follows most. */
  credits: Credit[];
  /** The guide its author sends the reader to after this one. */
  next?: Pick<Credit, "author" | "title" | "link">;
  class: string;
  ascendancy: string;
  /** The gem whose picture stands for the build. */
  icon: string;
  name: Words;
  /** The build in one line. */
  promise: Words;
  summary: Words;
  suits: Words;
  /** At a glance: how hard it is to play, what it costs, when it comes together. */
  facts: { difficulty: Words; cost: Words; online: Words };
  /** The same on its card, in a word each; `later`: cheap through the campaign and dear to finish; `keys`: the buttons pressed to clear and against a boss. */
  tags: { difficulty: "easy" | "medium" | "hard"; cost: "low" | "medium" | "high" | "later"; keys: number };
  /** Why this and not another: each choice, and its reason. */
  why: { what: Words; because: Words }[];
  strengths: Words[];
  weaknesses: Words[];
  /** The buttons pressed, by what they are pressed for. */
  rotation: { when: Words; gems: string[]; how: Words }[];
  /** How the skills work together: what a veteran forgets. */
  mechanics: Words[];
  /** `stage`: the one by whose end they are taken; `drop`: what is refunded for them. */
  ascend: { names: string[]; when: Words; why: Words; stage: string; drop?: string[] }[];
  /** What each is for this build; `rich` only where the author gives one. */
  variants: { start: Words; rich?: Words };
  /** The two variants side by side. */
  compare?: ({ what: Words } & Record<Variant, Words>)[];
  /** What to get first, in order. */
  first: ({ text: Words } & Only)[];
  stages: Stage[];
  /** What could not be checked, said to the reader. */
  unverified: Words[];
  /** For who keeps the guide, in English, not shown: each fact and choice that is ours and no source's. */
  ours?: string[];
}

/** Each game's version now (data/now.json): the one place to change when a league or a patch comes. */
export type Now = Record<Build["game"], { patch: string }>;

/** The game's version now, when the guide was checked for an earlier one; null when it is up to date. */
export function behind(b: Pick<Build, "game" | "patch">, now: Now): string | null {
  const [was, is] = [b.patch, now[b.game].patch].map((p) => p.split(".").map(Number)) as [number[], number[]];
  for (let i = 0; i < Math.max(was.length, is.length); i++) if ((was[i] ?? 0) !== (is[i] ?? 0)) return (was[i] ?? 0) < (is[i] ?? 0) ? now[b.game].patch : null;
  return null;
}

// ---- what the game's data says

export interface GemRef {
  /** Its base item's id in the game's data: its picture's. */
  id: string;
  /** Path of Exile: its id in the campaign's offers; none: no quest or vendor has it. */
  offered?: string;
  /** Path of Exile: another form of a gem, had in the Labyrinth. */
  transfigured?: true;
  color: "str" | "dex" | "int" | "white";
  support: boolean;
  /** The character's level its first level asks for; Path of Exile 2's: that of a skill gem of its tier. */
  level: number;
  /** Path of Exile 2: the level of the uncut gem that makes it (its tier); 0: an ascendancy passive gives it, or an item. */
  tier?: number;
  /** Path of Exile 2: given by the weapon or shield held, or by a unique. */
  worn?: true;
  /** Path of Exile 2: other skills go in its sockets with its supports. */
  meta?: true;
  /** Path of Exile 2: made of an uncut Spirit gem. */
  spirit?: boolean;
  /** The character's level each of its levels asks for, from its first. */
  levels: number[];
  /** What its skill does, as Path of Building words it. */
  text: string;
}

export interface PassiveRef {
  kind: "notable" | "keystone" | "ascendancy";
  icon: string;
  /** Its id in the tree. */
  node: number;
  stats: string[];
}

/** A guide's way through the passive tree, stage by stage: its author's (`Stage.tree`), else the shortest to what it names. */
export interface Route {
  start: number;
  /** Where each passive taken is, by id. */
  places: Record<string, [number, number]>;
  edges: [number, number][];
  /** Passives beside the way that are not taken: x, y, and 1 for a notable or a keystone. */
  around: [number, number, 0 | 1][];
  /** What each stage adds, in order. */
  taken: Record<Variant, Record<string, number[]>>;
  /** What each stage refunds, before it adds; stages that refund nothing are not in it. */
  refunded: Record<Variant, Record<string, number[]>>;
  /** The mastery effects a character has by each stage's end: the mastery's id and the effect's. */
  masteries: Record<Variant, Record<string, [number, number][]>>;
  /** The ascendancy passives a character has by each stage's end. */
  ascended: Record<string, number[]>;
  /** The passives of each weapon set alone that a character has by each stage's end, where there are any. */
  sets?: Record<Variant, Record<string, [number[], number[]]>>;
  /** The passives of cluster jewels a character has by each stage's end, where the author's tree has any. */
  clusters?: Record<string, number[]>;
  /** The passives on the way that the guide does not name, by id; `name`: of a notable. */
  way: Record<string, { name?: string; stats: string[] }>;
}

export interface GameRef {
  /** The Path of Building it was read from, and its passive tree's version. */
  pob: string;
  tree: string;
  gems: Record<string, GemRef>;
  passives: Record<string, PassiveRef>;
  /** By name: the base, the level it is worn at, and its stats as it drops now. */
  uniques: Record<string, { base: string; level: number; at: Slot; mods: string[]; sockets?: number }>;
  /** `sockets`, of a unique too: those of a ring, an amulet or a belt, where others have none. */
  bases: Record<string, { level: number; at: Slot; sockets?: number }>;
  /** The trade site's id of each stat searched, by `type|text`. */
  stats: Record<string, string>;
  /** Path of Exile 2: the game's own id of each passive on the guides' ways, for its build planner. */
  keys?: Record<string, string>;
  /** By ascendancy: Path of Building's numbers of its class and of it, and its id. */
  classes: Record<string, { class: number; ascendancy: number; id: string }>;
  /** By guide. */
  routes: Record<string, Route>;
}

/** What a word of the game means, for who does not know it (guides/terms.json). */
export interface Term {
  name: Words;
  text: Words;
}
export type Terms = Record<string, Term>;

/** What each gem does in plain words (guides/gem-notes), by game and name. */
export type GemNotes = Record<"poe1" | "poe2", Record<string, Words>>;

export type Refs = Record<"poe1" | "poe2", GameRef>;

// ---- its texts

export const REF_KINDS = ["gem", "passive", "unique", "base", "area", "term"] as const;
export type RefKind = (typeof REF_KINDS)[number];
export interface NamedRef {
  kind: RefKind;
  /** Its English name; an area's id; a term's key. */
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

/** The variants a guide has: a league's start alone where its author gives no other. */
export const variantsOf = (b: Build): Variant[] => (b.variants.rich ? VARIANTS : ["start"]);

/** `variant` where the guide has it, else the one it has. */
export const variantIn = (b: Build, variant: Variant): Variant => (b.variants.rich ? variant : "start");

/** What is shown of `list` in `variant`. */
export const shownIn = <T extends Only>(list: T[], variant: Variant): T[] => list.filter((x) => !x.only || x.only === variant);

/** Every text of a guide, with where it is. */
export function textsOf(b: Build): [string, Words][] {
  const list = (where: string, words: Words[]): [string, Words][] => words.map((w, i) => [`${where}[${i}]`, w]);
  return [
    ["name", b.name],
    ["promise", b.promise],
    ["summary", b.summary],
    ["suits", b.suits],
    ["facts.difficulty", b.facts.difficulty],
    ["facts.cost", b.facts.cost],
    ["facts.online", b.facts.online],
    ...list("why", b.why.flatMap((w) => [w.what, w.because])),
    ...list("compare", (b.compare ?? []).flatMap((c) => [c.what, c.start, c.rich])),
    ...list("first", b.first.map((f) => f.text)),
    ...list("strengths", b.strengths),
    ...list("weaknesses", b.weaknesses),
    ...list("mechanics", b.mechanics),
    ...list("unverified", b.unverified),
    ...list("rotation", b.rotation.flatMap((r) => [r.when, r.how])),
    ...list("ascend", b.ascend.flatMap((a) => [a.when, a.why])),
    ...list("credits", b.credits.flatMap((c) => (c.note ? [c.note] : []))),
    ["variants.start", b.variants.start],
    ...(b.variants.rich ? [["variants.rich", b.variants.rich] as [string, Words]] : []),
    ...b.stages.flatMap((s): [string, Words][] => [
      [`${s.id}.name`, s.name],
      ...(s.when ? [[`${s.id}.when`, s.when] as [string, Words]] : []),
      [`${s.id}.goal`, s.goal],
      ...list(`${s.id}.links`, s.links.flatMap((l) => [l.role, ...(l.why ? [l.why] : [])])),
      ...list(`${s.id}.passives`, s.passives.flatMap((p) => [p.why, ...(p.masteries ?? []).map((m) => m.text)])),
      ...list(`${s.id}.gear`, s.gear.flatMap((g) => [g.slot, g.want, ...(g.why ? [g.why] : []), ...(g.instead ? [g.instead] : []), ...(g.when ? [g.when] : [])])),
      ...list(`${s.id}.steps`, s.steps.map((x) => x.text)),
      [`${s.id}.spike`, s.spike],
      ...(s.ready?.before ? [[`${s.id}.ready`, s.ready.before] as [string, Words]] : []),
      ...list(`${s.id}.ready`, (s.ready?.have ?? []).map((h) => h.text)),
      ...(s.tree && treeOf(s.tree).note ? [[`${s.id}.tree`, treeOf(s.tree).note] as [string, Words]] : []),
      ...(s.targets ? [[`${s.id}.targets`, s.targets.source] as [string, Words]] : []),
      ...(s.sample ? [[`${s.id}.sample`, s.sample.note] as [string, Words]] : []),
      ...list(`${s.id}.wrong`, (s.wrong ?? []).flatMap((w) => [w.problem, w.fix])),
    ]),
  ];
}

/** Everything a guide names, by kind, each once (scripts/leveling-builds.mjs looks them up). */
export function namesOf(b: Build): Record<RefKind | "stat", string[]> {
  const out: Record<RefKind | "stat", Set<string>> = { gem: new Set([b.icon]), passive: new Set(), unique: new Set(), base: new Set(), area: new Set(), term: new Set(), stat: new Set() };
  for (const [, w] of textsOf(b)) for (const t of [w.en, w["zh-rCN"]]) for (const r of namedIn(t)) out[r.kind]?.add(r.name);
  for (const r of b.rotation) for (const g of r.gems) out.gem.add(g);
  for (const a of b.ascend) for (const n of [...a.names, ...(a.drop ?? [])]) out.passive.add(n);
  for (const s of b.stages) {
    for (const m of s.main ?? []) for (const g of [m.clear, m.boss ?? m.clear]) out.gem.add(g);
    for (const l of s.links) for (const g of l.gems) out.gem.add(g);
    for (const p of s.passives) for (const n of [...p.names, ...(p.drop ?? []), ...(p.masteries ?? []).map((m) => m.of)]) out.passive.add(n);
    for (const g of s.gear) {
      for (const n of g.uniques ?? []) out.unique.add(n);
      for (const n of g.bases ?? []) out.base.add(n);
      for (const n of g.search?.stats ?? []) out.stat.add(n);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()])) as Record<RefKind | "stat", string[]>;
}

// ---- where a gem is had

/** Path of Exile 1: how class `cls` first gets the gem offered as `id` (GemRef's `offered`): the quest that gives it, and the first that has it sold; not
 * Tencent's own offers unless `tencent`. */
export function gemOffers(campaign: Campaign, id: string | undefined, cls: string, tencent: boolean): { given?: Offer; sold?: Offer } {
  const acts = campaign.acts.map((a) => a.act);
  const own = ((id && campaign.gems?.[id]) || [])
    .filter((o) => (!o.classes.length || o.classes.includes(cls)) && (tencent || !o.tencent))
    .sort((a, b) => acts.indexOf(campaign.quests![a.quest]!.act) - acts.indexOf(campaign.quests![b.quest]!.act));
  return { given: own.find((o) => !o.sold), sold: own.find((o) => o.sold) };
}

/** The first act class `cls` can have the gem offered as `id` in; null when no quest gives it and no vendor sells it. */
export function gemAct(campaign: Campaign, id: string | undefined, cls: string): string | null {
  const { given, sold } = gemOffers(campaign, id, cls, false);
  const acts = [given, sold].filter((o) => !!o).map((o) => campaign.acts.findIndex((a) => a.act === campaign.quests![o.quest]!.act));
  return acts.length ? campaign.acts[Math.min(...acts)]!.act : null;
}

/** Whether a stage's levels are said beside its name: not when the name says them, nor when its author gives none. */
export const saysLevels = (s: Stage) => !s.when && !/\blevels?\b/i.test(s.name.en);

// ---- where the player is in it

/** The stage a character is at: that of the act they are in (its last whose level they reached, of an act in several), or
 * by their level past the campaign or with no act known. No level tells a stage with a `when`. */
export function stageAt(b: Build, level: number | null, act: string | undefined): Stage {
  const inAct = act ? b.stages.filter((s) => s.acts.includes(act)) : [];
  const list = inAct.length ? inAct : b.stages.filter((s) => !s.when);
  return list.filter((s) => s.from <= (level ?? 1)).at(-1) ?? list[0]!;
}

/** The steps of a stage that name area `id`. */
export const stepsIn = (s: Stage, variant: Variant, id: string): Step[] =>
  shownIn(s.steps, variant).filter((x) => namedIn(x.text.en).some((r) => r.kind === "area" && r.name === id));

// ---- what is bought

/** A gem's name as an item: Path of Exile writes "Support" after a support's; "Barrage Support" has it in its own. */
export const gemItem = (game: Build["game"], name: string, support: boolean) => (game === "poe1" && support && !name.endsWith(" Support") ? `${name} Support` : name);
/** The trade site's search of a gem. */
export const gemSearch = (game: Build["game"], name: string, ref: GemRef) => ({ type: gemItem(game, name, ref.support) });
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

/** Whether the guide says which passives to take at all: its author may not. */
export const saysPassives = (b: Build): boolean => b.stages.some((s) => s.tree || s.passives.length);

// ---- its faults

const KEYS: Record<string, string[]> = {
  build: ["format", "id", "game", "patch", "checked", "credits", "class", "ascendancy", "icon", "name", "promise", "summary", "suits", "facts", "tags", "why", "strengths", "weaknesses", "rotation", "mechanics", "ascend", "variants", "first", "stages", "unverified"],
  stage: ["id", "name", "from", "to", "acts", "goal", "links", "passives", "gear", "steps", "spike"],
};
/** The keys that may be left out. */
const MAY = ["targets", "sample", "main", "ours", "compare", "tree", "ready", "wrong", "gearUnordered", "next", "when"];
/** Sockets a character has: a body armour's and a two handed weapon's six, four in each of the helmet, gloves, boots; a
 * ring's and other pieces' that have some come on top (`socketsIn`). */
const SOCKETS = 24;
/** How many a character has in stage `s`, wearing what was last asked for in each place. */
function socketsIn(b: Build, refs: GameRef, s: Stage, v: Variant): number {
  const worn = new Map<Slot, Gear[]>();
  for (const x of b.stages.slice(0, b.stages.indexOf(s) + 1)) {
    const now = shownIn(x.gear, v);
    for (const at of SLOTS) if (now.some((g) => g.at.includes(at))) worn.set(at, now.filter((g) => g.at.includes(at)));
  }
  let out = SOCKETS;
  for (const [at, list] of worn) {
    const own = list.flatMap((g) => [...(g.uniques ?? []).map((n) => refs.uniques[n]!), ...(g.bases ?? []).flatMap((n) => (at === "ring" ? [refs.bases[n]!, refs.bases[n]!] : [refs.bases[n]!]))]).filter((x) => x.at === at);
    out += own.map((x) => x.sockets ?? 0).sort((a, z) => z - a).slice(0, at === "ring" ? 2 : 1).reduce((n, x) => n + x, 0);
  }
  return out;
}
/** The passive points a campaign's quests give in all, on top of one a level. */
export const QUEST_POINTS = { poe1: 24, poe2: 24 };
/** The most points a character can spend in one weapon set alone; an ascendancy passive may turn more into them. */
const SET_POINTS = 24;
/** The most gems linked to one skill: six of Path of Exile's, a skill and five supports of Path of Exile 2's. */
const LINKED = 6;

/** The texts shown as they are, with no names in them. */
const PLAIN = /^(name|promise|[^.]+\.name)$/;

/** What is wrong with a guide, each in a line; empty when it can ship. */
export function faultsOf(b: Build, refs: GameRef, campaign: Campaign, terms: Terms): string[] {
  const out: string[] = [];
  const say = (where: string, what: string) => out.push(`${b.id}: ${where}: ${what}`);
  const keys = (where: string, o: object, want: string[]) => {
    for (const k of want) if (!(k in o)) say(where, `no "${k}"`);
    for (const k of Object.keys(o)) if (!want.includes(k) && !MAY.includes(k)) say(where, `"${k}" is not of the format`);
  };
  keys("guide", b, KEYS.build!);
  if (out.length) return out;
  if (b.format !== 1) say("format", "not 1");
  if (!["easy", "medium", "hard"].includes(b.tags.difficulty)) say("tags", "difficulty is easy, medium or hard");
  if (!["low", "medium", "high", "later"].includes(b.tags.cost)) say("tags", "cost is low, medium, high or later");
  if (!(b.tags.keys >= 1)) say("tags", "no number of keys");
  if (!b.id.startsWith(`${b.game}-`)) say("id", `does not start with "${b.game}-"`);
  if (!/^\d+\.\d+(\.\d+)?$/.test(b.patch)) say("patch", "not a version");
  if (!/^\d{4}-\d\d-\d\d$/.test(b.checked)) say("checked", "not a date");
  if (!b.credits.length) say("credits", "whose guides is it made from?");
  for (const c of b.credits) if (!c.author?.trim() || !c.title?.trim() || !/^https:\/\/\S+$/.test(c.link ?? "")) say("credits", `${c.author || "one"}: an author, a title and a link`);
  if (b.next && (!b.next.author?.trim() || !b.next.title?.trim() || !/^https:\/\/\S+$/.test(b.next.link ?? ""))) say("next", "an author, a title and a link");
  for (const c of b.credits) if (c.updated !== undefined && !/^\d{4}-\d\d-\d\d$/.test(c.updated)) say("credits", `${c.author}: "updated" is not a date`);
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
    if (PLAIN.test(where) && namedIn(w.en).length) say(where, "a title names nothing: it shows as plain words");
    if (/[{}]/.test(piecesOf(w.en).concat(piecesOf(w["zh-rCN"])).filter((p) => typeof p === "string").join(""))) say(where, "a name not closed");
  }
  const names = namesOf(b);
  const known: Record<RefKind | "stat", object> = { gem: refs.gems, passive: refs.passives, unique: refs.uniques, base: refs.bases, area: campaign.areas, term: terms, stat: refs.stats };
  for (const [kind, list] of Object.entries(names)) for (const n of list) if (!(n in known[kind as RefKind])) say(kind, `${n} is not in the game's data (run scripts/leveling-builds.mjs)`);
  if (out.length) return out;
  if (!refs.routes[b.id]) return [`${b.id}: no way through the tree (run scripts/leveling-builds.mjs)`];

  for (const s of b.stages) if (s.sample && !b.credits.some((c) => c.author === s.sample!.by)) say(s.id, `sample: ${s.sample.by} is not in the credits`);
  // a guide with its author's tree, or whose author gives no passives, has what the author says: no more is asked of it
  const theirs = b.stages.some((s) => s.tree) || !saysPassives(b);
  for (const key of theirs ? (["rotation", "ascend", "stages"] as const) : (["strengths", "weaknesses", "rotation", "mechanics", "ascend", "why", "stages"] as const)) if (!b[key].length) say(key, "empty");
  if (b.variants.rich && !b.compare?.length) say("compare", "empty");
  if (!b.variants.rich) {
    if (b.compare?.length) say("compare", 'no "rich" to compare with');
    for (const [where, list] of [["first", b.first], ...b.stages.map((s) => [s.id, [...s.links, ...(s.main ?? []), ...s.passives, ...s.gear, ...s.steps, ...(s.ready?.have ?? []), ...(s.wrong ?? [])]])] as [string, Only[]][]) if (list.some((x) => x.only)) say(where, '"only" in a guide of one variant');
  }
  const trees = b.stages.filter((s) => s.tree);
  if (trees.length && trees.length < b.stages.length) say("tree", `none of ${b.stages.filter((s) => !s.tree).map((s) => s.id).join(", ")}: every stage has its author's, or none has`);
  if (!theirs) for (const v of variantsOf(b)) if (!shownIn(b.first, v).length) say("first", `none in the variant ${v}`);
  for (const a of b.ascend) if (!b.stages.some((s) => s.id === a.stage)) say("ascend", `no stage ${a.stage}`);
  for (const a of b.ascend) for (const n of a.names) if (refs.passives[n]!.kind !== "ascendancy") say("ascend", `${n} is not of the ascendancy`);
  const acts = campaign.acts.map((a) => a.act).filter((a) => !a.startsWith("I"));
  const covered = b.stages.flatMap((s) => s.acts);
  if (acts.some((a) => !covered.includes(a))) say("stages", `no stage of act ${acts.filter((a) => !covered.includes(a)).join(", ")}`);
  if (!theirs && !b.stages.some((s) => !s.acts.length)) say("stages", "none for maps");
  if (new Set(b.stages.map((s) => s.id)).size !== b.stages.length) say("stages", "an id twice");
  if (b.stages[0]!.from !== 1) say("stages", "the first does not start at level 1");
  if (b.stages.some((s, i) => (s.when && (!i || s.acts.length)) || (!s.when && b.stages[i - 1]?.when))) say("stages", "one with a \"when\" is of maps, after all that have levels");
  for (const [id, had] of Object.entries(refs.routes[b.id]!.ascended)) if (had.length > 8) say(id, `${had.length} ascendancy passives, a character has 8 points`);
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
    const route = refs.routes[b.id]!;
    if (s.tree) {
      const { nodes, sets } = treeOf(s.tree);
      const had = new Set<number>();
      for (const x of b.stages.slice(0, i + 1)) {
        for (const id of route.refunded.start[x.id] ?? []) had.delete(id);
        for (const id of route.taken.start[x.id]!) had.add(id);
      }
      const same = (a: Iterable<number>, z: Iterable<number>) => [...a].sort().join() === [...z].sort().join();
      const spent = (route.masteries.start[s.id] ?? []).map((m) => m[0]);
      if (!same([...had, ...spent], nodes.filter((id) => id < CLUSTER && !route.clusters?.[s.id]?.includes(id))) || !(route.sets?.start[s.id] ?? NO_SETS).every((x, n) => same(x, sets?.[n] ?? []))) say(s.id, "another tree than builds-ref.json was made of (run scripts/leveling-builds.mjs)");
    }
    for (const v of variantsOf(b)) {
      const links = shownIn(s.links, v);
      const main = shownIn(s.main ?? [], v);
      if (main.length > 1) say(s.id, `${v}: more than one main skill`);
      for (const n of main.flatMap((m) => [m.clear, m.boss ?? m.clear])) {
        if (refs.gems[n]!.support) say(s.id, `${n} is the main skill and a support`);
        else if (refs.gems[n]!.level > s.to) say(s.id, `${n} asks for level ${refs.gems[n]!.level}, the stage ends at ${s.to}`);
      }
      if (links.length && main.length && !main.some((m) => [m.clear, m.boss].includes(links[0]!.gems[0]) || links.some((l) => l.gems[0] === m.clear))) say(s.id, `${v}: neither main skill leads a link`);
      if (!theirs && !shownIn(s.ready?.have ?? [], v).length) say(s.id, `ready: none in the variant ${v}`);
      const turned = b.ascend.filter((a) => b.stages.findIndex((x) => x.id === a.stage) <= i).flatMap((a) => a.names.flatMap((n) => refs.passives[n]!.stats));
      const most = SET_POINTS + turned.reduce((n, l) => n + Number(/^(\d+) Passive Skill Points become Weapon Set Skill Points$/.exec(l)?.[1] ?? 0), 0);
      const points = b.stages.slice(0, i + 1).reduce((n, x) => n + route.taken[v][x.id]!.length - (route.refunded[v][x.id]?.length ?? 0), route.masteries[v][s.id]?.length ?? 0) + Math.max(0, ...(route.sets?.[v][s.id] ?? NO_SETS).map((x) => x.length)) + (route.clusters?.[s.id]?.length ?? 0);
      for (const [n, x] of (route.sets?.[v][s.id] ?? NO_SETS).entries()) if (x.length > most) say(s.id, `${v}: ${x.length} passives of weapon set ${n + 1}, a character has ${most} points for each`);
      // some passives of the ascendancies give a point
      const given = route.ascended[s.id]!.flatMap((id) => route.way[id]?.stats ?? Object.values(refs.passives).find((p) => p.node === id)?.stats ?? []).reduce((n, l) => n + Number(/^Grants (\d+) Passive Skill Points?$/.exec(l)?.[1] ?? 0), 0);
      const all = s.to - 1 + QUEST_POINTS[b.game] + given;
      if (points > all) say(s.id, `${v}: ${points} passives to there, a character of level ${s.to} has ${all} points`);
      for (const part of theirs ? (["links"] as const) : (["links", "passives", "gear", "steps", "wrong"] as const)) if (!shownIn((s[part] ?? []) as Only[], v).length) say(s.id, `${part}: none in the variant ${v}`);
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
          if (first.support || (!first.meta && rest.some((g) => !g.support))) say(s.id, `${label}: a skill, then its supports`);
        } else if ([first, ...rest].filter((g) => !g.support).length === 0) say(s.id, `${label}: no skill`);
        for (const g of l.gems) {
          const ref = refs.gems[g]!;
          if (ref.level > s.to) say(s.id, `${g} asks for level ${ref.level}, the stage ends at ${s.to}`);
        }
      }
      if (b.game === "poe1") {
        const gems = links.filter((l) => !l.optional).reduce((n, l) => n + l.gems.length, 0);
        const sockets = socketsIn(b, refs, s, v);
        if (gems > sockets) say(s.id, `${v}: ${gems} gems, a character has ${sockets} sockets`);
        if (links.filter((l) => l.gems.length > 4).length > 2) say(s.id, `${v}: more than two links of five or six`);
      }
      for (const g of shownIn(s.gear, v)) {
        if (!g.at?.length || g.at.some((x) => !SLOTS.includes(x))) say(s.id, `${g.slot.en}: "at" is not a place of the equipment`);
        if (!theirs && g.uniques?.length && !g.instead) say(s.id, `${g.uniques.join(", ")}: no "instead" for who does not have it`);
        if (g.search && (g.search.atLeast < 1 || g.search.atLeast > g.search.stats.length)) say(s.id, `a search of at least ${g.search.atLeast} of ${g.search.stats.length} stats`);
        for (const u of g.uniques ?? []) if (refs.uniques[u]!.level > s.to) say(s.id, `${u} is worn at level ${refs.uniques[u]!.level}, the stage ends at ${s.to}`);
        for (const u of g.bases ?? []) if (refs.bases[u]!.level > s.to) say(s.id, `${u} is worn at level ${refs.bases[u]!.level}, the stage ends at ${s.to}`);
      }
    }
  });
  return out;
}

/** Path of Exile's gems a stage has before a quest gives them or a vendor sells them: bought from other players, or dropped. */
function earlyGems(b: Build, refs: GameRef, campaign: Campaign): string[] {
  const acts = campaign.acts.map((a) => a.act);
  let last = -1;
  return b.stages.filter((s) => s.acts.length).flatMap((s) => {
    last = Math.max(last, ...s.acts.map((a) => acts.indexOf(a)));
    return [...new Set(shownIn(s.links, "start").flatMap((l) => l.gems))].flatMap((g) => {
      const act = refs.gems[g] ? gemAct(campaign, refs.gems[g]!.offered, b.class) : "1";
      if (act === null) return [`${b.id}: ${s.id}: ${g}: no quest gives it to a ${b.class} and no vendor sells it`];
      return acts.indexOf(act) > last ? [`${b.id}: ${s.id}: ${g} is first had in act ${act}, after the stage`] : [];
    });
  });
}

/** What the reader of the checks should know that keeps no guide from shipping: where it is not its author's. */
export function notesOf(b: Build, refs: GameRef, campaign: Campaign): string[] {
  const early = b.game === "poe1" ? earlyGems(b, refs, campaign) : [];
  if (!saysPassives(b)) return [`${b.id}: no passives: the page sends the reader to its author's`, ...early];
  if (!b.stages.some((s) => s.tree)) return [`${b.id}: the way through the passive tree is not the author's: no "tree"`, ...early];
  const route = refs.routes[b.id];
  if (!route) return early;
  const named = new Set(b.stages.flatMap((s) => s.passives.flatMap((p) => p.names)));
  return [...early, ...b.stages.flatMap((s) => {
    const taken = new Set([...route.taken.start[s.id]!, ...(route.sets?.start[s.id] ?? NO_SETS).flat()]);
    const passed = [...taken].flatMap((id) => route.way[id]?.name ?? []).filter((n) => !named.has(n));
    const said = s.passives.flatMap((p) => p.drop ?? []);
    const gone = (route.refunded.start[s.id] ?? []).flatMap((id) => route.way[id]?.name ?? Object.entries(refs.passives).find(([, p]) => p.node === id)?.[0] ?? []).filter((n) => !said.includes(n));
    const clusters = route.clusters?.[s.id]?.length;
    return [...(clusters ? [`${b.id}: ${s.id}: ${clusters} passives of cluster jewels, which the tree does not show`] : []), ...(passed.length ? [`${b.id}: ${s.id}: taken and not named in "passives": ${passed.join(", ")}`] : []), ...(gone.length ? [`${b.id}: ${s.id}: refunded and not named in "drop": ${gone.join(", ")}`] : [])];
  })];
}
