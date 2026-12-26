import { expect, test } from "bun:test";
import { parseItem } from "../item";
import { headOf, plainLine, type SiteStat, shapeOf, StatIndex } from "../stats";

// as Path of Building's TradeSiteStats.lua and Tencent's stats.csv word them
const STATS: SiteStat[] = [
  { id: "explicit.stat_3299347043", text: "+# to maximum Life", type: "explicit", zh: ["+# 最大生命"] },
  { id: "implicit.stat_3299347043", text: "+# to maximum Life", type: "implicit", zh: ["+# 最大生命"] },
  { id: "explicit.stat_1940865751", text: "Adds # to # Physical Damage (Local)", type: "explicit" },
  { id: "explicit.stat_1940865752", text: "Adds # to # Physical Damage", type: "explicit" },
  { id: "explicit.stat_2974417149", text: "#% increased Spell Damage", type: "explicit", zh: ["法术伤害提高 #%"] },
  { id: "crafted.stat_3372524247", text: "+#% to Fire Resistance", type: "crafted", zh: ["+#% 火焰抗性"] },
  { id: "explicit.stat_2250533757", text: "#% increased Movement Speed", type: "explicit", zh: ["#% 移动速度提高", "移动速度加快 #%"] },
  { id: "pseudo.pseudo_total_life", text: "+# total maximum Life", type: "pseudo" },
];

test("a stat's shape: its numbers as #, no sign before one", () => {
  expect(shapeOf("+78 to maximum Life")).toBe("# to maximum Life");
  expect(shapeOf("+# to maximum Life")).toBe("# to maximum Life");
  expect(shapeOf("Adds 10 to 20.5 Physical Damage")).toBe("Adds # to # Physical Damage");
});

test("an English item's mods: their kind by their mark, a range's average, reduced as increased negated", () => {
  const index = new StatIndex(STATS, "en");
  expect(index.match("+78 to maximum Life")).toMatchObject({ id: "explicit.stat_3299347043", value: 78, min: 78 });
  expect(index.match("+40 to maximum Life (implicit)")).toMatchObject({ id: "implicit.stat_3299347043", value: 40 });
  expect(index.match("Adds 10 to 20 Physical Damage")).toMatchObject({ id: "explicit.stat_1940865752", value: 15 });
  expect(index.match("+30% to Fire Resistance (crafted)")).toMatchObject({ id: "crafted.stat_3372524247", value: 30 });
  expect(index.match("12% reduced Spell Damage")).toMatchObject({ id: "explicit.stat_2974417149", value: -12, min: null, max: -12 });
  expect(index.match("Item Level: 84")).toBeNull();
});

test("a Tencent item's mods in Tencent's words, each stat once", () => {
  const item = parseItem("物品类别: 戒指\n稀 有 度: 稀有\n末日之环\n红玉戒指\n--------\n物品等级: 81\n--------\n+78 最大生命\n法术伤害提高 20%\n法术伤害降低 5%")!;
  const mods = new StatIndex(STATS, "zh-CN").mods(item.body);
  expect(mods.map((m) => [m.id, m.value])).toEqual([
    ["explicit.stat_3299347043", 78],
    ["explicit.stat_2974417149", 20],
  ]);
  // a mod Tencent's items word otherwise than its site: by either wording
  const index = new StatIndex(STATS, "zh-CN");
  expect(index.match("移动速度加快 25%")).toMatchObject({ id: "explicit.stat_2250533757", value: 25 });
  expect(index.match("25% 移动速度提高")).toMatchObject({ id: "explicit.stat_2250533757", value: 25 });
  // a duration shortened where the site says it lengthened
  const poison = new StatIndex([{ id: "explicit.stat_2011656677", text: "#% increased Poison Duration", type: "explicit", zh: ["中毒持续时间提高 #%", "中毒持续时间延长 #%"] }], "zh-CN");
  expect(poison.match("中毒持续时间延长 6%")).toMatchObject({ id: "explicit.stat_2011656677", value: 6 });
  expect(poison.match("中毒持续时间缩短 6%")).toMatchObject({ id: "explicit.stat_2011656677", value: -6, max: -6 });
  // a language with no words for the stats has no mods
  expect(new StatIndex(STATS, "ko").size).toBe(0);
});

test("the advanced copy: each mod's kind and tier by its head, its rolls' ranges dropped, a mod over two lines whole", () => {
  const stats: SiteStat[] = [
    ...STATS,
    { id: "fractured.stat_3299347043", text: "+# to maximum Life", type: "fractured" },
    { id: "explicit.stat_1", text: "Blinding an un-Blinded Rare or Unique Enemy\ngrants a random Shrine Buff for # seconds", type: "explicit" },
  ];
  const index = new StatIndex(stats, "en");
  const mods = index.mods([
    '{ Implicit Modifier — Life }',
    "+40(30-40) to maximum Life",
    '{ Prefix Modifier "Prime" (Tier: 1) — Life }',
    "+120(120-129) to maximum Life — Unscalable Value",
    '{ Suffix Modifier "of Haste" (Tier: 3) — Speed }',
    "25(25-28)% increased Movement Speed",
    "{ Unique Modifier }",
    "Blinding an un-Blinded Rare or Unique Enemy",
    "grants a random Shrine Buff for 15 seconds",
  ]);
  expect(mods.map((m) => [m.id, m.text, m.value, m.tier])).toEqual([
    ["implicit.stat_3299347043", "+40 to maximum Life", 40, undefined],
    ["explicit.stat_3299347043", "+120 to maximum Life", 120, 1],
    ["explicit.stat_2250533757", "25% increased Movement Speed", 25, 3],
    ["explicit.stat_1", "Blinding an un-Blinded Rare or Unique Enemy grants a random Shrine Buff for 15 seconds", 15, undefined],
  ]);
  // searched as another kind the site has its stat as
  expect(mods[1].options).toEqual([
    { type: "explicit", id: "explicit.stat_3299347043" },
    { type: "implicit", id: "implicit.stat_3299347043" },
    { type: "fractured", id: "fractured.stat_3299347043" },
  ]);
  expect(headOf('{ 基底属性 — 生命, 攻击 }')).toEqual({ kinds: ["implicit"], tier: undefined });
  expect(headOf('{ 前缀属性 "健康的" (阶级: 2) — 生命 }')).toEqual({ kinds: ["explicit"], tier: 2, affix: "prefix" });
  expect(plainLine("该装备附加 43(32-45) - 55(55-62) 基础物理伤害")).toBe("该装备附加 43 - 55 基础物理伤害");
  // Path of Exile 2's Tencent client: a space before the range
  expect(plainLine("附加 50 (47-59) - 79 (74-97) 火焰伤害")).toBe("附加 50 - 79 火焰伤害");
  expect(plainLine("物理伤害提高 51 (50-64)%")).toBe("物理伤害提高 51%");
});

test("what a mod rolls between, of the advanced copy: each number's range, negated with its value", () => {
  const index = new StatIndex(STATS, "en");
  expect(index.match("Adds 12(10-14) to 20(18-22) Physical Damage")).toMatchObject({ value: 16, roll: { min: 14, max: 18 } });
  expect(index.match("12(10-15)% reduced Spell Damage")).toMatchObject({ value: -12, roll: { min: -15, max: -10 } });
  expect(index.match("+78 to maximum Life")!.roll).toBeUndefined();
  expect(headOf('{ 前綴 "健康的" (階層：2) — 生命 }')).toEqual({ kinds: ["explicit"], tier: 2, affix: "prefix" });
});
