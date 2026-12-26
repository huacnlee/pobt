import { expect, test } from "bun:test";
import type { Campaign } from "../campaign";
import { actRoute, lastingIn, layRoute, nextOf, planAct, STATION, stationOf } from "../act-route";
import { areaLinks, type Facts, marksOf, missedBefore, questsIn, questsOfAct, REWARDS, rewardsIn } from "../facts";
import { type GuideFile, laterGuides } from "../guide";
import { NOTE_MAX, readPreset, writePreset } from "../presets";
import facts1 from "../../data/facts-poe1.json";
import facts2 from "../../data/facts-poe2.json";
import guide1 from "../../data/guide-poe1.json";
import guide2 from "../../data/guide-poe2.json";
import poe1 from "../../data/poe1.json";
import poe2 from "../../data/poe2.json";

const GAMES = [
  { campaign: poe1 as Campaign, facts: facts1 as unknown as Facts, guide: guide1 as unknown as GuideFile },
  { campaign: poe2 as unknown as Campaign, facts: facts2 as unknown as Facts, guide: guide2 as unknown as GuideFile },
];
const [P1, P2] = GAMES;
const ALL = new Set<string>(REWARDS);
const areasOf = (g: (typeof GAMES)[number], act: string) => g.campaign.acts.find((a) => a.act === act)!.areas;

test("every place of both campaigns has its facts, each name in the four languages", () => {
  for (const { campaign, facts } of GAMES) {
    const wanted = Object.keys(campaign.areas).filter((id) => !campaign.areas[id].gone && !campaign.areas[id].of);
    expect(Object.keys(facts.areas).sort()).toEqual(wanted.sort());
    const names = [
      ...Object.values(facts.quests).flatMap((q) => [q.name, ...(q.rewards ?? []).map((r) => r.text)]),
      ...Object.values(facts.areas).flatMap((a) => [...(a.bosses ?? []), ...(a.recipes ?? []), ...(a.points ?? []).map((p) => p.name)]),
    ];
    for (const n of names) expect(Object.keys(n).sort()).toEqual(["en", "ko-KR", "zh-rCN", "zh-rTW"]);
    // what a point gives: poe2db says all but one (a resistance, in Traditional Chinese) in each language
    const gives = Object.values(facts.areas).flatMap((a) => (a.points ?? []).flatMap((p) => p.gives));
    expect(gives.filter((g) => Object.keys(g.text).length < 4).length).toBeLessThanOrEqual(1);
    for (const [id, a] of Object.entries(facts.areas)) for (const x of a.to) expect(facts.areas[x].to).toContain(id);
    for (const q of Object.values(facts.quests)) for (const r of q.rewards ?? []) expect(REWARDS).toContain(r.kind);
  }
});

test("an act's way: every area once, each walked to from where the data says", () => {
  for (const { campaign, facts } of GAMES)
    for (const { act, areas } of campaign.acts) {
      const way = actRoute(campaign, facts, act)!;
      expect(way.flatMap((s) => [s.id, ...s.sides.map((x) => x.id)]).sort()).toEqual([...areas].sort());
      for (const [i, s] of way.entries()) {
        if (s.linked) expect(facts.areas[s.id].to).toContain(way[i - 1].id);
        // what is beside it is entered from it, or from what is before that
        for (const [k, x] of s.sides.entries()) {
          const from = x.depth ? s.sides.slice(0, k).findLast((y) => y.depth === x.depth - 1)!.id : s.id;
          expect(facts.areas[x.id].to).toContain(from);
          // said in the campaign's own order, or known to be optional
          if (!campaign.acts.find((a) => a.act === act)!.way) expect(facts.areas[x.id].story).toBeFalsy();
        }
      }
    }
});

test("an act's way starts where it is come into, and leaves what may be skipped aside", () => {
  const act1 = actRoute(P2.campaign, P2.facts, "1")!;
  expect(act1.slice(0, 3).map((s) => s.id)).toEqual(["G1_1", "G1_town", "G1_2"]);
  // the Mud Burrow, off Clearfell
  expect(act1[2].sides).toEqual([{ id: "G1_3", depth: 0 }]);
  expect(act1.map((s) => s.id)).toContain("G1_9");
  expect(actRoute(P2.campaign, P2.facts, "5")![0].id).toBe("G5_1");
  expect(actRoute(P1.campaign, P1.facts, "1")![0].id).toBe("1_1_1");
  // from the town to another branch: not walked from the last area of the one before
  const act2 = actRoute(P2.campaign, P2.facts, "2")!;
  expect(act2.find((s) => s.id === "G2_10_2")!.linked).toBe(true);
  expect(act2.find((s) => s.id === "G2_2")!.linked).toBe(false);
  expect(actRoute(P2.campaign, { areas: {}, quests: {} }, "1")).toBeNull();
});

