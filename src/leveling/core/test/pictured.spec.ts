import { expect, test } from "bun:test";
import campaign from "../../data/poe2.json";
import facts from "../../data/facts-poe2.json";
import guide from "../../data/guide-poe2.json";
import data from "../../data/bosses-poe2.json";
import type { Campaign } from "../campaign";
import type { Facts, Reward } from "../facts";
import { namedIn, type Pictured, pointArt, rewardArt, rewardItem } from "../pictured";
import { withoutFights } from "../guide";

const P2 = campaign as unknown as Campaign;
const FACTS = facts as unknown as Facts;
const PICTURED = data as unknown as Pictured;

test("every boss of the campaign is known, and every act has its last one", () => {
  for (const { act, areas } of P2.acts) {
    for (const id of areas) for (const b of FACTS.areas[id]?.bosses ?? []) expect(PICTURED.bosses[b.en]).toBeDefined();
    expect(areas.filter((id) => FACTS.areas[id]?.points?.some((p) => p.icon === "ActBoss"))).toHaveLength(1);
    expect(P2.acts.find((a) => a.act === act)!.about?.["zh-rCN"]).toBeTruthy();
  }
  // no boss is said to resist what it is weak to
  for (const b of Object.values(PICTURED.bosses)) expect((b.resists ?? []).filter((d) => b.weak?.includes(d))).toEqual([]);
  expect(PICTURED.bosses["Beira of the Rotten Pack"]).toEqual({ art: "1CarrionCrone", hits: ["physical", "cold"], resists: ["cold"], weak: ["fire"] });
});

test("how a boss fights is the boss's card's to say, not the guide's again", () => {
  expect(withoutFights("Go on\n\n【首领信息】\n摧寨魔\n属性：物理\n抗性：－\n弱点：－")).toBe("Go on");
  expect(withoutFights("【Boss Info】\nRathbreaker\nDamage: Physical\nWeak to: Fire\nHow to: stay close\n\nThen go")).toBe("【Boss Info】\nRathbreaker\nHow to: stay close\n\nThen go");
  for (const text of Object.values(guide.texts)) for (const lang of ["en", "zh-rCN", "zh-rTW", "ko-KR"]) expect(withoutFights((text as Record<string, string>)[lang] ?? "").replace(/<[^>]+>/g, "")).not.toMatch(/^(抗性|弱点|弱點|저항|약점|Weak to)[:：]/m);
});

test("the interludes are nowhere in the guide", () => {
  for (const id of Object.keys(guide.areas)) expect(P2.areas[id]?.gone ?? false).toBe(false);
  expect(Object.keys(guide.texts).filter((k) => k.includes("interlude"))).toEqual([]);
});

test("what a line names is found in its language, the longer name first", () => {
  const en = namedIn(P2, FACTS, PICTURED, "en");
  expect(en("Kill “Rathbreaker” for an Uncut Support Gem")).toEqual(["Kill “", { words: "Rathbreaker", named: { boss: "Rathbreaker" } }, "” for an ", { words: "Uncut Support Gem", named: { item: "Uncut Support Gem" } }]);
  expect(en("Go on")).toEqual(["Go on"]);
  expect(namedIn(P2, FACTS, PICTURED, "zh-rCN")("击败首领「摧寨魔」")).toEqual(["击败首领「", { words: "摧寨魔", named: { boss: "Rathbreaker" } }, "」"]);
});

test("no name carries the price a price patch wrote after it", () => {
  expect(JSON.stringify([PICTURED, guide])).not.toMatch(/[‹›]/);
});

test("a reward's picture is of what it gives, its item without its number or level", () => {
  const r = (kind: Reward["kind"], en: string): Reward => ({ kind, text: { en } });
  expect(rewardArt(r("bonus", "+10% to Cold Resistance"))).toBe("passive/coldresistnode");
  expect(rewardArt(r("bonus", "+30 to Spirit"))).toBe("reward/SpiritDraught");
  expect(rewardArt(r("gem", "Uncut Support Gem"))).toBe("reward/SupportGem");
  expect(rewardArt(r("passive", "2 Passive Skill Points"))).toBe("reward/Book");
  expect(rewardItem(r("gem", "Uncut Skill Gem (Level 1)"))).toBe("Uncut Skill Gem");
  expect(rewardItem(r("item", "Verisium x30"))).toBe("Verisium");
  expect(rewardItem(r("gold", "100 Gold"))).toBeUndefined();
  expect(pointArt("1", "UnaLute")).toEqual(["act/1UnaLute", "map/UnaLute"]);
});
