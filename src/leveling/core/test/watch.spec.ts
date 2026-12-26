import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Campaign } from "../campaign";
import type { Facts } from "../facts";
import type { LogEvent } from "../log";
import { advance, emptyProgress, IDLE, type Progress } from "../progress";
import { afterAct, againstGuide, APART, dueWhy, emptyMemory, type Finding, findingsOf, type Followed, guideWork, isQuiet, isStale, type Kind, type Look, NEVER_ASKED, outdated, paceLevel, SETTLE, type Snapshot, SNOOZE, shownOf, solvedOf, standing, targetsAt, toSay, type WatchedGuide, wayOf, withPace } from "../watch";
import refs from "../../data/builds-ref.json";
import type { Build } from "../builds";
import facts1 from "../../data/facts-poe1.json";
import facts2 from "../../data/facts-poe2.json";
import poe1 from "../../data/poe1.json";
import poe2 from "../../data/poe2.json";
import one from "../../testdata/watch-poe1.json";
import two from "../../testdata/watch-poe2.json";

// The snapshots are Path of Building's own answers for a made-up character of each game (tests/watch.rs, WATCH_FIXTURES=1).
const P1 = { campaign: poe1 as unknown as Campaign, facts: facts1 as unknown as Facts, snapshot: one as unknown as Snapshot };
const P2 = { campaign: poe2 as unknown as Campaign, facts: facts2 as unknown as Facts, snapshot: two as unknown as Snapshot };

const MIN = 60_000;
/** A run of a character through `areas`, a minute each, at `level` in the end. */
function played(campaign: Campaign, areas: string[], level: number, more: LogEvent[] = []): Progress {
  const at = (i: number) => 1_000_000_000_000 + i * MIN;
  const go = (id: string, i: number): LogEvent => ({ kind: "area", at: at(i), id, level: campaign.areas[id]?.level ?? 83, seed: i });
  const events: LogEvent[] = [go(areas[0]!, 0), { kind: "level", at: at(0) + 1, name: "Tester", className: "Witch", level: 2 }];
  areas.slice(1).forEach((id, i) => events.push(go(id, i + 1)));
  events.push({ kind: "level", at: at(areas.length - 1) + 2, name: "Tester", className: "Witch", level });
  return advance(emptyProgress(), [...events, ...more], campaign);
}
/** The first areas of each act, in order. */
const upTo = (campaign: Campaign, act: string, last?: string) => {
  const acts = campaign.acts.map((a) => a.act);
  const before = campaign.acts.slice(0, acts.indexOf(act) + 1).flatMap((a) => a.areas.filter((id) => !campaign.areas[id]!.town));
  return last ? before.slice(0, before.indexOf(last) + 1) : before;
};
const look = (g: typeof P1, progress: Progress, change: Partial<Snapshot> = {}, more: Partial<Look> = {}): Look => ({
  campaign: g.campaign,
  facts: g.facts,
  progress,
  snapshot: { ...g.snapshot, ...change },
  followed: null,
  paces: [],
  ...more,
});
const kinds = (l: Look) => findingsOf(l).map((f) => f.kind);
const find = (l: Look, kind: Kind) => findingsOf(l).find((f) => f.kind === kind);
const resists = (g: typeof P1, value: number) => g.snapshot.resists.map((r) => ({ ...r, value: Math.min(value, 75), total: value, max: 75 }));

test("where the character is: its act, and past the campaign", () => {
  expect(standing(P1.campaign, played(P1.campaign, upTo(P1.campaign, "5"), 41)).act).toBe(5);
  // back in an act before: still where it got to
  expect(standing(P1.campaign, played(P1.campaign, [...upTo(P1.campaign, "5"), "1_1_2"], 41)).act).toBe(5);
  expect(standing(P2.campaign, played(P2.campaign, upTo(P2.campaign, "3"), 36)).act).toBe(3);
  expect(standing(P2.campaign, played(P2.campaign, [...upTo(P2.campaign, "6"), "G_Endgame_Town"], 66)).act).toBe(7);
  // an area of an old log the campaign has no more: still the act it got to
  expect(standing(P2.campaign, played(P2.campaign, ["G1_1", "P1_1"], 54)).act).toBe(1);
  // the same place under the story's other id
  expect(standing(P2.campaign, played(P2.campaign, ["G1_1", "G2_8a"], 25)).act).toBe(2);
});

