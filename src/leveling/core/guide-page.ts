// What a build guide's page is made of, for the app (../BuildGuide.tsx) and the website (website/src/pages/guides): what
// is new in a stage, the part of the passive tree to draw, the texts to copy. No NSH in it.
import { type Build, type GameRef, type Gear, type LinkGroup, namesOf, type PassiveGoal, type Route, shownIn, type Slot, SLOT_BASES, type Stage, type Targets, treeOf, type Variant, VARIANTS } from "./builds";

export const linksOf = (s: Pick<Stage, "links">, v: Variant): LinkGroup[] => shownIn(s.links, v);

const before = (b: Build, s: Stage) => b.stages.slice(0, b.stages.indexOf(s));

/** The gems of a stage no stage before it had. */
export function newGems(b: Build, s: Stage, v: Variant): string[] {
  const had = new Set(before(b, s).flatMap((x) => linksOf(x, v).flatMap((l) => l.gems)));
  return [...new Set(linksOf(s, v).flatMap((l) => l.gems))].filter((g) => !had.has(g));
}

/** The gems of the stage before that this one has no more. */
export function goneGems(b: Build, s: Stage, v: Variant): string[] {
  const last = before(b, s).at(-1);
  const now = new Set(linksOf(s, v).flatMap((l) => l.gems));
  return last ? [...new Set(linksOf(last, v).flatMap((l) => l.gems))].filter((g) => !now.has(g)) : [];
}

/** The main link of a stage: that of the skill pressed most. */
export const mainLink = (s: Stage, v: Variant): LinkGroup => linksOf(s, v)[0]!;

/** The gems of a stage's main skills as they are linked: `clear` for packs and `boss`, null where a stage does not say or
 * they are the same. A skill that leads no link of its own is put in the first link's sockets. */
export function mainGems(s: Pick<Stage, "links" | "main">, v: Variant): { clear: string[]; boss: string[] | null } | null {
  const main = shownIn(s.main ?? [], v)[0];
  if (!main) return null;
  const links = linksOf(s, v);
  const link = (skill: string) => links.find((l) => l.gems[0] === skill)?.gems ?? [skill, ...links[0]!.gems.slice(1).filter((g) => g !== skill)];
  return { clear: link(main.clear), boss: main.boss ? link(main.boss) : null };
}

/** What a stage's ascendancy passives are, in the order they are taken; those of stages before it are had. */
export const ascendIn = (b: Build, s: Stage) => b.ascend.filter((a) => a.stage === s.id);

/** The authors a guide is made from, each once. */
export const authorsOf = (b: Build): string[] => [...new Set(b.credits.map((c) => c.author))];

export type TargetKey = "fire" | "cold" | "lightning" | "chaos" | "life" | "energyShield" | "suppress" | "mana" | "manaUses" | "accuracyOverLife" | "dps";
/** What a stage asks a character to have, in the order shown, each as it is read; accuracy above life has no number. */
export function targetsOf(t: Targets | undefined): { key: TargetKey; value: string }[] {
  if (!t) return [];
  const number = (n: number) => n.toLocaleString("en-US");
  const out: { key: TargetKey; value: string }[] = (["fire", "cold", "lightning", "chaos"] as const).flatMap((key) => (t.resist?.[key] === undefined ? [] : [{ key, value: `${t.resist[key]}%` }]));
  for (const key of ["life", "energyShield"] as const) {
    const n = t[key];
    if (n !== undefined) out.push({ key, value: number(n) });
  }
  if (t.suppress !== undefined) out.push({ key: "suppress", value: `${t.suppress}%` });
  if (t.mana !== undefined) out.push({ key: "mana", value: number(t.mana) });
  if (t.manaUses !== undefined) out.push({ key: "manaUses", value: number(t.manaUses) });
  if (t.accuracyOverLife) out.push({ key: "accuracyOverLife", value: "" });
  if (t.dps) out.push({ key: "dps", value: number(t.dps.value) });
  return out;
}

// ---- the equipment sheet

/** The rows of the sheet, as the game's own lays the places out. */
export const SHEET: Slot[][] = [
  ["weapon", "helmet", "offhand"],
  ["gloves", "body", "amulet"],
  ["ring", "belt", "boots"],
  ["flask", "charm", "jewel"],
];

