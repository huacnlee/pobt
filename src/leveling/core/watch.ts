// The character being played, watched through the campaign: when its account is asked again, what is wrong with it for
// where it is, and which of it is said when. Every threshold is a guide's, Path of Building's calculation or the game's
// data; without one, nothing is judged. No NSH in it (`bun test src/leveling/core/test/watch.spec.ts`).
import { type Build, type Route, shownIn, type Stage, type Targets, type Variant } from "./builds";
import { type Campaign, FINISH, type Names, placeOf as areaOf, placesOf } from "./campaign";
import type { Facts, Reward } from "./facts";
import { linksOf as linksIn, mainGems } from "./guide-page";
import { PLAZA } from "./lab";
import { IDLE, type Progress, type Run, runOf } from "./progress";
import { safeZone } from "./xp";

// ---- what is read

export type DamageType = "Physical" | "Fire" | "Cold" | "Lightning" | "Chaos";

export interface WornGem {
  name: string;
  id: string;
  support: boolean;
  level: number;
  /** The character's level this level of it asks for, and the highest level of it the character could use. */
  req: number;
  could?: number;
}

export interface WornItem {
  slot: string;
  name: string;
  base: string;
  type: string;
  sub?: string;
  weapon: boolean;
  flask: boolean;
  unique: boolean;
  ilvl?: number;
  /** The level its base asks for, and that of the best base of its kind the character could wear. */
  baseLevel: number;
  bestLevel: number;
}

/** The character as Path of Building calculates it where it is (ext/pobt-native/src/service/watch.lua). */
export interface Snapshot {
  level: number;
  class: string;
  ascendancy?: string;
  /** The campaign's penalty to resistances counted now, and each act's it starts from (one past the last: the end's). */
  penalty: number;
  penalties: { from: number; value: number }[];
  /** The penalty lowers chaos resistance too (Path of Exile 1's). */
  penaltyChaos: boolean;
  enemyLevel: number;
  /** `total`: before its cap. */
  resists: { type: DamageType; value: number; total: number; max: number }[];
  /** A hit of a boss of the area's level, and the largest the character lives through (none: any). */
  hits: { type: DamageType; hit: number; most?: number }[];
  life: number;
  energyShield: number;
  /** What nothing reserves, and what the main skill costs of it. */
  mana?: number;
  manaCost?: number;
  /** The chance to suppress spells, in percent; none in Path of Exile 2. */
  suppress?: number;
  /** The main hand's accuracy, of an attack; and whether something the character has works only while it is above its life. */
  accuracy?: number;
  needsAccuracy?: boolean;
  ehp?: number;
  damage: { stat: string; value: number };
  skill?: { name: string; attack: boolean; disabled: boolean };
  /** A normal monster's life by its level, from 1. */
  monsterLife: number[];
  groups: { main: boolean; gems: WornGem[] }[];
  items: WornItem[];
  passives: { used: number; ascendancy: number; names: string[] };
  /** What Path of Exile 2's quests gave for good, and what is still to have; both empty in Path of Exile 1. */
  rewards: { taken: string[]; open: string[] };
  review: { code: string; fixCode: string; args: unknown[] }[];
  /** Gems whose experience is full, to be levelled up. */
  ready: string[];
  missing: string[];
  /** The guide's stage on this character, by Path of Building, for each of its main skills. Null without a guide. */
  guide: { stage: string; mains: GuideDamage[] } | null;
}

/** A damage as Path of Building has it. */
export interface Dealt {
  stat: string;
  value: number;
}

/** What a main skill of the guide's deals: as the character has it now (`done`; else its own main skill), with the guide's
 * gems in place of its own at the levels it can use, and with the passives of the guide's way too. The items are its own
 * in all three. The gems whose attributes, reservation or cost it cannot meet are not counted (`left`); 0 when the skill
 * itself is one. */
export interface GuideDamage {
  use: Use;
  gem: string;
  mine: Dealt & { done: boolean };
  skills: Dealt & { left: string[] };
  tree: Dealt & { left: string[] };
}

/** What a main skill is for. */
export type Use = "clear" | "boss";

