// A Path of Exile 2 guide as files of the game's own build planner (`.build`, JSON), made from the guide itself: the
// whole guide in one file, each thing shown at the levels of its chapters (`level_interval`), or a file for each chapter.
// The app writes them into the game's folder (ext/pobt-native/src/planner_files.rs), the website serves them. Path of
// Building's own exporter is not used: it knows no levels and no words of a guide's. No NSH in it.
import { type Build, type GameRef, type Gear, type LinkGroup, shownIn, type Slot, type Stage, treeOf, type Variant, type Words } from "./builds";
import { authorsOf, setsOf, takenBy } from "./guide-page";

/** Where the game reads its builds, in the player's Documents. */
export const PLANNER_FOLDER = "My Games\\Path of Exile 2\\BuildPlanner";

/** What the files are written with: the language, and a text and an item's name in it. */
export interface PlannerWords {
  lang: "en" | "zh-rCN";
  /** A guide's text with the names in it as plain words. */
  plain: (w: Words) => string;
  item: (name: string, unique: boolean) => string;
  passive: (name: string) => string;
}

export interface PlannerFile {
  /** The file's name, in the reader's language. */
  file: string;
  text: string;
}

const GUIDES = { en: "https://huacnlee.github.io/pobt/guides/", "zh-rCN": "https://huacnlee.github.io/pobt/zh-CN/guides/" };
const SAY = {
  en: { rich: " (currency)", set: (n: number) => `Weapon set ${n}. `, optional: "Optional. ", when: "Change: ", instead: "Without it: ", anoint: "Anoint: ", str: "Choose Strength.", dex: "Choose Dexterity.", int: "Choose Intelligence.", given: (n: string) => `Given by your ascendancy passive ${n}: there is no gem of it to find. `, worn: "Given by an item you hold or wear: there is no gem of it to find. ", ascendancy: "Given by your ascendancy: there is no gem of it to find. ", colon: ": ", list: ", " },
  "zh-rCN": { rich: "（有通货）", set: (n: number) => `武器组 ${n}。`, optional: "可选。", when: "何时换：", instead: "没有的话：", anoint: "涂油：", str: "选力量。", dex: "选敏捷。", int: "选智慧。", given: (n: string) => `升华天赋「${n}」给的技能，不用找宝石。`, worn: "武器、盾牌或身上装备自带的技能，不用找宝石。", ascendancy: "升华给的技能，不用找宝石。", colon: "：", list: "、" },
};

/** The planner's slots of a place, as the game's own table of them names them (Path of Building's
 * Data/InventorySlots.lua), a charm's as its own builds have it. Jewels have none. */
function slotsOf(at: Slot, set: 1 | 2 | undefined): { inventory_id: string; slot_x: number }[] {
  const one = (inventory_id: string, slot_x = 0) => [{ inventory_id, slot_x }];
  if (at === "weapon") return one(set === 2 ? "Weapon2" : "Weapon1");
  if (at === "offhand") return one(set === 2 ? "Offhand2" : "Offhand1");
  if (at === "ring") return [...one("Ring1"), ...one("Ring2")];
  if (at === "flask") return [...one("Flask1", 0), ...one("Flask1", 1)];
  if (at === "charm") return [0, 1, 2].flatMap((x) => one("Charm1", x));
  if (at === "jewel") return [];
  return one({ helmet: "Helm1", amulet: "Amulet1", body: "BodyArmour1", gloves: "Gloves1", belt: "Belt1", boots: "Boots1" }[at]);
}

/** Braces are the planner's markup. */
const bare = (s: string) => s.replace(/[{}]/g, "");

function gearText(x: Gear, w: PlannerWords): string {
  const say = SAY[w.lang];
  const uniques = (x.uniques ?? []).map((n) => w.item(n, true));
  const bases = (x.bases ?? []).map((n) => w.item(n, false));
  return [
    `<b>{${bare(w.plain(x.slot))}}`,
    ...(uniques.length ? [`<rgb(175, 96, 37)>{${bare(uniques.join(say.list))}}`] : []),
    ...(bases.length ? [bare(bases.join(say.list))] : []),
    bare(w.plain(x.want)),
    ...(x.when ? [bare(say.when + w.plain(x.when))] : []),
    ...(x.instead ? [bare(say.instead + w.plain(x.instead))] : []),
  ].join("\n");
}

/** The ascendancy passive that gives a skill; none: it is a gem, or an item's, or a choice of a passive's that the game's
 * data does not tie to it. */