test("the way in any width: no two areas in one place, none past the edge", () => {
  const tall = (id: string) => 90 + id.length * 4;
  for (const { campaign, facts } of GAMES)
    for (const { act } of campaign.acts)
      for (const width of [100, 300, 640, 1180, 2400]) {
        const { spots, cols, cell, height } = layRoute(actRoute(campaign, facts, act)!, width, tall);
        expect(new Set(spots.map((s) => `${s.col}:${s.row}`)).size).toBe(spots.length);
        expect(cols * cell).toBeLessThanOrEqual(width);
        for (const [i, s] of spots.entries()) {
          expect(s.col).toBeLessThan(cols);
          expect(s.top + tall(s.id) + s.sides.length * STATION.side).toBeLessThanOrEqual(height);
          // the next is beside it, or under it
          const n = spots[i + 1];
          if (n) expect(Math.abs(n.col - s.col) + (n.row - s.row)).toBe(1);
          for (const x of spots) if (x.row > s.row) expect(x.top).toBeGreaterThan(s.top + tall(s.id) + s.sides.length * STATION.side);
        }
      }
});

test("where the player is on the way, and what is next", () => {
  const act1 = actRoute(P2.campaign, P2.facts, "1")!;
  expect(stationOf(act1, "G1_3")).toBe(2);
  expect(stationOf(act1, "G2_1")).toBe(-1);
  expect(nextOf(act1, "G1_3", new Set(["G1_1", "G1_town", "G1_2", "G1_3"]))).toBe("G1_4");
  // back in town, the way goes on past where they have been
  expect(nextOf(act1, "G1_town", new Set(["G1_1", "G1_town", "G1_2", "G1_4"]))).toBe("G1_5");
  expect(nextOf(act1, "G2_1", new Set())).toBeUndefined();
});

test("what an act gives that stays with the character, each gift once", () => {
  const gifts = (act: string) => lastingIn(P2.facts, areasOf(P2, act)).map((l) => `${l.area} ${l.reward.text.en}`);
  // Una's lute: the map's points and the quest's are the same two
  expect(gifts("1")).toEqual([
    "G1_2 +10% to Cold Resistance",
    "G1_11 Two Weapon Set Passive Skill Points",
    "G1_12 +30 to Maximum Spirit",
    "G1_13_1 Two Weapon Set Passive Skill Points",
    "G1_15 +20 to Maximum Life",
  ]);
  expect(gifts("5").filter((g) => g.startsWith("G5_6 "))).toHaveLength(1);
  expect(lastingIn(P1.facts, areasOf(P1, "1")).every((l) => l.reward.kind === "passive")).toBe(true);
});

test("an act for a player: next, passed by with what stays, nothing missed from another act", () => {
  const been = new Set(["G1_1", "G1_town", "G1_2", "G1_4", "G1_5", "G1_6", "G1_7", "G1_8", "G1_9", "G1_11"]);
  const plan = planAct(P2.campaign, P2.facts, "1", "G1_13_1", been);
  expect(plan.next).toBe("G1_13_2");
  // Freythorn may be skipped, but its Spirit stays; the Mud Burrow gives nothing that does
  expect(plan.missed.has("G1_12")).toBe(true);
  expect(plan.missed.has("G1_3")).toBe(false);
  // the log does not have the way from its start: nothing known to be missed
  expect(planAct(P2.campaign, P2.facts, "1", "G1_13_1", new Set(["G1_13_1"]), false).missed.size).toBe(0);
  // still where Freythorn is entered from: not passed by yet, and next before the way goes on
  expect(planAct(P2.campaign, P2.facts, "1", "G1_11", been).missed.has("G1_12")).toBe(false);
  expect(planAct(P2.campaign, P2.facts, "1", "G1_11", been).next).toBe("G1_12");
  // out of it: back through the Hunting Grounds
  const out = planAct(P2.campaign, P2.facts, "1", "G1_12", new Set([...been, "G1_12"]));
  expect([out.next, out.from]).toEqual(["G1_13_1", "G1_11"]);
  const other = planAct(P2.campaign, P2.facts, "2", "G1_13_1", been);
  expect([other.at, other.next, other.missed.size]).toEqual([-1, undefined, 0]);
  // an area that left the campaign is in no act, and so never passed by
  for (const { act } of P2.campaign.acts) for (const id of planAct(P2.campaign, P2.facts, act, areasOf(P2, act).at(-1), new Set()).missed) expect(P2.campaign.areas[id].gone).toBeUndefined();
  // entered from the town: open until the act's last area, then passed by
  const four = new Set(["G4_town", "G4_1_1", "G4_1_2", "G4_2_1"]);
  expect([...planAct(P2.campaign, P2.facts, "4", "G4_2_1", four).missed]).toEqual([]);
  const end = planAct(P2.campaign, P2.facts, "4", undefined, four).route!.at(-1)!.id;
  expect(planAct(P2.campaign, P2.facts, "4", end, four).missed.has("G4_4_3") || planAct(P2.campaign, P2.facts, "4", end, four).missed.has("G4_7")).toBe(true);
});