// ---- the guide, as the checks read it (core/builds.ts's `Build` is one)

export type GuideStage = Pick<Stage, "id" | "from" | "to" | "acts" | "links" | "main" | "passives" | "targets">;

export interface WatchedGuide {
  stages: GuideStage[];
  ascend: Pick<Build["ascend"][number], "names" | "stage" | "drop">[];
}

/** A passive the guide's way takes, by id; a mastery with the effect chosen. */
export type Step = number | [number, number];

/** What a guide asks for, wherever its numbers come from. */
export type Goals = Omit<Targets, "source">;

/** The guide followed: its variant, the stage the character is at, and the level each gem asks for (undefined: no gem, an
 * ascendancy passive gives the skill). */
export interface Followed {
  guide: WatchedGuide;
  variant: Variant;
  stage: string;
  gemLevel: (name: string) => number | undefined;
  /** The passives its way has by the stage's end, in order. */
  way: Step[];
}

/** The passives a guide's way has by the end of `stage`, in the order it takes them: none it refunded by then, each
 * mastery after the passives of the stage that takes it. */
export function wayOf(guide: Pick<Build, "stages">, route: Pick<Route, "taken" | "refunded" | "masteries">, stage: string, variant: Variant): Step[] {
  const by = guide.stages.slice(0, guide.stages.findIndex((s) => s.id === stage) + 1).map((s) => s.id);
  const held = new Map((route.masteries[variant][stage] ?? []).map((m) => [String(m), m]));
  let way: Step[] = [];
  for (const id of by) {
    const gone = route.refunded[variant][id] ?? [];
    way = way.filter((x) => typeof x !== "number" || !gone.includes(x));
    way.push(...(route.taken[variant][id] ?? []));
    for (const m of route.masteries[variant][id] ?? []) if (held.delete(String(m))) way.push(m);
  }
  return way;
}

// ---- where the character is

export interface Place {
  /** The act's number, from 1; one past the last once the campaign is done; null when not known (an area of no act). */
  act: number | null;
  areaLevel: number | null;
}

const actsOf = (campaign: Campaign) => campaign.acts.map((a) => a.act);

/** The act of the character's furthest way, else the area's. */
export function actOf(campaign: Campaign, progress: Progress): string | undefined {
  return runOf(progress)?.splits.at(-1)?.act ?? campaign.areas[areaOf(campaign, progress.area?.id ?? "")]?.act;
}

export function standing(campaign: Campaign, progress: Progress): Place {
  const acts = actsOf(campaign);
  const area = progress.area;
  if (!area) return { act: null, areaLevel: null };
  const known = campaign.areas[area.id];
  const last = Math.max(...campaign.acts.flatMap((a) => a.areas.map((id) => campaign.areas[id]!.level)));
  const run = runOf(progress);
  if (run?.endedAt || area.id === FINISH[campaign.game] || (!known && area.level > last)) return { act: acts.length + 1, areaLevel: Math.max(area.level, last) };
  const act = actOf(campaign, progress);
  const at = acts.indexOf(act ?? "");
  // what it faces: the furthest it came in its act, not the town or the old area it stands in
  const levels = (run?.visited ?? []).map((id) => campaign.areas[id]).filter((a) => a !== undefined && a.act === act && !a.town && !a.mission && !a.gone).map((a) => a!.level);
  return { act: at < 0 ? null : at + 1, areaLevel: levels.length ? Math.max(...levels) : area.level };
}

// ---- when to ask

/** What was asked of the account last. */
export interface Asked {
  /** When (ms); null: never. */
  at: number | null;
  /** The level the account said, or the log's when it said none, and the act. */
  level: number;
  act: number | null;
  /** Not before (ms): the site's refusal. */
  notBefore: number;
}

export const NEVER_ASKED: Asked = { at: null, level: 0, act: null, notBefore: 0 };

/** The time after going into an area before asking, and the least between two times asked: POBT's own, on top of the
 * sites' limits. WeGame, which says no limit, is asked less. */
export const SETTLE = 10_000;
export const APART = 3 * 60_000;
export const APART_WEGAME = 10 * 60_000;