test("the account is asked at moments of play only, apart, and not while the site refuses", () => {
  const c = P1.campaign;
  const p = played(c, ["1_1_1", "1_1_town", "1_1_2"], 5);
  const entered = p.area!.at;
  const t = entered + SETTLE;
  expect(dueWhy(c, p, entered, NEVER_ASKED, APART, entered + 1)).toBe(null);
  expect(dueWhy(c, p, entered, NEVER_ASKED, APART, t)).toBe("first");
  expect(dueWhy(c, p, entered, NEVER_ASKED, APART, entered + IDLE + 1)).toBe(null);
  expect(dueWhy(c, p, entered, { ...NEVER_ASKED, notBefore: t + 1 }, APART, t)).toBe(null);
  const asked = { at: entered - APART, level: 5, act: 1, notBefore: 0 };
  // left the town since
  expect(dueWhy(c, p, entered, asked, APART, t)).toBe("gear");
  expect(dueWhy(c, p, entered, { ...asked, level: 4 }, APART, t)).toBe("level");
  expect(dueWhy(c, p, entered, { ...asked, act: 0 }, APART, t)).toBe("act");
  // too soon; and nowhere new since it was asked
  expect(dueWhy(c, p, entered, { ...asked, at: t - APART + 1, level: 4 }, APART, t)).toBe(null);
  expect(dueWhy(c, p, entered, { ...asked, at: t, level: 4 }, APART, t + APART)).toBe(null);
  // nothing changed: not asked
  const q = played(c, ["1_1_1", "1_1_2", "1_1_3"], 5);
  expect(dueWhy(c, q, q.area!.at, { ...asked, at: q.area!.at - APART }, APART, q.area!.at + SETTLE)).toBe(null);
  // no character named yet
  expect(dueWhy(c, { ...p, character: null }, entered, NEVER_ASKED, APART, t)).toBe(null);
});

test("a snapshot the account has not caught up with is said to be old", () => {
  expect(isStale(P1.snapshot, played(P1.campaign, ["1_1_1"], 42))).toBe(true);
  expect(isStale(P1.snapshot, played(P1.campaign, ["1_1_1"], 41))).toBe(false);
});

test("what a snapshot says is withdrawn at the next level or act, when nothing newer comes of itself", () => {
  const p = played(P1.campaign, ["1_1_1"], 41);
  expect(outdated({ level: 41, act: 1 }, p, 1, true)).toBe(false);
  expect(outdated({ level: 40, act: 1 }, p, 1, true)).toBe(true);
  expect(outdated({ level: 41, act: 1 }, p, 2, true)).toBe(true);
  // an area of no act: not known to be another
  expect(outdated({ level: 41, act: 1 }, p, null, true)).toBe(false);
  // an account that answers will say
  expect(outdated({ level: 40, act: 1 }, p, 2, false)).toBe(false);
});