export interface SheetPlace {
  at: Slot;
  /** What the guide wants there; none: nothing of its own. */
  gear: Gear | null;
  /** The item whose picture shows. */
  item: { name: string; unique: boolean } | null;
}

/** A stage's equipment, place by place: rows with nothing to say are left out. */
export function sheetOf(b: Build, refs: GameRef, s: Stage, v: Variant): SheetPlace[][] {
  const gear = shownIn(s.gear, v);
  const earlier = b.stages.slice(0, b.stages.indexOf(s) + 1).reverse().flatMap((x) => x.gear.flatMap((g) => g.bases ?? []));
  const place = (at: Slot): SheetPlace => {
    const own = gear.find((g) => g.at.includes(at)) ?? null;
    const unique = own?.uniques?.find((n) => refs.uniques[n]!.at === at);
    const base = own?.bases?.find((n) => refs.bases[n]!.at === at) ?? earlier.find((n) => refs.bases[n]!.at === at) ?? SLOT_BASES[b.game][at];
    return { at, gear: own, item: unique ? { name: unique, unique: true } : base ? { name: base, unique: false } : null };
  };
  // Path of Exile 2 has no quivers' place for a crossbow, Path of Exile no charms
  const has = (at: Slot) => (at === "offhand" || at === "charm" || at === "flask" || at === "jewel" ? b.stages.some((x) => VARIANTS.some((w) => shownIn(x.gear, w).some((g) => g.at.includes(at)))) : true);
  return SHEET.map((row) => row.filter(has).map(place)).filter((row) => row.length > 0);
}

/** A place of the equipment as the game's own screen lays it out, in the squares of the inventory. */
export interface BoardCell {
  at: Slot;
  /** Which of its kind: the second ring, the third flask. */
  nth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** What the stage wants there, and its number in the order to get things; null: nothing of its own. */
  gear: Gear | null;
  order: number;
  item: { name: string; unique: boolean } | null;
}

/** The size of the board, in squares. */
export const BOARD = { w: 8.875, h: 8.375 };
const TOP: Omit<BoardCell, "gear" | "order" | "item">[] = [
  { at: "weapon", nth: 0, x: 0.1875, y: 0.125, w: 2, h: 4 },
  { at: "helmet", nth: 0, x: 3.4375, y: 0, w: 2, h: 2 },
  { at: "offhand", nth: 0, x: 6.6875, y: 0.125, w: 2, h: 4 },
  { at: "body", nth: 0, x: 3.4375, y: 2.125, w: 2, h: 3 },
  { at: "amulet", nth: 0, x: 5.5625, y: 2, w: 1, h: 1 },
  { at: "ring", nth: 0, x: 2.3125, y: 3.125, w: 1, h: 1 },
  { at: "ring", nth: 1, x: 5.5625, y: 3.125, w: 1, h: 1 },
  { at: "gloves", nth: 0, x: 1.3125, y: 4.25, w: 2, h: 2 },
  { at: "belt", nth: 0, x: 3.4375, y: 5.25, w: 2, h: 1 },
  { at: "boots", nth: 0, x: 5.5625, y: 4.25, w: 2, h: 2 },
];
const row = (at: Slot, from: number, y: number, h: number, n: number) => Array.from({ length: n }, (_, nth) => ({ at, nth, x: from + nth * 1.125, y, w: 1, h }));
const FOOT = {
  // a life flask, the charms, a mana flask
  poe2: [...row("flask", 0.1875, 6.375, 2, 1), ...row("charm", 2.8125, 6.875, 1, 3), { at: "flask" as const, nth: 1, x: 7.6875, y: 6.375, w: 1, h: 2 }],
  poe1: row("flask", 1.6875, 6.375, 2, 5),
};

/** What a character wears in a stage, place by place. `set`: Path of Exile 2's weapon set shown. */
export function boardOf(b: Build, refs: GameRef, s: Stage, v: Variant, set: 1 | 2 = 1): BoardCell[] {
  const list = shownIn(s.gear, v);
  return [...TOP, ...FOOT[b.game]].map((c) => {
    const order = list.findIndex((g) => g.at.includes(c.at) && (!g.set || g.set === set));
    const gear = list[order] ?? null;
    const own = [...(gear?.uniques ?? []).map((name) => ({ name, unique: true })), ...(gear?.bases ?? []).map((name) => ({ name, unique: false }))].filter((i) => (refs.uniques[i.name] ?? refs.bases[i.name]!).at === c.at);
    const plain = SLOT_BASES[b.game][c.at] ?? sheetOf(b, refs, s, v).flat().find((p) => p.at === c.at)?.item?.name;
    return { ...c, gear, order: order + 1, item: !gear ? null : (own[c.nth] ?? own[0] ?? (plain ? { name: plain, unique: false } : null)) };
  });
}