export type Why = "first" | "act" | "level" | "gear";

/** Why the account is asked now, by what the log says; null: not now. Asked once in play, then after going into another
 * area since: at a new act, at a level gained, and on leaving a town, where gear changes. */
export function dueWhy(campaign: Campaign, progress: Progress, lastAt: number, asked: Asked, apart: number, now: number): Why | null {
  const area = progress.area;
  if (!area || !progress.character || now - lastAt > IDLE || now - area.at < SETTLE || now < asked.notBefore) return null;
  if (asked.at === null) return "first";
  if (now - asked.at < apart || area.at <= asked.at) return null;
  const { act } = standing(campaign, progress);
  if (act !== null && act !== asked.act) return "act";
  if ((progress.level ?? 0) > asked.level) return "level";
  return !campaign.areas[area.id]?.town && progress.townAt > asked.at ? "gear" : null;
}

/** What the end of the act the character is in takes from its resistances: a negative number, 0 when nothing; and what
 * each is then. */
export function afterAct(s: Snapshot, act: number | null): { by: number; of: (r: Snapshot["resists"][number]) => number } {
  const next = act === null ? undefined : s.penalties.find((p) => p.from === act + 1);
  const by = next ? Math.min(0, next.value - s.penalty) : 0;
  return { by, of: (r) => Math.min(r.max, r.total + (r.type === "Chaos" && !s.penaltyChaos ? 0 : by)) };
}

/** Whether a snapshot is behind the character: its account has not said the last level yet, or it was asked before it. */
export const isStale = (snapshot: Snapshot, progress: Progress) => (progress.level ?? 0) > snapshot.level;

/** Whether what is said by a snapshot no longer holds: the character went up a level or into another act since (`then`:
 * the log's when it was read) and nothing newer comes of itself (`fixed`: a build code pasted, an account that does not
 * answer, or the checks turned off). */
export const outdated = (then: { level: number; act: number | null }, progress: Progress, act: number | null, fixed: boolean) =>
  fixed && ((progress.level ?? 0) > then.level || (act !== null && act !== then.act));

// ---- the damage of before

/** What the character dealt in an act: the stat its damage was read from, and a boss's level there. */
export interface Pace {
  act: number;
  stat: string;
  value: number;
  level: number;
}

/** `paces` with the snapshot's, the last of each act kept. */
export function withPace(paces: Pace[], s: Snapshot, act: number | null): Pace[] {
  if (act === null || s.damage.value <= 0) return paces;
  return [...paces.filter((p) => p.act !== act), { act, stat: s.damage.stat, value: s.damage.value, level: s.enemyLevel }].sort((a, b) => a.act - b.act);
}

/** The highest monster level that `value` damage kills as fast as `then.value` does one of `then.level`, by a normal
 * monster's life at each level. */
export function paceLevel(s: Snapshot, value: number, then: { value: number; level: number }): number {
  const life = s.monsterLife;
  const most = (life[then.level - 1]! * value) / then.value;
  let level = 0;
  while (level < life.length && life[level]! <= most) level++;
  return level;
}

/** The links a stage needs, of gems the character can have. */
const linksOf = (f: Followed, stage: GuideStage) => linksIn(stage, f.variant).filter((l) => !l.optional && f.gemLevel(l.gems[0]!) !== undefined);
/** The passives a stage names that are taken on the tree. */
const treeOf = (f: Followed, stage: GuideStage) => shownIn(stage.passives, f.variant).filter((p) => !p.anoint).flatMap((p) => p.names);

/** What Path of Building is asked to calculate of a guide's stage: each main skill with the links worn while it is the
 * one, its own first; and the passives of the guide's way. */
export interface GuideWork {
  stage: string;
  mains: { use: Use; gem: string; links: string[][] }[];
  way: Step[];
}

/** That of the guide followed; null when it does not say which skills are the main ones. A main skill that leads no link
 * takes the place of the first link's (`mainGems`). */