test("what an area gives, by the kinds asked for", () => {
  // Una's lute, in the Ogham Farmlands
  const lute = questsIn(P2.facts, "G1_13_1")[0];
  expect(lute.name.en).toBe("The Lost Lute");
  expect(lute.optional).toBe(true);
  expect(lute.rewards?.map((r) => r.text.en)).toEqual(["Two Weapon Set Passive Skill Points"]);
  expect(marksOf(P2.facts, "G1_13_1", ALL)).toContain("passive");
  expect(marksOf(P2.facts, "G1_13_1", new Set())).toEqual([]);
  expect(rewardsIn(P2.facts, "G1_2", new Set(["bonus"])).map((r) => r.text.en)).toEqual(["+10% to Cold Resistance"]);
  expect(marksOf(P2.facts, "G1_2", ALL)).toEqual(["boss", "bonus", "treasure"]);
  // Path of Exile's Quarry: its crafting recipe
  expect(rewardsIn(P1.facts, "2_9_8", new Set(["recipe"])).map((r) => [r.text.en, r.text["zh-rCN"]])).toEqual([["Physical Damage", "物理伤害"]]);
  // Act 1's quests, for its town
  const medicine = questsOfAct(P1.facts, "1").find((q) => q.name.en === "Mercy Mission");
  expect(medicine?.areas).toEqual(["1_1_2a"]);
});

test("what the player has not been to before an area", () => {
  const act1 = areasOf(P2, "1");
  expect(missedBefore(P2.campaign, P2.facts, act1, "G1_4", new Set(["G1_town", "G1_1", "G1_2", "G1_3"]))).toEqual([]);
  expect(missedBefore(P2.campaign, P2.facts, act1, "G1_4", new Set(["G1_town", "G1_1", "G1_3"]))).toEqual(["G1_2"]);
  // an optional area off the way is not one of them (the Mud Burrow)
  expect(missedBefore(P2.campaign, P2.facts, act1, "G1_4", new Set(["G1_town", "G1_1", "G1_2"]))).toEqual([]);
  // of another act, nothing is said
  expect(missedBefore(P2.campaign, P2.facts, act1, "G2_1", new Set())).toEqual([]);
});

test("the areas a guide's text names: coloured or quoted, in any language, of the nearest act", () => {
  const to = (act: string, text: string) => areaLinks(P1.campaign, act)(text).flatMap((p) => (p.to ? [p.to] : []));
  expect(to("1", "Go to <span style='color:#dddd44'>The Coast</span>")).toEqual(["1_1_2"]);
  expect(to("6", "Go to <span style='color:#dddd44'>The Coast</span>").map((id) => P1.campaign.areas[id].act)).toEqual(["6"]);
  expect(to("1", `去「${P1.campaign.areas["1_1_2"].name["zh-rCN"]}」`)).toEqual(["1_1_2"]);
  // plain words are no link, and the text stays whole
  expect(to("1", "The Coast is wide")).toEqual([]);
  expect(areaLinks(P1.campaign, "1")("[wp] “The Coast”, then on").map((p) => ("text" in p ? p.text : "")).join("")).toBe(" “The Coast”, then on");
});

test("what the guide says for later: the area gone into before it, or the visit", () => {
  const coast = laterGuides(P1.guide, "1_1_2", "1");
  expect(coast.map((l) => [l.visit, l.areas])).toEqual([[undefined, ["1_1_4_1"]]]);
  expect(coast[0].text.en).toContain("The Tidal Island");
  expect(laterGuides(P1.guide, "2_9_8", "9").map((l) => l.visit)).toEqual([2]);
  for (const { campaign, guide } of GAMES)
    for (const id of Object.keys(guide.areas)) for (const l of laterGuides(guide, id, campaign.areas[id]?.act)) for (const x of l.areas) expect(campaign.areas[x]).toBeTruthy();
});

test("a preset shared and read back; what is none, or the other game's, told", () => {
  const preset = { name: "Mine", routes: { "3": "library_detour" }, notes: { "1_1_2": "Tidal Island first" } };
  expect(readPreset(writePreset("poe1", preset), P1.campaign)).toEqual(preset);
  expect(readPreset(writePreset("poe1", preset), P2.campaign)).toBe("game");
  expect(readPreset("hello", P1.campaign)).toBe("format");
  expect(readPreset("{}", P1.campaign)).toBe("format");
  // a note on an area gone from the campaign is kept
  const old = { name: "", routes: {}, notes: { P1_1: "north first" } };
  expect(readPreset(writePreset("poe2", old), P2.campaign)).toEqual(old);
  const odd = JSON.stringify({ format: "pobt-leveling-route", version: 1, game: "poe1", name: 3, routes: { "3": "no", "9": "x" }, notes: { nowhere: "x", constructor: "y", "1_1_2": "a".repeat(5000), "1_1_3": 4 } });
  expect(readPreset(odd, P1.campaign)).toEqual({ name: "", routes: {}, notes: { "1_1_2": "a".repeat(NOTE_MAX) } });
});