/** What a stage's passives give beside those it names, on the way to them: how many have the same stats; the notables
 * first. */
export function onTheWay(route: Route, now: number[]): { count: number; name?: string; stats: string[] }[] {
  const out = new Map<string, { count: number; name?: string; stats: string[] }>();
  for (const id of now) {
    const n = route.way[id];
    if (!n?.stats.length) continue;
    const key = (n.name ?? "") + n.stats.join("\n");
    const had = out.get(key);
    if (had) had.count++;
    else out.set(key, { count: 1, ...n });
  }
  return [...out.values()].sort((a, b) => Number(!!b.name) - Number(!!a.name) || b.count - a.count);
}

const ELEMENT = /Fire|Cold|Lightning|火焰|冰霜|闪电/;
/** What a vendor's or a stash's window takes to light the items with one of `parts` (each a stat's words in the game's
 * language, `.*` where the rolls are). */
export function merchantSearch(parts: string[]): string {
  const exact = searchOf(parts);
  // a whole chapter's: what is said of a stat goes, its name finds it as well
  return exact.length <= MOST ? exact : searchOf(parts.flatMap((p) => p.split("|")).map((p) => p.replace(SAID, "").replace(/ damage to Attacks$/, " Damage")));
}
/** The letters the box takes. */
export const MOST = 250;
const SAID = /^(?:increased |to |Adds\.\*to\.\*|Gain\.\*of Damage as Extra |of )(?=[A-Z]|maximum |all |Level )/;

function searchOf(parts: string[]): string {
  const all = [...new Set(parts.flatMap((p) => p.split("|")))];
  // one that another finds as well is left out
  const own = all.filter((p) => !all.some((o) => o !== p && new RegExp(o).test(p)));
  // the same of several elements is said once
  const same = new Map<string, string[]>();
  for (const p of own) {
    const element = ELEMENT.exec(p)?.[0] ?? "";
    const key = p.replace(ELEMENT, "\n");
    same.set(key, [...(same.get(key) ?? []), element]);
  }
  return `"${[...same].map(([key, of]) => key.replace("\n", of.length > 1 ? `(${of.join("|")})` : of[0]!)).join("|")}"`;
}

// ---- the tree

/** The passives a character has by a stage's end: those of the stages before that it does not refund, and those it adds. */
export function takenBy(b: Build, route: Route, s: Stage, v: Variant): { had: number[]; now: number[] } {
  let had: number[] = [];
  for (const x of [...before(b, s), s]) {
    const gone = route.refunded[v][x.id] ?? [];
    had = had.filter((id) => !gone.includes(id));
    if (x !== s) had.push(...route.taken[v][x.id]!);
  }
  return { had, now: route.taken[v][s.id]! };
}

/** How many points a stage spends on both weapon sets' passives: a mastery is one too. */
export function pointsOf(b: Build, route: Route, s: Stage, v: Variant): number {
  const last = before(b, s).at(-1);
  const had = new Set((last ? (route.masteries[v][last.id] ?? []) : []).map(([node]) => node));
  return route.taken[v][s.id]!.length + (route.masteries[v][s.id] ?? []).filter(([node]) => !had.has(node)).length;
}

/** The number of each passive a stage names in the order they are taken, which is the author's where the guide has the
 * author's tree. One the character had before has none, and none has where the author gives no order. */
export function turnsOf(b: Build, refs: GameRef, s: Stage, v: Variant): Map<string, number> {
  let names = [...new Set(shownIn(s.passives, v).filter((p) => !p.anoint).flatMap((p) => p.names))];
  if (s.tree) {
    if (treeOf(s.tree).unordered) return new Map();
    const { now } = withSets(b, refs.routes[b.id]!, s, v);
    const at = (n: string) => now.indexOf(refs.passives[n]!.node);
    names = names.filter((n) => at(n) >= 0).sort((x, z) => at(x) - at(z));
  }
  return new Map(names.map((n, i) => [n, i + 1]));
}