test("the guides' way: refunds gone, masteries after their stage's passives; each main skill in its own links", () => {
  const route = { taken: { start: { a: [1, 2, 3], b: [4], c: [2] }, rich: {} }, refunded: { start: { b: [2, 3] }, rich: {} }, masteries: { start: { a: [[9, 1]], b: [[9, 1], [8, 5]], c: [[8, 5]] }, rich: {} } } as unknown as Parameters<typeof wayOf>[1];
  const guide = { stages: ["a", "b", "c"].map((id) => ({ id })) } as unknown as Parameters<typeof wayOf>[0];
  expect(wayOf(guide, route, "a", "start")).toEqual([1, 2, 3, [9, 1]]);
  expect(wayOf(guide, route, "b", "start")).toEqual([1, [9, 1], 4, [8, 5]]);
  // a mastery refunded later is not taken on the way there
  expect(wayOf(guide, route, "c", "start")).toEqual([1, 4, [8, 5], 2]);

  // the guides shipped: every stage of either variant says what to calculate, no passive twice, none it refunded
  const guides = ["poe1", "poe2"].flatMap((game) => {
    const folder = join(import.meta.dir, "../../../../guides", game);
    return readdirSync(folder).map((f) => JSON.parse(readFileSync(join(folder, f), "utf8")) as Build);
  });
  const arrows = guides.find((g) => g.id === "poe1-deadeye-one-arrow-three-links")!;
  const ice = guides.find((g) => g.id === "poe2-deadeye-ice-shot")!;
  for (const g of guides) for (const variant of ["start", "rich"] as const) for (const s of g.stages) {
    const ref = refs[g.game as "poe1" | "poe2"];
    const route = ref.routes[g.id as never] as unknown as Parameters<typeof wayOf>[1];
    const way = wayOf(g as never, route, s.id, variant);
    expect(new Set(way.map(String)).size).toBe(way.length);
    for (const id of route.refunded[variant][s.id] ?? []) expect(way).not.toContain(id);
    const work = guideWork({ guide: g as unknown as WatchedGuide, variant, stage: s.id, gemLevel: () => 1, way })!;
    for (const m of work.mains) expect(m.links[0]).toContain(m.gem);
  }
  const maps = guideWork({ guide: arrows as unknown as WatchedGuide, variant: "start", stage: "maps", gemLevel: () => 1, way: [] })!;
  expect(maps.mains.map((m) => m.links[0]![0])).toEqual(["Elemental Hit of the Spectrum", "Tornado Shot"]);
  expect(maps.mains[1]!.links.slice(1)).toEqual(maps.mains[0]!.links.slice(1));
  // one that has a link of its own keeps the others whole
  const act2 = guideWork({ guide: ice as unknown as WatchedGuide, variant: "start", stage: "act2", gemLevel: () => 1, way: [] })!;
  expect(act2.mains.map((m) => m.links.slice(0, 2).map((l) => l[0]))).toEqual([["Ice Shot", "Snipe"], ["Snipe", "Ice Shot"]]);
});

test("resistances: below nothing now, below nothing after the act, at the cap in maps", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  expect(kinds(look(P1, five, { resists: resists(P1, 30) }))).not.toContain("resistNext");
  const next = find(look(P1, five, { resists: resists(P1, 20) }), "resistNext")!;
  expect(next.args).toEqual({ act: "5", by: -30, value: -10 });
  expect(next.types).toEqual(["Fire", "Cold", "Lightning"]);
  // chaos falls with the others in Path of Exile 1 only
  const chaos = { ...P1.snapshot.resists.find((r) => r.type === "Chaos")!, value: 20, total: 20, max: 75 };
  expect(afterAct(P1.snapshot, 5).of(chaos)).toBe(-10);
  expect(afterAct(P2.snapshot, 3).of(chaos)).toBe(20);
  // over the cap counts against the next penalty
  expect(kinds(look(P1, five, { resists: resists(P1, 120) }))).not.toContain("resistNext");
  // Act 4 ends with no penalty
  expect(kinds(look(P1, played(P1.campaign, upTo(P1.campaign, "4"), 38), { resists: resists(P1, 0) }))).not.toContain("resistNext");
  const low = find(look(P1, five, { resists: resists(P1, -5) }), "resist")!;
  expect(low).toMatchObject({ severity: "danger", args: { value: -5, want: 0 }, types: ["Fire", "Cold", "Lightning"] });
  // the campaign done: the cap
  const maps = played(P1.campaign, [...upTo(P1.campaign, "10"), "2_11_endgame_town"], 70);
  expect(find(look(P1, maps, { resists: resists(P1, 60), penalty: -60 }), "resist")!.args).toEqual({ value: 60, want: 75 });
  expect(kinds(look(P1, maps, { resists: resists(P1, 80), penalty: -60 }))).not.toContain("resist");
  // Path of Exile 2 has a penalty each act
  const three = played(P2.campaign, upTo(P2.campaign, "3"), 36);
  expect(find(look(P2, three, { resists: resists(P2, 5) }), "resistNext")!.args).toEqual({ act: "3", by: -10, value: -5 });
});