export function giverOf(refs: GameRef, gem: string): string | undefined {
  const g = refs.gems[gem]!;
  if (g.tier !== 0 || g.worn) return undefined;
  const giver = Object.entries(refs.passives).find(([, p]) => p.kind === "ascendancy" && p.stats.includes(`Grants Skill: ${gem}`));
  if (!giver && /Ascendancy/.test(g.id)) return undefined;
  if (!giver) throw new Error(`${gem}: no gem, and no ascendancy passive the guides name gives it`);
  return giver[0];
}

function linkText(refs: GameRef, l: LinkGroup, w: PlannerWords): string {
  const say = SAY[w.lang];
  const giver = giverOf(refs, l.gems[0]!);
  const g = refs.gems[l.gems[0]!]!;
  return bare(`${giver ? say.given(w.passive(giver)) : g.worn ? say.worn : g.tier === 0 ? say.ascendancy : ""}${l.set ? say.set(l.set) : ""}${l.optional ? say.optional : ""}${w.plain(l.role)}${l.why ? `\n${w.plain(l.why)}` : ""}`);
}

/** A thing of the planner's: a passive, a skill or a piece of gear, `level_interval` the levels it is shown at. */
export interface Entry {
  id?: string;
  /** Of a passive only this weapon set has. */
  weapon_set?: number;
  inventory_id?: string;
  slot_x?: number;
  slot_y?: number;
  level_interval?: [number, number];
  unique_name?: string;
  additional_text?: string;
  support_skills?: { id: string }[];
}

/** The passives, skills and gear a character of stage `s` has, each as the planner's entry. */
function entriesOf(b: Build, refs: GameRef, v: Variant, s: Stage, w: PlannerWords): Record<"passives" | "skills" | "inventory_slots", Entry[]> {
  const say = SAY[w.lang];
  const route = refs.routes[b.id]!;
  const upTo = b.stages.slice(0, b.stages.indexOf(s) + 1);
  const why = new Map<number, string>();
  for (const x of upTo) for (const p of shownIn(x.passives, v)) if (!p.anoint) for (const n of p.names) why.set(refs.passives[n]!.node, bare(w.plain(p.why)));
  for (const a of b.ascend) for (const n of a.names) why.set(refs.passives[n]!.node, bare(w.plain(a.why)));
  const { had, now } = takenBy(b, route, s, v);
  const key = (id: number) => {
    const k = refs.keys?.[id];
    if (!k) throw new Error(`${b.id}: the game's id of passive ${id} is not known (run scripts/leveling-builds.mjs)`);
    return k;
  };
  const attributes = s.tree ? treeOf(s.tree).attributes : undefined;
  const chosen = new Map<number, string>();
  for (const k of ["str", "dex", "int"] as const) for (const id of attributes?.[k] ?? []) chosen.set(id, say[k]);
  const passive = (id: number, set?: number) => {
    const text = why.get(id) ?? chosen.get(id);
    return { id: key(id), ...(set ? { weapon_set: set } : {}), ...(text ? { additional_text: text } : {}) };
  };
  const passives = [...[...had, ...now, ...route.ascended[s.id]!].map((id) => passive(id)), ...setsOf(route, s, v).flatMap((ids, i) => ids.map((id) => passive(id, i + 1)))];
  const skills = shownIn(s.links, v).map((l) => ({
    id: refs.gems[l.gems[0]!]!.id,
    additional_text: linkText(refs, l, w),
    ...(l.gems.length > 1 ? { support_skills: l.gems.slice(1).map((n) => ({ id: refs.gems[n]!.id })) } : {}),
  }));
  // what a place wants holds until a later chapter says another
  const worn = new Map<string, { slot: { inventory_id: string; slot_x: number }; from: Stage; gear: Gear[] }>();
  for (const x of upTo) {
    for (const g of shownIn(x.gear, v)) {
      for (const slot of g.at.flatMap((at) => slotsOf(at, g.set))) {
        const k = `${slot.inventory_id}/${slot.slot_x}`;
        const own = worn.get(k);
        if (own?.from === x) own.gear.push(g);
        else worn.set(k, { slot, from: x, gear: [g] });
      }
    }
  }
  const anoint = upTo.flatMap((x) => shownIn(x.passives, v).filter((p) => p.anoint)).at(-1);
  const amulet = "Amulet1/0";
  if (anoint && !worn.has(amulet)) worn.set(amulet, { slot: slotsOf("amulet", undefined)[0]!, from: s, gear: [] });
  const inventory_slots = [...worn].map(([k, x]) => {
    const unique = x.gear.flatMap((g) => g.uniques ?? []).find((n) => x.gear[0]!.at.includes(refs.uniques[n]!.at) && slotsOf(refs.uniques[n]!.at, x.gear[0]!.set).some((o) => o.inventory_id === x.slot.inventory_id));
    // a unique for another place of the same piece ("gloves, boots: …") is not said here
    const here = (g: Gear): Gear => ({ ...g, uniques: g.uniques?.filter((n) => slotsOf(refs.uniques[n]!.at, g.set).some((o) => o.inventory_id === x.slot.inventory_id)), bases: g.bases?.filter((n) => slotsOf(refs.bases[n]!.at, g.set).some((o) => o.inventory_id === x.slot.inventory_id)) });
    const text = [...x.gear.map((g) => gearText(here(g), w)), ...(k === amulet && anoint ? [bare(say.anoint + anoint.names.map(w.passive).join(say.list))] : [])].join("\n\n");
    // the planner looks a unique up by its English name
    return { ...x.slot, slot_y: 0, ...(unique && w.lang === "en" ? { unique_name: unique } : {}), additional_text: text };
  });
  return { passives, skills, inventory_slots };
}