/** What a stage says of its passives, in the order they are taken; what has no number comes last. */
export function goalsOf(b: Build, refs: GameRef, s: Stage, v: Variant): PassiveGoal[] {
  const turns = turnsOf(b, refs, s, v);
  const at = (n: string) => turns.get(n) ?? 999;
  return shownIn(s.passives, v)
    .map((p) => (p.anoint ? p : { ...p, names: [...p.names].sort((x, z) => at(x) - at(z)) }))
    .sort((x, z) => (x.anoint ? 999 : at(x.names[0]!)) - (z.anoint ? 999 : at(z.names[0]!)));
}

/** What a stage tells to have before going on; null where the author gives nothing. */
export const readyOf = (s: Stage) => (s.ready?.have.length || s.wrong?.some((w) => w.kills) || s.targets ? (s.ready ?? { have: [] }) : null);

/** What each weapon set alone has by a stage's end; empty lists where the build has none. */
export const setsOf = (route: Route, s: Stage, v: Variant): [number[], number[]] => route.sets?.[v][s.id] ?? [[], []];

/** `takenBy` with what only one weapon set has. */
export function withSets(b: Build, route: Route, s: Stage, v: Variant): { had: number[]; now: number[] } {
  const { had, now } = takenBy(b, route, s, v);
  const before = b.stages[b.stages.indexOf(s) - 1];
  const old = new Set(before ? setsOf(route, before, v).flat() : []);
  const own = [...new Set(setsOf(route, s, v).flat())].filter((id) => !had.includes(id) && !now.includes(id));
  return { had: [...had, ...own.filter((id) => old.has(id))], now: [...now, ...own.filter((id) => !old.has(id))] };
}

export interface TreePart {
  /** The size of the drawing; every place below is in it. */
  width: number;
  height: number;
  /** Beside the way, not taken. */
  around: { x: number; y: number; big: boolean }[];
  lines: { from: [number, number]; to: [number, number]; state: "had" | "now" | "later" }[];
  dots: { id: number; x: number; y: number; state: "had" | "now" | "later" }[];
  /** The passives the stage names, to be drawn with their picture. */
  named: { name: string; x: number; y: number; state: "had" | "now" | "later" }[];
  start: { x: number; y: number };
}

/** The part of the passive tree a stage is about, drawn `width` wide and at most `tall` high: the way it adds and what is
 * near, with what was taken before and comes later where it shows. With no stage, the whole way of the guide. */
export function treePart(b: Build, refs: GameRef, s: Stage | null, v: Variant, width: number, tall: number): TreePart {
  const route = refs.routes[b.id]!;
  const { had, now } = s ? withSets(b, route, s, v) : { had: [], now: Object.values(route.taken[v]).flat() };
  const all = new Set([...Object.values(route.taken[v]).flat(), ...Object.values(route.sets?.[v] ?? {}).flat(2)]);
  const state = (id: number): "had" | "now" | "later" => (id === route.start || had.includes(id) ? "had" : now.includes(id) ? "now" : "later");
  const shown = now.length ? now : had.length ? had : [route.start];
  // framed by the stage's own way and where it leaves what was taken
  const joints = route.edges.filter(([a, z]) => now.includes(a) !== now.includes(z)).flat().filter((id) => state(id) === "had");
  const spots = [...shown, ...joints].map((id) => route.places[id]!);
  const [xs, ys] = [spots.map((p) => p[0]), spots.map((p) => p[1])];
  const pad = b.game === "poe2" ? 620 : 420;
  const [left, top] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  const [w, h] = [Math.max(...xs) + pad - left, Math.max(...ys) + pad - top];
  const scale = Math.min(width / w, tall / h);
  const height = Math.round(h * scale);
  const inset = (width - w * scale) / 2;
  const at = ([x, y]: [number, number]): [number, number] => [Math.round((inset + (x - left) * scale) * 10) / 10, Math.round((y - top) * scale * 10) / 10];
  const inside = ([x, y]: [number, number]) => x >= 0 && y >= 0 && x <= width && y <= height;
  const ids = [route.start, ...all].filter((id) => inside(at(route.places[id]!)));
  const place = (id: number) => at(route.places[id]!);
  const node = new Map(namesOf(b).passive.map((name) => [refs.passives[name]!.node, name]));
  return {
    width,
    height,
    around: route.around.map(([x, y, big]) => ({ p: at([x, y]), big: big === 1 })).filter((d) => inside(d.p)).map((d) => ({ x: d.p[0], y: d.p[1], big: d.big })),
    lines: route.edges
      .filter(([a, z]) => (a === route.start || all.has(a)) && (z === route.start || all.has(z)) && (inside(place(a)) || inside(place(z))))
      .map(([a, z]) => ({ from: place(a), to: place(z), state: [state(a), state(z)].includes("later") ? "later" : [state(a), state(z)].includes("now") ? "now" : "had" })),
    dots: ids.map((id) => ({ id, x: place(id)[0], y: place(id)[1], state: state(id) })),
    named: ids.flatMap((id) => (node.has(id) ? [{ name: node.get(id)!, x: place(id)[0], y: place(id)[1], state: state(id) }] : [])),
    start: { x: place(route.start)[0], y: place(route.start)[1] },
  };
}