test("one hit of a boss that kills comes first", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  const l = look(P1, five, { hits: [{ type: "Fire", hit: 300.4, most: 250 }, { type: "Cold", hit: 300, most: 700 }, { type: "Chaos", hit: 120 }] });
  expect(findingsOf(l)[0]).toMatchObject({ kind: "oneShot", severity: "danger", types: ["Fire"], args: { hit: 300, level: 43 } });
});

test("the damage is held against the character's own of the act before, by a monster's life", () => {
  const s = P1.snapshot;
  const life = s.monsterLife;
  const four = [{ act: 4, stat: s.damage.stat, value: s.damage.value, level: 33 }];
  // the same damage: as fast at the same level only
  expect(paceLevel(s, s.damage.value, four[0]!)).toBe(33);
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  expect(find(look(P1, five, {}, { paces: four }), "damage")!.args).toEqual({ act: "4", level: 33, area: 43 });
  // grown as a monster's life did
  const grown = { damage: { ...s.damage, value: (s.damage.value * life[42]!) / life[32]! } };
  expect(kinds(look(P1, five, grown, { paces: four }))).not.toContain("damage");
  // within the levels the game forgives (3, and one every 16)
  const near = { damage: { ...s.damage, value: (s.damage.value * life[37]!) / life[32]! } };
  expect(kinds(look(P1, five, near, { paces: four }))).not.toContain("damage");
  // read from another stat, or nothing before: not judged
  expect(kinds(look(P1, five, {}, { paces: [{ ...four[0]!, stat: "FullDPS" }] }))).not.toContain("damage");
  expect(kinds(look(P1, five))).not.toContain("damage");
  // the last of an act is kept
  expect(withPace(four, s, 4)).toEqual([{ act: 4, stat: s.damage.stat, value: s.damage.value, level: 43 }]);
  expect(withPace(four, s, null)).toBe(four);
});

const GUIDE = {
  stages: [
    { id: "start", from: 1, acts: ["1", "2"], main: [{ clear: "Fireball" }], links: [{ gems: ["Fireball", "Added Lightning Damage"] }], passives: [{ names: ["Heart and Soul"] }] },
    { id: "arc", from: 28, acts: ["3", "4", "5"], main: [{ clear: "Arc", boss: "Fireball" }], links: [{ gems: ["Arc", "Added Lightning Damage", "Spell Echo"] }, { gems: ["Clarity"], optional: true }, { gems: ["Wrath"], only: "rich" }], passives: [{ names: ["Quick Recovery"] }] },
  ],
  ascend: [{ names: ["Bastion of Elements"], stage: "start" }],
} as unknown as WatchedGuide;
const LEVELS: Record<string, number> = { Fireball: 1, Arc: 12, "Added Lightning Damage": 8, "Spell Echo": 38, Wrath: 24, Clarity: 10 };
const following = (stage: string, variant: "start" | "rich" = "start"): Followed => ({ guide: GUIDE, variant, stage, gemLevel: (n) => LEVELS[n], way: [7, 9] });

test("the damage is held against the guide's stage on the same character first", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  // Path of Building's own numbers for the guide "one": five times as much, more with its passives
  const f: Followed = { guide: { stages: [{ id: "one", from: 1, acts: ["5"], links: [{ gems: ["Fireball", "Added Lightning Damage"] }], passives: [] }], ascend: [] }, variant: "start", stage: "one", gemLevel: () => 1, way: [] };
  const g = P1.snapshot.guide!.mains[0]!;
  const only = (...mains: (typeof g)[]) => ({ guide: { stage: "one", mains } });
  const behind = look(P1, five, {}, { followed: f });
  const found = find(behind, "damageGuide")!;
  expect(found.args).toMatchObject({ mine: Math.round(g.mine.value), guide: Math.round(g.tree.value), times: "6.5", area: 43, use: "clear", skill: "Fireball" });
  expect(found.args.level).toBeLessThan(43 - 5);
  // one of the two at most, the guide's before the character's own past
  const past = [{ act: 4, stat: P1.snapshot.damage.stat, value: P1.snapshot.damage.value, level: 33 }];
  expect(kinds({ ...behind, paces: past }).filter((k) => k.startsWith("damage"))).toEqual(["damageGuide"]);
  // as good as the guide's: its own past is still looked at
  const even = only({ ...g, mine: { ...g.mine, value: g.tree.value } });
  expect(kinds(look(P1, five, even, { followed: f })).filter((k) => k.startsWith("damage"))).toEqual([]);
  expect(kinds(look(P1, five, even, { followed: f, paces: past })).filter((k) => k.startsWith("damage"))).toEqual(["damage"]);
  // calculated for another stage, no damage of its own, or another kind of damage: not compared
  expect(kinds(look(P1, five, { guide: { stage: "two", mains: [g] } }, { followed: f }))).not.toContain("damageGuide");
  expect(kinds(look(P1, five, only({ ...g, mine: { ...g.mine, value: 0 } }), { followed: f }))).not.toContain("damageGuide");
  expect(kinds(look(P1, five, only({ ...g, mine: { ...g.mine, stat: "FullDPS" } }), { followed: f }))).not.toContain("damageGuide");
});