export function guideWork(f: Followed): GuideWork | null {
  const stage = f.guide.stages.find((s) => s.id === f.stage);
  const main = stage && mainGems(stage, f.variant);
  if (!main) return null;
  const every = linksIn(stage, f.variant);
  const needed = linksOf(f, stage);
  const mains = (["clear", "boss"] as const).flatMap((use) => {
    const gems = main[use];
    if (!gems || f.gemLevel(gems[0]!) === undefined) return [];
    const place = every.find((l) => l.gems[0] === gems[0]) ?? every[0];
    return [{ use, gem: gems[0]!, links: [gems, ...needed.filter((l) => l !== place).map((l) => l.gems)] }];
  });
  return mains.length ? { stage: f.stage, mains, way: f.way } : null;
}

/** What the guide asks of a character of `level` now: a stage's targets hold by its end, so those of the stages behind it,
 * the last that says each, and its own stage's once it has the level that stage ends at. */
export function targetsAt(f: Followed, level: number): Goals {
  const at = f.guide.stages.findIndex((s) => s.id === f.stage);
  const past = f.guide.stages.slice(0, at + (level >= (f.guide.stages[at]?.to ?? Infinity) ? 1 : 0));
  return past.reduce<Goals>((all, { targets: x }) => ({ ...all, ...x, resist: { ...all.resist, ...x?.resist } }), {});
}

/** The character's damage against the guide's stage on it, the better of its tree and the guide's, for the main skill that
 * is the furthest behind; null when there is nothing to compare: another stage, a skill Path of Building gives no damage or
 * the character cannot use, a damage of another kind. `left`: the guide's gems not counted. */
export function againstGuide(s: Snapshot, f: Followed | null): { use: Use; gem: string; mine: number; guide: number; left: string[] } | null {
  if (!s.guide || s.guide.stage !== f?.stage) return null;
  const all = s.guide.mains.flatMap(({ use, gem, mine, skills, tree }) => {
    const best = [skills, tree].filter((d) => d.stat === mine.stat && d.value > 0).sort((a, b) => b.value - a.value)[0];
    return best && mine.value > 0 ? [{ use, gem, mine: mine.value, guide: best.value, left: best.left }] : [];
  });
  return all.sort((a, b) => b.guide / b.mine - a.guide / a.mine)[0] ?? null;
}

// ---- what is wrong

export type Kind =
  | "oneShot"
  | "resist"
  | "resistNext"
  | "underLevel"
  | "deaths"
  | "stage"
  | "noSkill"
  | "damageGuide"
  | "damageTarget"
  | "damage"
  | "life"
  | "energyShield"
  | "suppress"
  | "accuracy"
  | "mana"
  | "manaUses"
  | "needs"
  | "links"
  | "gemReady"
  | "gemLow"
  | "points"
  | "tree"
  | "ascend"
  | "quest"
  | "weapon"
  | "flask"
  | "empty"
  | "deadSupport";

export type Severity = "danger" | "warning" | "hint";

/** The most dangerous first: what kills, what slows down, what is left behind. */
const RANK: Record<Kind, [number, Severity]> = {
  oneShot: [0, "danger"],
  resist: [1, "danger"],
  resistNext: [2, "warning"],
  underLevel: [3, "warning"],
  deaths: [4, "warning"],
  life: [5, "warning"],
  energyShield: [5, "warning"],
  suppress: [5, "warning"],
  noSkill: [6, "warning"],
  stage: [7, "warning"],
  damageGuide: [8, "warning"],
  damageTarget: [8, "warning"],
  damage: [8, "warning"],
  accuracy: [8, "warning"],
  mana: [8, "warning"],
  manaUses: [8, "warning"],
  needs: [9, "warning"],
  links: [10, "warning"],
  gemLow: [11, "hint"],
  gemReady: [12, "hint"],
  points: [13, "hint"],
  ascend: [14, "hint"],
  quest: [15, "hint"],
  weapon: [16, "hint"],
  flask: [17, "hint"],
  empty: [18, "hint"],
  deadSupport: [19, "hint"],
  tree: [20, "hint"],
};