// ---- what is copied

/** The highest level of a gem a character of `level` can use. */
export function gemLevel(refs: GameRef, name: string, level: number): number {
  const asked = refs.gems[name]!.levels;
  return Math.max(1, asked.filter((l) => l <= level).length);
}

/** A stage's links as plain text, a line each, by `name`. */
export const linksText = (s: Stage, v: Variant, name: (gem: string) => string): string => linksOf(s, v).map((l) => l.gems.map(name).join(" - ")).join("\n");

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** The links of a stage a build holds: a skill an ascendancy passive gives comes with the tree, not as a gem. */
export const pobLinks = (refs: GameRef, s: Stage, v: Variant): LinkGroup[] => linksOf(s, v).filter((l) => refs.gems[l.gems[0]!]!.tier !== 0);

/** The attributes the author chose, as Path of Building keeps them. */
const attributesOf = (s: Stage): string => {
  const a = s.tree && treeOf(s.tree).attributes;
  return a ? `<Overrides><AttributeOverride ${(["str", "dex", "int"] as const).map((k) => `${k}Nodes="${(a[k] ?? []).join(",")}"`).join(" ")}/></Overrides>` : "";
};

/** The guide as a Path of Building build: each stage a loadout (a tree and a skill set of the same title), `shown` the
 * one open. `title`: a stage's name. */