test("the damage: the main skill the furthest behind, without what the character cannot use", () => {
  const f = following("arc");
  const deals = (value: number, left: string[] = []) => ({ stat: "CombinedDPS", value, left });
  const mine = { stat: "CombinedDPS", value: 100, done: true };
  const guide = (clear: number, boss: number) => ({ ...P1.snapshot, guide: { stage: "arc", mains: [{ use: "clear" as const, gem: "Arc", mine, skills: deals(clear), tree: deals(0) }, { use: "boss" as const, gem: "Fireball", mine, skills: deals(boss, ["Wrath"]), tree: deals(0) }] } });
  expect(againstGuide(guide(300, 900), f)).toEqual({ use: "boss", gem: "Fireball", mine: 100, guide: 900, left: ["Wrath"] });
  // the skill for bosses out of the character's reach: the other alone; both: nothing
  expect(againstGuide(guide(300, 0), f)).toMatchObject({ use: "clear", guide: 300 });
  expect(againstGuide(guide(0, 0), f)).toBe(null);
  // main skills not marked: nothing is calculated, and the skill is not said to have changed
  const unmarked: Followed = { ...f, guide: { ...GUIDE, stages: GUIDE.stages.map(({ main: _, ...s }) => s) } };
  expect(guideWork(unmarked)).toBe(null);
  expect(kinds(look(P1, played(P1.campaign, upTo(P1.campaign, "5"), 41), {}, { followed: unmarked }))).not.toContain("stage");
});

test("the guide moved on and the character did not", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  const l = look(P1, five, {}, { followed: following("arc") });
  expect(find(l, "stage")!.gems).toEqual(["Fireball", "Arc"]);
  expect(find(l, "links")!.gems).toEqual(["Added Lightning Damage", "Spell Echo"].filter((g) => findingsOf(l).find((f) => f.kind === "links")!.gems!.includes(g)));
  expect(find(l, "tree")!.passives).toEqual(["Heart and Soul"]);
  expect(find(l, "ascend")!.passives).toEqual(["Bastion of Elements"]);
  // a point to spend, and where the guide puts it
  expect(find(l, "points")).toMatchObject({ args: { n: 40 }, passives: ["Quick Recovery"] });
  // the variant with currency has its own
  expect(find(look(P1, five, {}, { followed: following("arc", "rich") }), "links")!.gems).toContain("Wrath");
  // a gem it cannot use yet is not asked for
  const young = look(P1, five, { level: 30 }, { followed: following("arc") });
  expect(find(young, "links")?.gems ?? []).not.toContain("Spell Echo");
  // what Path of Building is asked: no optional link, only the variant's, the passives of its way
  expect(guideWork(following("arc"))).toEqual({ stage: "arc", mains: [
    { use: "clear", gem: "Arc", links: [["Arc", "Added Lightning Damage", "Spell Echo"]] },
    // the skill for bosses leads no link: in the first's sockets
    { use: "boss", gem: "Fireball", links: [["Fireball", "Added Lightning Damage", "Spell Echo"]] },
  ], way: [7, 9] });
  // at the guide's own stage: nothing to say of its gems
  expect(kinds(look(P1, five, {}, { followed: following("start") }))).not.toContain("links");
  expect(kinds(look(P1, five, {}, { followed: following("start") }))).not.toContain("stage");
  // what the guide asks for, only where it says so
  const asks = { ...GUIDE, stages: GUIDE.stages.map((s) => ({ ...s, targets: { life: 900, resist: { fire: 60 } } })) };
  const strict = look(P1, five, {}, { followed: { ...following("arc"), guide: asks } });
  expect(find(strict, "life")!.args).toEqual({ has: P1.snapshot.life, want: 900 });
  expect(find(strict, "resist")!.args.want).toBe(60);
});