export interface Finding {
  kind: Kind;
  severity: Severity;
  /** The numbers of its words. */
  args: Record<string, number | string>;
  /** Damage types, gems, passives, items or slots it is about, in English. */
  types?: DamageType[];
  gems?: string[];
  passives?: string[];
  /** The guide's gems not counted, as the character cannot use them. */
  left?: string[];
  items?: WornItem[];
  slots?: string[];
  /** Areas to go to, with what each gives. */
  areas?: { id: string; gives: Names[] }[];
}

export interface Look {
  campaign: Campaign;
  facts?: Facts;
  progress: Progress;
  snapshot: Snapshot | null;
  followed: Followed | null;
  paces: Pace[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The lowest level of an act's areas, its towns aside. */
function actFrom(campaign: Campaign, n: number): number | null {
  const act = campaign.acts.find((a) => a.act === actsOf(campaign)[n - 1]);
  const levels = (act?.areas ?? []).filter((id) => !campaign.areas[id]!.town).map((id) => campaign.areas[id]!.level);
  return levels.length ? Math.min(...levels) : null;
}

/** What is wrong with the character for where it is, the most dangerous first. */
export function findingsOf(look: Look): Finding[] {
  const { campaign, facts, progress, snapshot: s, followed, paces } = look;
  const out: Finding[] = [];
  const say = (kind: Kind, args: Finding["args"] = {}, about: Omit<Finding, "kind" | "severity" | "args"> = {}) => out.push({ kind, severity: RANK[kind][1], args, ...about });
  const { act } = standing(campaign, progress);
  const acts = actsOf(campaign);
  const own = runOf(progress);

  // ---- by the log alone
  const area = progress.area;
  const known = area && campaign.areas[area.id];
  if (area && known && !known.town && progress.level !== null && area.level - progress.level > safeZone(progress.level)) {
    say("underLevel", { level: progress.level, area: area.level, over: area.level - progress.level });
  }
  if (own && area && (own.deathsIn[area.id] ?? 0) > 1) say("deaths", { n: own.deathsIn[area.id]! });
  if (own && facts && act !== null) quests(own, facts, act);

  function quests(run: Run, facts: Facts, act: number) {
    const taken = s?.rewards.taken ?? [];
    const open = s?.rewards.open ?? [];
    const missed: NonNullable<Finding["areas"]> = [];
    const been = placesOf(campaign, run.visited);
    for (const { act: name, areas } of campaign.acts) for (const id of areas) {
      const f = facts.areas[id];
      const n = acts.indexOf(name) + 1;
      if (!f || !n || n >= act || !run.splits.some((x) => x.act === name)) continue;
      const rewards: Reward[] = [...(f.quests ?? []).flatMap((q) => facts.quests[q]?.rewards ?? []), ...(f.points ?? []).flatMap((p) => p.gives)];
      const gives = rewards.filter((r) => r.kind === "bonus" || (r.kind === "passive" && !/Respec/.test(r.text.en))).map((r) => r.text);
      const left = gives.filter((t) => {
        // the character's own tree says, where it has any reward; two that give the same tell nothing apart: then the log
        const has = taken.some((x) => same(x, t.en));
        const lacks = taken.length > 0 && open.some((x) => same(x, t.en));
        return has === lacks ? !been.has(id) : lacks;
      });
      if (left.length) missed.push({ id, gives: left });
    }
    if (missed.length) say("quest", { n: missed.length }, { areas: missed });
  }

  if (s) {
    // ---- staying alive
    const shot = s.hits.filter((h) => h.most !== undefined && h.most <= h.hit);
    if (shot.length) say("oneShot", { level: s.enemyLevel, hit: Math.round(Math.max(...shot.map((h) => h.hit))) }, { types: shot.map((h) => h.type) });

    const done = s.penalties.at(-1);
    const elements = s.resists.filter((r) => r.type !== "Chaos");
    const targets = followed ? targetsAt(followed, s.level) : {};
    const least = (r: Snapshot["resists"][number]) => {
      const asked = targets.resist?.[r.type.toLowerCase() as "fire"] ?? null;
      if (r.type === "Chaos") return asked;
      // the last penalty taken: nothing lowers it further, so its cap; before: not below nothing
      return Math.max(asked ?? 0, done && act !== null && act >= done.from ? r.max : 0);
    };
    const low = s.resists.filter((r) => least(r) !== null && r.value < least(r)!);
    const byGuide = low.some((r) => {
      const asked = targets.resist?.[r.type.toLowerCase() as "fire"];
      return asked !== undefined && least(r) === asked;
    });
    if (low.length) say("resist", { value: Math.min(...low.map((r) => r.value)), want: Math.max(...low.map((r) => least(r)!)), ...(byGuide && { asked: "guide" }) }, { types: low.map((r) => r.type) });
    // the penalty the end of this act brings
    const next = afterAct(s, act);
    if (next.by) {
      const after = elements.map((r) => ({ ...r, value: next.of(r) })).filter((r) => r.value < 0 && !low.some((l) => l.type === r.type));
      if (after.length) say("resistNext", { act: acts[act! - 1] ?? "", by: next.by, value: Math.min(...after.map((r) => r.value)) }, { types: after.map((r) => r.type) });
    }
    const short = (kind: "life" | "energyShield" | "suppress" | "mana", has: number | undefined) => {
      const want = targets[kind];
      if (want !== undefined && has !== undefined && has < want) say(kind, { has: Math.round(has), want });
    };
    short("life", s.life);
    short("energyShield", s.energyShield);
    short("suppress", s.suppress);

    // ---- killing
    const damageless = s.review.find((f) => f.code === "mainDisabled" || f.code === "mainNoDamage");
    if (damageless) say("noSkill", { reason: damageless.code === "mainDisabled" ? String(damageless.args[1] ?? "") : "" }, { gems: [String(damageless.args[0] ?? "")] });
    // against the guide's stage on the character, then against itself an act ago
    const guided = againstGuide(s, followed);
    const reach = guided && paceLevel(s, guided.mine, { value: guided.guide, level: s.enemyLevel });
    const then = act === null ? undefined : paces.filter((p) => p.act < act && p.stat === s.damage.stat).at(-1);
    if (guided && reach !== null && s.enemyLevel - reach > safeZone(s.level)) {
      say("damageGuide", { mine: Math.round(guided.mine), guide: Math.round(guided.guide), times: (guided.guide / guided.mine).toFixed(1), level: reach, area: s.enemyLevel, use: guided.use, skill: guided.gem }, { left: guided.left });
    } else if (targets.dps && targets.dps.stat === s.damage.stat && s.damage.value > 0 && s.damage.value < targets.dps.value) {
      say("damageTarget", { has: Math.round(s.damage.value), want: Math.round(targets.dps.value) });
    } else if (then && s.damage.value > 0) {
      const level = paceLevel(s, s.damage.value, then);
      if (s.enemyLevel - level > safeZone(s.level)) say("damage", { act: acts[then.act - 1] ?? "", level, area: s.enemyLevel });
    }

    if ((s.needsAccuracy || targets.accuracyOverLife) && s.accuracy !== undefined && s.accuracy <= s.life) say("accuracy", { has: Math.round(s.accuracy), life: s.life });
    short("mana", s.mana);
    if (targets.manaUses && s.mana !== undefined && s.manaCost && s.mana < targets.manaUses * s.manaCost) {
      say("manaUses", { has: Math.round(s.mana), cost: Math.round(s.manaCost), want: targets.manaUses });
    }

    // ---- the guide's gems
    const worn = s.groups.map((g) => g.gems.map((x) => x.name));
    const has = (gem: string) => worn.some((g) => g.includes(gem));
    const usable = (gem: string) => (followed!.gemLevel(gem) ?? Infinity) <= s.level;
    const stage = stageNow();
    let moved = false;
    if (followed && stage) {
      const links = linksOf(followed, stage);
      const before = followed.guide.stages[followed.guide.stages.indexOf(stage) - 1];
      const main = mainGems(stage, followed.variant)?.clear[0];
      const mainBefore = before ? mainGems(before, followed.variant)?.clear[0] : undefined;
      if (main && mainBefore && main !== mainBefore && !has(main) && has(mainBefore) && usable(main)) {
        moved = true;
        say("stage", {}, { gems: [mainBefore, main] });
      }
      const missing: string[] = [];
      for (const l of links) {
        // the gems worn together that share the most with it
        const best = worn.map((g) => l.gems.filter((x) => g.includes(x))).sort((a, b) => b.length - a.length)[0] ?? [];
        for (const g of l.gems) if (!best.includes(g) && usable(g) && !missing.includes(g)) missing.push(g);
      }
      const left = moved ? missing.filter((g) => g !== main) : missing;
      if (left.length) say("links", { n: left.length }, { gems: left });
    }
    if (s.ready.length) say("gemReady", { n: s.ready.length }, { gems: [...new Set(s.ready)] });

    // ---- too old for where it is: from before the stage, or from before the act before this one
    const old = act !== null && act > 2 ? actFrom(campaign, Math.min(act, acts.length + 1) - 1) : null;
    const from = stage?.from ?? old;
    const mainGem = s.groups.find((g) => g.main)?.gems.find((g) => !g.support);
    if (from !== null && from !== undefined && mainGem?.could && mainGem.could > mainGem.level && mainGem.req < from && !s.ready.length) {
      say("gemLow", { level: mainGem.level, could: mainGem.could, from }, { gems: [mainGem.name] });
    }
    if (old !== null) {
      const weapons = s.items.filter((i) => i.weapon && !i.unique && i.ilvl !== undefined && i.ilvl < old && i.bestLevel > i.baseLevel);
      if (weapons.length && s.skill?.attack) say("weapon", { level: Math.min(...weapons.map((w) => w.ilvl!)), old }, { items: weapons });
      const flasks = s.items.filter((i) => i.flask && !i.unique && (i.sub === "Life" || i.sub === "Mana") && i.baseLevel < old && i.bestLevel > i.baseLevel);
      if (flasks.length) say("flask", { level: Math.max(...flasks.map((f) => f.bestLevel)) }, { items: flasks });
    }

    // ---- Path of Building's own warnings
    const needs = s.review.filter((f) => f.fixCode === "pobRequirements").map((f) => String(f.args[0]));
    if (needs.length) say("needs", { n: needs.length, text: needs[0]! });
    const empty = s.review.find((f) => f.code === "slotEmpty")?.args[0] as string[] | undefined;
    if (empty?.length) say("empty", { n: empty.length }, { slots: empty });
    const dead = s.review.filter((f) => f.code === "supportDead").map((f) => String(f.args[0]));
    if (dead.length) say("deadSupport", { n: dead.length }, { gems: dead });

    // ---- the tree: a level gives a point each, whatever the quests gave
    const points = s.level - 1 - s.passives.used;
    if (points > 0) say("points", { n: points }, { passives: followed && stage ? treeOf(followed, stage).filter((n) => !s.passives.names.includes(n)) : [] });
    if (followed && stage) {
      const past = followed.guide.stages.slice(0, followed.guide.stages.indexOf(stage));
      const wants = new Set<string>();
      for (const x of past) {
        for (const p of shownIn(x.passives, followed.variant)) p.drop?.forEach((n) => wants.delete(n));
        for (const n of treeOf(followed, x)) wants.add(n);
      }
      // what the stage it is in refunds may be gone already
      for (const p of shownIn(stage.passives, followed.variant)) p.drop?.forEach((n) => wants.delete(n));
      const left = [...wants].filter((n) => !s.passives.names.includes(n));
      if (left.length) say("tree", { n: left.length }, { passives: left });
      const taken = followed.guide.ascend.filter((a) => a.stage && past.some((x) => x.id === a.stage));
      const due = taken.flatMap((a, i) => a.names.filter((n) => !taken.slice(i + 1).some((b) => b.drop?.includes(n))));
      const untaken = due.filter((n) => !s.passives.names.includes(n));
      if (untaken.length) say("ascend", { n: untaken.length }, { passives: untaken });
    }
    if (!out.some((f) => f.kind === "ascend") && s.passives.ascendancy === 0 && act !== null && facts) {
      const first = firstTrial(campaign, facts);
      if (first && act > first) say("ascend", { n: 0, act: acts[first - 1]! });
    }
  }
  return out.sort((a, b) => RANK[a.kind][0] - RANK[b.kind][0]);

  function stageNow() {
    return followed?.guide.stages.find((x) => x.id === followed.stage);
  }
}

/** The number of the act a character can first ascend in: the Labyrinth's plaza's, the first trial's in Path of Exile 2. */
function firstTrial(campaign: Campaign, facts: Facts): number | null {
  const acts = actsOf(campaign);
  const gives = (id: string) => (facts.areas[id]?.quests ?? []).some((q) => facts.quests[q]?.rewards?.some((r) => r.kind === "trial"));
  const id = campaign.game === "poe1" ? PLAZA : campaign.acts.flatMap((a) => a.areas).find(gives);
  const n = id ? acts.indexOf(campaign.areas[id]?.act ?? "") + 1 : 0;
  return n || null;
}

// ---- which of it is said

/** What the player was told and asked not to be told, kept for a character. A kind is said once a stage. */
export interface Memory {
  said: Partial<Record<Kind, string>>;
  dismissed: Partial<Record<Kind, string>>;
  /** Until when (ms). */
  snoozed: Partial<Record<Kind, number>>;
}

export const emptyMemory = (): Memory => ({ said: {}, dismissed: {}, snoozed: {} });
export const SNOOZE = 30 * 60_000;

/** What shows on the page: not what was dismissed for this stage, nor what sleeps. */
export const shownOf = (findings: Finding[], memory: Memory, stage: string, now: number): Finding[] =>
  findings.filter((f) => memory.dismissed[f.kind] !== stage && (memory.snoozed[f.kind] ?? 0) <= now);

/** What is said over the game now, if anything: the most dangerous not said at this stage yet, hints left to the page. */
export const toSay = (findings: Finding[], memory: Memory, stage: string, now: number, quiet: boolean): Finding | null =>
  quiet ? null : (shownOf(findings, memory, stage, now).find((f) => f.severity !== "hint" && memory.said[f.kind] !== stage) ?? null);

/** How long after going into an area something may be said, and how long it stays: a fight is further in. */
export const SAY_WITHIN = 90_000;
export const SAY_FOR = 45_000;

/** Whether nothing is said where the player is, where one goes for an act's last boss: the area the game marks with it in
 * Path of Exile 2; in Path of Exile 1, which marks none, one with a boss and no way on but back, or on to the next act.
 * (Most areas have a boss of some kind: those are met further in.) */
export function isQuiet(facts: Facts | undefined, campaign: Campaign, at: string | undefined): boolean {
  const id = areaOf(campaign, at ?? "");
  const f = facts?.areas[id];
  if (campaign.game === "poe2") return !!f?.points?.some((p) => p.icon === "ActBoss");
  if (!f?.bosses?.length) return false;
  const act = campaign.acts.find((a) => a.act === campaign.areas[id]?.act)?.areas ?? [];
  // no way to an area of the act met after it
  return !f.to.some((x) => act.indexOf(x) > act.indexOf(id) && !campaign.areas[x]!.town);
}

/** How long what was solved is said on the page. */
export const SOLVED_FOR = 3 * 60_000;

/** The kinds found before that a new look no longer finds. */
export const solvedOf = (before: Finding[], after: Finding[]): Kind[] => before.map((f) => f.kind).filter((k) => !after.some((f) => f.kind === k));

/** The trade site's search for accessories a character of `level` can wear, the most of the resistances lacking first. */
export const resistSearch = (types: DamageType[], level: number) => ({
  query: {
    status: { option: "securable" },
    stats: [{ type: "weight", filters: types.map((x) => ({ id: `pseudo.pseudo_total_${x.toLowerCase()}_resistance`, value: { weight: 1 } })) }],
    filters: {
      type_filters: { filters: { category: { option: "accessory" }, rarity: { option: "nonunique" } } },
      req_filters: { filters: { lvl: { max: level } } },
    },
  },
  sort: { "statgroup.0": "desc" },
});