export function pobXml(b: Build, refs: GameRef, v: Variant, shown: Stage, title: (s: Stage) => string): string {
  const root = b.game === "poe2" ? "PathOfBuilding2" : "PathOfBuilding";
  const cls = refs.classes[b.ascendancy]!;
  const route = refs.routes[b.id]!;
  const active = b.stages.indexOf(shown) + 1;
  const specs = b.stages.map((s) => {
    const { had, now } = takenBy(b, route, s, v);
    const asc = route.ascended[s.id]!;
    const masteries = route.masteries[v][s.id] ?? [];
    const own = setsOf(route, s, v);
    // Path of Building has a passive in one set or for both
    const alone = own.map((ids, i) => ids.filter((id) => !own[1 - i]!.includes(id)));
    const nodes = [route.start, ...had, ...now, ...new Set(own.flat()), ...asc, ...masteries.map(([node]) => node)].join(",");
    const effects = masteries.length ? ` masteryEffects="${masteries.map((m) => `{${m.join(",")}}`).join(",")}"` : "";
    const chosen = asc.length ? cls.ascendancy : 0;
    const id = b.game === "poe2" ? ` classInternalId="${cls.class}"${chosen ? ` ascendancyInternalId="${cls.id}"` : ""}` : "";
    return `<Spec title="${escape(title(s))}" treeVersion="${refs.tree}" classId="${cls.class}" ascendClassId="${chosen}"${id} nodes="${nodes}"${effects}>${alone.map((ids, i) => (ids.length ? `<WeaponSet${i + 1} nodes="${ids.join(",")}"/>` : "")).join("")}${attributesOf(s)}</Spec>`;
  });
  const sets = b.stages.map((s, i) => {
    const groups = pobLinks(refs, s, v).map((l) => {
      const gems = l.gems.map((g) => `<Gem nameSpec="${escape(g)}" level="${gemLevel(refs, g, s.to)}" quality="0" enabled="true" enableGlobal1="true" enableGlobal2="true" count="1"/>`);
      return `<Skill enabled="true" mainActiveSkill="1">${gems.join("")}</Skill>`;
    });
    return `<SkillSet id="${i + 1}" title="${escape(title(s))}">${groups.join("")}</SkillSet>`;
  });
  const items = b.stages.map((s, i) => `<ItemSet id="${i + 1}" title="${escape(title(s))}"></ItemSet>`);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<${root}>`,
    `<Build level="${shown.to}" className="${escape(b.class)}" ascendClassName="${route.ascended[shown.id]!.length ? escape(b.ascendancy) : "None"}" targetVersion="${b.game === "poe2" ? "0_1" : "3_0"}" mainSocketGroup="1"></Build>`,
    `<Tree activeSpec="${active}">${specs.join("")}</Tree>`,
    `<Skills activeSkillSet="${active}">${sets.join("")}</Skills>`,
    `<Items activeItemSet="${active}">${items.join("")}</Items>`,
    `</${root}>`,
  ].join("\n");
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** `xml` as a build code: zlib's format with its data stored as it is, so nothing is needed to pack it. */
export function pobCode(xml: string): string {
  const data = new TextEncoder().encode(xml);
  const bytes: number[] = [0x78, 0x01];
  let [a, z] = [1, 0];
  for (let i = 0; i < data.length || i === 0; i += 65535) {
    const part = data.subarray(i, i + 65535);
    const n = part.length;
    bytes.push(i + 65535 >= data.length ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255);
    for (const c of part) {
      bytes.push(c);
      a = (a + c) % 65521;
      z = (z + a) % 65521;
    }
  }
  bytes.push(z >> 8, z & 255, a >> 8, a & 255);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [x, y, w] = [bytes[i]!, bytes[i + 1], bytes[i + 2]];
    out += B64[x >> 2]! + B64[((x & 3) << 4) | ((y ?? 0) >> 4)]! + (y === undefined ? "=" : B64[((y & 15) << 2) | ((w ?? 0) >> 6)]!) + (w === undefined ? "=" : B64[w & 63]!);
  }
  return out;
}

/** All a guide ever takes, in either variant. */
export function wholeWay(route: Route): { had: number[]; now: number[]; sets: number[][] } {
  const both = new Set([...VARIANTS.flatMap((v) => Object.values(route.taken[v]).flat()), ...Object.values(route.ascended).flat()]);
  const sets = [0, 1].map((i) => [...new Set(VARIANTS.flatMap((v) => Object.values(route.sets?.[v] ?? {}).flatMap((of) => of[i]!)))].filter((id) => !both.has(id)));
  return { had: [route.start], now: [...both, ...new Set(sets.flat())], sets };
}

/** What a picture of the tree was made of, to tell one that is behind its guide (scripts/guide-pictures.mjs). */
export function treeKey(p: { had: number[]; now: number[]; sets?: number[][] }): string {
  let h = 5381;
  const own = p.sets?.some((x) => x.length) ? `|${p.sets.map((x) => [...x].sort((a, b) => a - b)).join("|")}` : "";
  for (const c of `${[...p.had].sort((a, b) => a - b)}|${[...p.now].sort((a, b) => a - b)}${own}`) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

/** A passive's stats as they are read, by its English lines: one that starts in small letters goes on from the line before
 * it (the tree wraps a long stat). `own`: the lines in the reader's language, null where it has none. */
export function statLines(en: string[], own: (string | null)[]): string[] {
  const out: string[] = [];
  en.forEach((line, i) => {
    const text = own[i] ?? line;
    if (i > 0 && /^[a-z]/.test(line)) out[out.length - 1] += /[\u4e00-\u9fff]$/.test(out.at(-1)!) && /^[\u4e00-\u9fff]/.test(text) ? text : ` ${text}`;
    else out.push(text);
  });
  return out;
}

/** A step's area, when it starts by naming it ("{area:G1_2}: ..."), and what is done there. */
export function stepOf(text: string): { area: string | null; text: string } {
  const m = /^\{area:([^{}]+)\}[:：]\s*/.exec(text);
  return m ? { area: m[1]!, text: text.slice(m[0].length) } : { area: null, text };
}