test("what the guide asks for holds by a stage's end, and only what it says", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  const [one, two] = GUIDE.stages;
  const guide: WatchedGuide = { ...GUIDE, stages: [{ ...one!, to: 28, targets: { resist: { fire: 30 }, suppress: 20 } }, { ...two!, to: 45, targets: { resist: { cold: 75 }, mana: 60, manaUses: 5, energyShield: 50, dps: { value: 1e9, stat: P1.snapshot.damage.stat } } }] };
  const f: Followed = { ...following("arc"), guide };
  expect(targetsAt(f, 41)).toEqual({ resist: { fire: 30 }, suppress: 20 });
  expect(targetsAt(f, 45)).toMatchObject({ resist: { fire: 30, cold: 75 }, suppress: 20, mana: 60 });
  const at = (change: Partial<Snapshot>) => look(P1, five, { resists: resists(P1, 40), suppress: 10, mana: 50, energyShield: 0, ...change }, { followed: f });
  expect(find(at({}), "suppress")!.args).toEqual({ has: 10, want: 20 });
  // the stage it is in still has time
  for (const kind of ["resist", "mana", "energyShield", "damageTarget"] as const) expect(kinds(at({}))).not.toContain(kind);
  expect(find(at({ level: 45 }), "resist")).toMatchObject({ types: ["Cold"], args: { want: 75 } });
  expect(find(at({ level: 45 }), "mana")!.args).toEqual({ has: 50, want: 60 });
  expect(find(at({ level: 45 }), "energyShield")!.args).toEqual({ has: 0, want: 50 });
  expect(kinds(at({ level: 45 }))).toContain("damageTarget");
  // 50 mana is five uses of 10, not of 11
  expect(kinds(at({ level: 45, manaCost: 10 }))).not.toContain("manaUses");
  expect(find(at({ level: 45, manaCost: 11 }), "manaUses")!.args).toEqual({ has: 50, cost: 11, want: 5 });
  // a guide that asks for less does not lower the cap past the campaign, and says so when it is its number
  expect(find(at({ level: 45 }), "resist")!.args.asked).toBe("guide");
  const maps = played(P1.campaign, [...upTo(P1.campaign, "10"), "2_11_endgame_town"], 70);
  expect(find(look(P1, maps, { resists: resists(P1, 40) }, { followed: f }), "resist")!.args.want).toBe(75);
  // Path of Building has no number for it: not judged
  expect(kinds(at({ suppress: undefined }))).not.toContain("suppress");
  // passives refunded, and one the amulet gives
  const later: WatchedGuide = { stages: [{ ...one!, passives: [{ names: ["Heart and Soul"], anoint: true }] }, two!, { ...two!, id: "end" }], ascend: [{ names: ["A", "B"], stage: "start" }, { names: ["C"], stage: "arc", drop: ["A"] }] };
  const end = look(P1, five, {}, { followed: { ...f, guide: later, stage: "end" } });
  expect(find(end, "ascend")!.passives).toEqual(["B", "C"]);
  expect(find(end, "tree")!.passives).toEqual(["Quick Recovery"]);
  const refunds: WatchedGuide = { ...later, stages: [one!, two!, { ...two!, id: "end", passives: [{ names: ["C"], drop: ["Heart and Soul"] }] }] };
  expect(find(look(P1, five, {}, { followed: { ...f, guide: refunds, stage: "end" } }), "tree")!.passives).toEqual(["Quick Recovery"]);
});