/** FNV-1a of a text's UTF-8, in 8 digits: a file somebody changed is theirs. The app computes the same. */
export function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
const NO_SUM = "00000000";

/** What Windows takes in a file's name. */
const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|]/g, "-")}.build`;

function write(b: Build, refs: GameRef, w: PlannerWords, tag: string, title: string, entries: ReturnType<typeof entriesOf>): PlannerFile {
  const say = SAY[w.lang];
  const file = {
    name: title,
    author: `${authorsOf(b).join(", ")} · POBT`,
    link: b.credits[0]!.link,
    description: [
      w.plain(b.promise),
      `POBT ${b.patch}${say.colon}${GUIDES[w.lang]}${b.id}/`,
      // by this the app knows its own files again (planner_files.rs)
      `[POBT ${tag} ${NO_SUM}]`,
    ].map(bare).join("\n"),
    ascendancy: refs.classes[b.ascendancy]!.id,
    ...entries,
  };
  const text = `${JSON.stringify(file, null, 1)}\n`;
  return { file: fileName(title), text: text.replace(`[POBT ${tag} ${NO_SUM}]`, `[POBT ${tag} ${fnv(text)}]`) };
}

const nameOf = (b: Build, v: Variant, w: PlannerWords) => `POBT ${w.plain(b.name)}${v === "rich" ? SAY[w.lang].rich : ""}`;

/** The levels each chapter is shown at: to the one before the next starts. None of a chapter its author gives no levels
 * for (`when`): the game would show it at made-up ones only, so it is in a file of its own and the one before it stays. */
export const levelsOf = (b: Build, s: Stage): [number, number] | null => {
  if (s.when) return null;
  const next = b.stages[b.stages.indexOf(s) + 1];
  return [s.from, next && !next.when ? next.from - 1 : 100];
};

/** The file of one chapter: all a character has at its end, shown at any level. */
export function chapterFile(b: Build, refs: GameRef, v: Variant, w: PlannerWords, s: Stage): PlannerFile {
  const n = b.stages.indexOf(s) + 1;
  const stage = w.plain(s.name);
  return write(b, refs, w, `${b.id}/${v}/${s.id}`, `${nameOf(b, v, w)} ${n} ${w.lang === "en" ? stage : stage.replaceAll(" ", "")}`, entriesOf(b, refs, v, s, w));
}

/** What a player puts in the game: the whole guide, and each chapter that is in none of its levels. */
export const filesOf = (b: Build, refs: GameRef, v: Variant, w: PlannerWords): PlannerFile[] => [wholeFile(b, refs, v, w), ...b.stages.filter((s) => !levelsOf(b, s)).map((s) => chapterFile(b, refs, v, w, s))];

/** The whole guide in one file: what stays the same from one chapter to the next is one entry over both. */
export function wholeFile(b: Build, refs: GameRef, v: Variant, w: PlannerWords): PlannerFile {
  const out = { passives: [] as Entry[], skills: [] as Entry[], inventory_slots: [] as Entry[] };
  const open = { passives: new Map<string, Entry>(), skills: new Map<string, Entry>(), inventory_slots: new Map<string, Entry>() };
  for (const s of b.stages) {
    const levels = levelsOf(b, s);
    if (!levels) continue;
    const [from, to] = levels;
    const now = entriesOf(b, refs, v, s, w);
    for (const part of ["passives", "skills", "inventory_slots"] as const) {
      const still = new Map<string, Entry>();
      for (const e of now[part]) {
        const k = JSON.stringify(e);
        const had = open[part].get(k);
        if (had) had.level_interval![1] = to;
        else out[part].push(e);
        still.set(k, had ?? Object.assign(e, { level_interval: [from, to] as [number, number] }));
      }
      open[part] = still;
    }
  }
  return write(b, refs, w, `${b.id}/${v}`, nameOf(b, v, w), out);
}
