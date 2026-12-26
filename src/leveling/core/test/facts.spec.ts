import { expect, test } from "bun:test";
import type { Campaign } from "../campaign";
import { actMap, areaLinks, type Facts, marksOf, missedBefore, questsIn, questsOfAct, REWARDS, rewardsIn } from "../facts";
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

test("an act's map: every area once, none on another, the way on a step at a time", () => {
  for (const { campaign, facts } of GAMES)
    for (const { areas } of campaign.acts) {
      const map = actMap(facts, areas);
      expect(map!.nodes.map((n) => n.id)).toEqual(areas);
      expect(new Set(map!.nodes.map((n) => `${n.col}:${n.row}`)).size).toBe(areas.length);
      expect(map!.cols).toBeGreaterThanOrEqual(map!.rows);
      const at = new Map(map!.nodes.map((n) => [n.id, map!.down ? n.row : n.col]));
      for (const [a, b] of map!.edges) expect(Math.abs(at.get(a)! - at.get(b)!)).toBeLessThanOrEqual(1);
    }
});

test("what an area gives, by the kinds asked for", () => {
  // Una's lute, in the Ogham Farmlands
  const lute = questsIn(P2.facts, "G1_13_1")[0];
  expect(lute.name.en).toBe("The Lost Lute");
  expect(lute.optional).toBe(true);
  expect(lute.rewards?.map((r) => r.text.en)).toEqual(["2 Passive Skill Points", "2 Passive Respec Points"]);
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