test("accuracy above life, where a passive or the guide needs it", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  const life = P1.snapshot.life;
  expect(find(look(P1, five, { needsAccuracy: true, accuracy: life }), "accuracy")!.args).toEqual({ has: life, life });
  expect(kinds(look(P1, five, { needsAccuracy: true, accuracy: life + 1 }))).not.toContain("accuracy");
  expect(kinds(look(P1, five, { needsAccuracy: false, accuracy: 1 }))).not.toContain("accuracy");
  const guide = { ...GUIDE, stages: GUIDE.stages.map((x) => ({ ...x, targets: { accuracyOverLife: true } })) };
  expect(kinds(look(P1, five, { accuracy: 1 }, { followed: { ...following("arc"), guide } }))).toContain("accuracy");
});

test("what is too old for the act", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  // a level 3 wand of a spell's character is no fault; an attack's is
  expect(kinds(look(P1, five))).not.toContain("weapon");
  const attack = look(P1, five, { skill: { name: "Cleave", attack: true, disabled: false } });
  expect(find(attack, "weapon")!.items!.map((i) => i.base)).toEqual(["Driftwood Wand"]);
  // the gem's level asks for less than Act 4 starts at, and it could be higher
  expect(find(look(P1, five), "gemLow")).toMatchObject({ gems: ["Fireball"], args: { level: 5, could: 12 } });
  expect(kinds(look(P1, played(P1.campaign, upTo(P1.campaign, "2"), 18)))).not.toContain("gemLow");
  const flask = { slot: "Flask 1", name: "", base: "Medium Life Flask", type: "Flask", sub: "Life", weapon: false, flask: true, unique: false, baseLevel: 3, bestLevel: 36 };
  expect(find(look(P1, five, { items: [flask] }), "flask")!.args.level).toBe(36);
  expect(kinds(look(P1, five, { items: [{ ...flask, unique: true }, { ...flask, baseLevel: 36 }, { ...flask, sub: "Utility" }] }))).not.toContain("flask");
});

test("rewards left in the acts before, by the log and by Path of Exile 2's own tree", () => {
  const all = upTo(P1.campaign, "3");
  const skippedLate = ["1_4_1", "1_5_1", "1_5_2"];
  const skipped = played(P1.campaign, all.filter((id) => id !== "1_1_4_0"), 30);
  const f = findingsOf({ ...look(P1, skipped), snapshot: null }).find((x) => x.kind === "quest")!;
  expect(f.areas!.map((a) => a.id)).toEqual(["1_1_4_0"]);
  expect(f.areas![0]!.gives[0]!.en).toBe("1 Passive Skill Points");
  expect(findingsOf({ ...look(P1, played(P1.campaign, all, 30)), snapshot: null }).map((x) => x.kind)).not.toContain("quest");
  // the second Deshar is the first's place, and an area the campaign has no more is never missed
  const again = upTo(P2.campaign, "3").map((id) => (id === "G2_8" ? "G2_8a" : id));
  expect(findingsOf({ ...look(P2, played(P2.campaign, again, 36)), snapshot: null }).map((x) => x.kind)).not.toContain("quest");
  // Beira's area never seen, but the character has her reward
  const three = upTo(P2.campaign, "3").filter((id) => id !== "G1_2");
  expect(find(look(P2, played(P2.campaign, three, 36)), "quest")?.areas?.map((a) => a.id) ?? []).not.toContain("G1_2");
  // been to every area: Candlemass's is left on the tree
  expect(find(look(P2, played(P2.campaign, upTo(P2.campaign, "3"), 36)), "quest")!.areas!.map((a) => a.id)).toContain("G1_15");
  // a log that starts after its first area does not say where it has been: nothing is missed by it
  const late = findingsOf({ ...look(P1, played(P1.campaign, skippedLate, 41)), snapshot: null }).map((x) => x.kind);
  expect(late).not.toContain("quest");
  // no reward known of the character: the log alone, and it went everywhere
  expect(kinds(look(P2, played(P2.campaign, upTo(P2.campaign, "3"), 36), { rewards: { taken: [], open: P2.snapshot.rewards.open } }))).not.toContain("quest");
});

test("without an account: the level for the area, and deaths in one place", () => {
  const c = P1.campaign;
  const at = 1_000_000_000_000 + 10 * MIN;
  const p = played(c, ["1_1_1", "1_2_1"], 8, [{ kind: "slain", at, name: "Tester" }, { kind: "slain", at: at + 1, name: "Tester" }]);
  const l = { ...look(P1, p), snapshot: null };
  // Act 1's rewards were passed by too
  expect(findingsOf(l).map((f) => f.kind)).toEqual(["underLevel", "deaths", "quest"]);
  expect(find(l, "underLevel")!.args).toEqual({ level: 8, area: 13, over: 5 });
  expect(find(l, "deaths")!.args).toEqual({ n: 2 });
  expect(findingsOf({ ...look(P1, played(c, ["1_1_1", "1_1_2"], 10)), snapshot: null })).toEqual([]);
});

test("ascending: once the act of the first trial is over", () => {
  expect(kinds(look(P1, played(P1.campaign, upTo(P1.campaign, "3"), 33)))).not.toContain("ascend");
  expect(find(look(P1, played(P1.campaign, upTo(P1.campaign, "4"), 38)), "ascend")!.args.act).toBe("3");
  expect(find(look(P2, played(P2.campaign, upTo(P2.campaign, "3"), 36)), "ascend")!.args.act).toBe("2");
});

test("said once a stage, the worst first, not in an area with a boss; dismissed for the stage, asleep for a while", () => {
  const five = played(P1.campaign, upTo(P1.campaign, "5"), 41);
  const list = findingsOf(look(P1, five, { resists: resists(P1, -5), hits: [{ type: "Fire", hit: 300, most: 250 }] }));
  const memory = emptyMemory();
  expect(toSay(list, memory, "arc", 0, true)).toBe(null);
  expect(toSay(list, memory, "arc", 0, false)!.kind).toBe("oneShot");
  memory.said.oneShot = "arc";
  expect(toSay(list, memory, "arc", 0, false)!.kind).toBe("resist");
  // another stage: said again
  expect(toSay(list, memory, "maps", 0, false)!.kind).toBe("oneShot");
  memory.dismissed.resist = "arc";
  expect(shownOf(list, memory, "arc", 0).map((f) => f.kind)).not.toContain("resist");
  expect(shownOf(list, memory, "maps", 0).map((f) => f.kind)).toContain("resist");
  memory.snoozed.oneShot = SNOOZE;
  expect(shownOf(list, memory, "maps", SNOOZE - 1).map((f) => f.kind)).not.toContain("oneShot");
  expect(shownOf(list, memory, "maps", SNOOZE).map((f) => f.kind)).toContain("oneShot");
  // a hint never goes over the game
  const hint = list.filter((f: Finding) => f.severity === "hint");
  expect(hint.length).toBeGreaterThan(0);
  expect(toSay(hint, emptyMemory(), "arc", 0, false)).toBe(null);
  // Merveil's, Malachai's, both Kitavas', Candlemass's; not a town, nor an area on the way with a boss in it
  for (const id of ["1_1_11_2", "1_4_6_3", "1_5_8", "2_10_8"]) expect([id, isQuiet(P1.facts, P1.campaign, id)]).toEqual([id, true]);
  for (const id of ["1_5_town", "1_5_2", "1_1_2"]) expect([id, isQuiet(P1.facts, P1.campaign, id)]).toEqual([id, false]);
  for (const id of ["G1_15", "G2_12", "G3_17", "G4_11_2", "G5_16", "G6_6_2"]) expect([id, isQuiet(P2.facts, P2.campaign, id)]).toEqual([id, true]);
  // Path of Exile 2 marks one an act: every other area is said in, one with a boss and no way on too
  expect(P2.campaign.acts.map((a) => a.areas.filter((id) => isQuiet(P2.facts, P2.campaign, id)).length)).toEqual([1, 1, 1, 1, 1, 1]);
  expect(solvedOf(list, list.filter((f) => f.kind !== "resist"))).toEqual(["resist"]);
});
